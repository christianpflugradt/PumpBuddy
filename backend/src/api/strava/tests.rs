use axum::http::{HeaderMap, HeaderValue};

use super::request_origin;

fn headers(pairs: &[(&'static str, &str)]) -> HeaderMap {
    let mut map = HeaderMap::new();
    for (name, value) in pairs {
        map.insert(*name, HeaderValue::from_str(value).expect("header value"));
    }
    map
}

// @verifies REQ-1129
#[test]
fn the_browser_origin_wins_and_the_domain_drops_the_port() {
    let origin = request_origin(&headers(&[
        ("origin", "https://pump.example:8443"),
        ("host", "backend:8080"),
        ("x-forwarded-proto", "http"),
    ]))
    .expect("origin");

    assert_eq!(origin.origin, "https://pump.example:8443");
    assert_eq!(origin.domain, "pump.example");
}

// @verifies REQ-1129
#[test]
fn without_an_origin_the_forwarded_and_host_headers_are_used() {
    let forwarded = request_origin(&headers(&[
        ("x-forwarded-host", "pump.example"),
        ("x-forwarded-proto", "https"),
        ("host", "backend:8080"),
    ]))
    .expect("origin");
    assert_eq!(forwarded.origin, "https://pump.example");

    let plain = request_origin(&headers(&[("host", "localhost:5173")])).expect("origin");
    assert_eq!(plain.origin, "http://localhost:5173");
    assert_eq!(plain.domain, "localhost");
}

#[test]
fn rejects_missing_or_unsafe_hosts_and_schemes() {
    for map in [
        headers(&[]),
        headers(&[("host", "evil.example/path?x=1")]),
        headers(&[("origin", "javascript://pump.example")]),
        headers(&[("host", "")]),
    ] {
        assert!(request_origin(&map).is_err());
    }
}
