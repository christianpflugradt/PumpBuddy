use super::*;

// @verifies REQ-1126
#[test]
fn authorize_url_carries_scope_state_and_redirect() {
    let url = authorize_url(
        "12345",
        "https://pump.example/auth/strava/callback",
        "state-1",
    )
    .expect("url should build");

    assert!(url.starts_with("https://www.strava.com/oauth/authorize?"));
    assert!(url.contains("client_id=12345"));
    assert!(url.contains("scope=activity%3Awrite"));
    assert!(url.contains("state=state-1"));
    assert!(url.contains("redirect_uri=https%3A%2F%2Fpump.example%2Fauth%2Fstrava%2Fcallback"));
}

// @verifies REQ-1126
#[test]
fn parses_a_token_response_with_athlete() {
    let grant = parse_token_response(
        r#"{"token_type":"Bearer","access_token":"a","refresh_token":"r","expires_at":1900000000,
            "athlete":{"id":42,"firstname":" Ada ","lastname":"Lovelace"}}"#,
    )
    .expect("response should parse");

    assert_eq!(grant.access_token, "a");
    assert_eq!(grant.refresh_token, "r");
    assert_eq!(grant.expires_at_unix, 1_900_000_000);
    assert_eq!(
        grant.athlete,
        Some(Athlete {
            id: 42,
            name: "Ada Lovelace".to_owned()
        })
    );
}

#[test]
fn parses_a_refresh_response_without_athlete() {
    let grant =
        parse_token_response(r#"{"access_token":"a","refresh_token":"r","expires_at":1900000000}"#)
            .expect("response should parse");

    assert_eq!(grant.athlete, None);
}

#[test]
fn rejects_an_unusable_token_response() {
    assert_eq!(
        parse_token_response("{}"),
        Err(StravaClientError::Unavailable)
    );
}

#[test]
fn builds_the_http_client_with_the_shared_tls_stack() {
    assert!(HttpStravaClient::new().is_ok());
}

// @verifies REQ-1135
#[test]
fn maps_activity_statuses_to_retryable_and_final_errors() {
    assert_eq!(activity_error_for_status(401), ActivityError::Unauthorized);
    assert_eq!(activity_error_for_status(429), ActivityError::RateLimited);
    assert_eq!(activity_error_for_status(400), ActivityError::Rejected);
    assert_eq!(activity_error_for_status(403), ActivityError::Rejected);
    assert_eq!(activity_error_for_status(500), ActivityError::Unavailable);
    assert_eq!(activity_error_for_status(503), ActivityError::Unavailable);
}

// @verifies REQ-1132
#[test]
fn reads_only_the_id_of_a_created_activity() {
    assert_eq!(
        parse_activity_response(r#"{"id":9876543210,"name":"Push","athlete":{"id":1}}"#),
        Ok(9_876_543_210)
    );
    assert_eq!(
        parse_activity_response("{}"),
        Err(ActivityError::Unavailable)
    );
}

// @verifies REQ-1156
#[test]
fn an_upload_without_activity_or_error_is_still_processing() {
    assert_eq!(
        parse_upload_response(
            r#"{"id":77,"status":"Your activity is still being processed.","error":null,"activity_id":null}"#
        ),
        Ok(UploadReceipt {
            upload_id: 77,
            progress: UploadProgress::Processing
        })
    );
}

// @verifies REQ-1156
#[test]
fn an_upload_with_an_activity_is_ready() {
    assert_eq!(
        parse_upload_response(r#"{"id":77,"error":null,"activity_id":4242}"#),
        Ok(UploadReceipt {
            upload_id: 77,
            progress: UploadProgress::Ready(4242)
        })
    );
}

// @verifies REQ-1156
#[test]
fn an_upload_with_an_error_is_rejected() {
    assert_eq!(
        parse_upload_response(r#"{"id":77,"error":"The file is malformed","activity_id":null}"#),
        Ok(UploadReceipt {
            upload_id: 77,
            progress: UploadProgress::Rejected
        })
    );
}

// @verifies REQ-1157
#[test]
fn a_duplicate_error_names_the_existing_activity() {
    assert_eq!(
        parse_upload_response(
            r#"{"id":77,"error":"workout.json duplicate of activity 9876543210","activity_id":null}"#
        ),
        Ok(UploadReceipt {
            upload_id: 77,
            progress: UploadProgress::Duplicate(9_876_543_210)
        })
    );
}

// @verifies REQ-1157
#[test]
fn a_duplicate_error_without_an_activity_id_is_a_rejection() {
    assert_eq!(
        duplicate_activity_id("workout.json duplicate of activity"),
        None
    );
    assert_eq!(duplicate_activity_id("something else"), None);
}

// @verifies REQ-1156
#[test]
fn an_unusable_upload_response_is_unavailable() {
    assert_eq!(parse_upload_response("{}"), Err(ActivityError::Unavailable));
}

// @verifies REQ-1154
#[test]
fn the_multipart_body_carries_the_fields_and_the_file() {
    let body = String::from_utf8(multipart_body(
        "b",
        &NewUpload {
            name: "Leg Day".to_owned(),
            description: "Two\nlines".to_owned(),
            external_id: "pumpbuddy-1".to_owned(),
            file: r#"{"version":"1.0"}"#.to_owned(),
        },
    ))
    .expect("utf-8");

    assert!(
        body.starts_with(
            "--b\r\nContent-Disposition: form-data; name=\"data_type\"\r\n\r\njson\r\n"
        )
    );
    assert!(body.contains("name=\"sport_type\"\r\n\r\nWeightTraining\r\n"));
    assert!(body.contains("name=\"description\"\r\n\r\nTwo\nlines\r\n"));
    assert!(body.contains("name=\"external_id\"\r\n\r\npumpbuddy-1\r\n"));
    assert!(body.contains(
        "name=\"file\"; filename=\"workout.json\"\r\nContent-Type: application/json\r\n\r\n{\"version\":\"1.0\"}\r\n--b--\r\n"
    ));
}
