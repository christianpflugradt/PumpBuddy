use axum::{
    body::{Body, to_bytes},
    http::{HeaderMap, Request, StatusCode},
};
use pumpbuddy_backend::{
    api::{AppState, app_router},
    persistence::DomainRepository,
};
use sqlx::postgres::PgPoolOptions;
use std::{
    fs,
    path::{Path, PathBuf},
    time::Duration,
};
use tower::ServiceExt;

const ID: &str = "00000000-0000-0000-0000-000000000001";

fn unreachable_store_app() -> axum::Router {
    let pool = PgPoolOptions::new()
        .acquire_timeout(Duration::from_millis(300))
        .connect_lazy("postgres://pumpbuddy:unused@127.0.0.1:1/pumpbuddy")
        .expect("lazy pool should build");
    app_router(AppState {
        repository: DomainRepository::new(pool),
    })
}

async fn send(
    method: &str,
    uri: &str,
    cookie: Option<&str>,
    json_body: Option<&str>,
) -> (StatusCode, HeaderMap, Vec<u8>) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(cookie) = cookie {
        builder = builder.header("cookie", cookie);
    }
    let body = match json_body {
        Some(json) => {
            builder = builder.header("content-type", "application/json");
            Body::from(json.to_owned())
        }
        None => Body::empty(),
    };
    let response = unreachable_store_app()
        .oneshot(builder.body(body).expect("request should build"))
        .await
        .expect("request should succeed");
    let status = response.status();
    let headers = response.headers().clone();
    let bytes = to_bytes(response.into_body(), usize::MAX)
        .await
        .expect("body should read")
        .to_vec();
    (status, headers, bytes)
}

// @verifies REQ-0101
#[tokio::test]
async fn health_probe_answers_ok_without_session_or_database() {
    let (status, _, body) = send("GET", "/health", None, None).await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, b"ok");
}

// @verifies REQ-1120
#[tokio::test]
async fn ready_probe_fails_without_session_when_the_database_is_unreachable() {
    let (status, _, _) = send("GET", "/ready", None, None).await;

    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
}

// @verifies REQ-0102
#[tokio::test]
async fn every_api_route_rejects_requests_without_a_session() {
    let routes = [
        ("GET", "/api/about"),
        ("GET", "/api/gyms"),
        ("POST", "/api/gyms"),
        ("GET", "/api/gyms/ID"),
        ("PATCH", "/api/gyms/ID"),
        ("DELETE", "/api/gyms/ID"),
        ("GET", "/api/gyms/ID/stations/ID"),
        ("GET", "/api/gyms/ID/configurator-stations"),
        ("POST", "/api/gyms/ID/configurator-stations"),
        ("GET", "/api/gyms/ID/configurator-stations/ID"),
        ("PATCH", "/api/gyms/ID/configurator-stations/ID"),
        ("DELETE", "/api/gyms/ID/configurator-stations/ID"),
        (
            "GET",
            "/api/gyms/ID/configurator-stations/ID/compatibilities",
        ),
        (
            "PUT",
            "/api/gyms/ID/configurator-stations/ID/compatibilities",
        ),
        ("GET", "/api/exercises/ID/variants/ID/compatibilities"),
        ("PUT", "/api/exercises/ID/variants/ID/compatibilities"),
        ("GET", "/api/load-profiles"),
        ("POST", "/api/load-profiles"),
        ("GET", "/api/load-profiles/ID"),
        ("PATCH", "/api/load-profiles/ID"),
        ("DELETE", "/api/load-profiles/ID"),
        ("GET", "/api/exercises"),
        ("POST", "/api/exercises"),
        ("GET", "/api/exercises/ID"),
        ("PATCH", "/api/exercises/ID"),
        ("DELETE", "/api/exercises/ID"),
        ("GET", "/api/exercises/ID/variants"),
        ("POST", "/api/exercises/ID/variants"),
        ("GET", "/api/exercises/ID/variants/ID"),
        ("PATCH", "/api/exercises/ID/variants/ID"),
        ("DELETE", "/api/exercises/ID/variants/ID"),
        ("GET", "/api/training-plans"),
        ("POST", "/api/training-plans"),
        ("POST", "/api/training-plans/ID/save-impact"),
        ("GET", "/api/training-plans/ID"),
        ("PUT", "/api/training-plans/ID"),
        ("GET", "/api/training-plans/ID/options"),
        ("GET", "/api/workouts"),
        ("POST", "/api/workouts"),
        ("GET", "/api/workouts/progress"),
        ("GET", "/api/workouts/exercises-performance"),
        ("GET", "/api/workouts/ID/summary"),
        ("GET", "/api/workouts/ID"),
        ("GET", "/api/active-workout"),
        ("POST", "/api/active-workout"),
        ("PUT", "/api/active-workout/ID"),
        ("DELETE", "/api/active-workout/ID"),
        ("POST", "/api/active-workout/ID/exercises/1/option"),
        ("POST", "/api/active-workout/ID/exercises/1/sets"),
        ("DELETE", "/api/active-workout/ID/exercises/1/sets/latest"),
        ("POST", "/api/active-workout/ID/exercises/1/skip"),
        ("POST", "/api/active-workout/ID/reopen"),
        ("POST", "/api/active-workout/ID/postpone"),
        ("POST", "/api/active-workout/ID/complete"),
    ];

    for (method, template) in routes {
        let uri = template.replace("ID", ID);
        let (status, _, body) = send(method, &uri, None, None).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{method} {uri}");
        assert!(body.is_empty(), "{method} {uri} must have an empty body");
    }
}

// @verifies REQ-0103
#[tokio::test]
async fn only_the_host_prefixed_session_cookie_is_accepted() {
    for cookie in [
        "pb_session=abc",
        "session=abc; theme=dark",
        "__Host-pb_session_other=abc",
    ] {
        let (status, _, body) = send("GET", "/api/about", Some(cookie), None).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{cookie}");
        assert_eq!(body, Vec::<u8>::new());
    }
}

// @verifies REQ-0104
#[tokio::test]
async fn blank_session_cookie_value_is_treated_as_missing() {
    for cookie in ["__Host-pb_session=", "theme=dark; __Host-pb_session="] {
        let (status, _, body) = send("GET", "/api/about", Some(cookie), None).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{cookie}");
        assert_eq!(body, Vec::<u8>::new());
    }
}

// @verifies REQ-0105
#[tokio::test]
async fn session_cookie_is_found_among_other_cookies() {
    // Only a session lookup against the unreachable store can produce a 500 here.
    let (status, _, _) = send(
        "GET",
        "/api/about",
        Some("theme=dark; __Host-pb_session=token-value ;lang=en"),
        None,
    )
    .await;

    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
}

// @verifies REQ-0106
#[tokio::test]
async fn session_store_failure_answers_500_not_401() {
    let (status, _, body) = send(
        "GET",
        "/api/about",
        Some("__Host-pb_session=token-value"),
        None,
    )
    .await;

    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(body, Vec::<u8>::new());
}

// @verifies REQ-0109
#[tokio::test]
async fn auth_session_endpoints_reject_requests_without_a_session() {
    let cases = [
        ("GET", "/auth/session", None),
        ("PATCH", "/auth/session", Some(r#"{"display_name":"Name"}"#)),
        (
            "POST",
            "/auth/password",
            Some(
                r#"{"current_password":"a","new_password":"bbbbbbbb","confirm_new_password":"bbbbbbbb"}"#,
            ),
        ),
        (
            "POST",
            "/auth/session/side-menu-middle-clicks",
            Some(r#"{"screen":"history"}"#),
        ),
    ];

    for (method, uri, body) in cases {
        let (status, _, response_body) = send(method, uri, None, body).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{method} {uri}");
        assert!(response_body.is_empty(), "{method} {uri}");
    }
}

// @verifies REQ-0113
#[tokio::test]
async fn logout_without_a_session_still_answers_204_and_clears_the_cookie() {
    let (status, headers, body) = send("POST", "/auth/logout", None, None).await;

    assert_eq!(status, StatusCode::NO_CONTENT);
    assert_eq!(body, Vec::<u8>::new());
    let cookie = headers
        .get("set-cookie")
        .and_then(|value| value.to_str().ok())
        .expect("logout should clear the cookie");
    assert!(cookie.starts_with("__Host-pb_session=;"));
    assert!(cookie.contains("Max-Age=0"));
}

// @verifies REQ-0124
#[tokio::test]
async fn bodies_violating_the_schema_are_rejected_as_client_errors() {
    let cases = [
        ("POST", "/auth/login", r#"{"login":"someone"}"#),
        ("POST", "/auth/login", "{"),
        (
            "POST",
            "/auth/session/side-menu-middle-clicks",
            r#"{"screen":"nowhere"}"#,
        ),
        ("PATCH", "/auth/session", "{}"),
    ];

    for (method, uri, body) in cases {
        let (status, _, _) = send(method, uri, None, Some(body)).await;
        assert!(
            status.is_client_error(),
            "{method} {uri} {body} -> {status}"
        );
    }
}

fn rust_files(dir: &Path, found: &mut Vec<PathBuf>) {
    for entry in fs::read_dir(dir).expect("directory should read") {
        let path = entry.expect("entry should read").path();
        if path.is_dir() {
            rust_files(&path, found);
        } else if path.extension().is_some_and(|ext| ext == "rs") {
            found.push(path);
        }
    }
}

// @verifies REQ-0178
#[test]
fn api_layer_issues_no_sql() {
    let mut files = Vec::new();
    rust_files(
        &Path::new(env!("CARGO_MANIFEST_DIR")).join("src/api"),
        &mut files,
    );
    assert_ne!(files, Vec::<PathBuf>::new());

    for file in files {
        let source = fs::read_to_string(&file).expect("source should read");
        assert!(!source.contains("sqlx::query"), "{}", file.display());
        assert!(!source.contains("query_scalar"), "{}", file.display());
    }
}
