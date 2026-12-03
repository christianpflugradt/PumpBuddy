use super::{build_session_clear_cookie, build_session_cookie};

// @verifies REQ-0111
#[test]
fn session_cookie_includes_persistence_attributes() {
    let cookie = build_session_cookie("token123");

    assert!(cookie.contains("__Host-pb_session=token123"));
    assert!(cookie.contains("Path=/"));
    assert!(cookie.contains("Secure"));
    assert!(cookie.contains("HttpOnly"));
    assert!(cookie.contains("SameSite=Strict"));
    assert!(cookie.contains("Max-Age=7776000"));
}

// @verifies REQ-0112
#[test]
fn clear_session_cookie_expires_immediately_and_preserves_security_attributes() {
    let cookie = build_session_clear_cookie();

    assert!(cookie.contains("__Host-pb_session="));
    assert!(cookie.contains("Path=/"));
    assert!(cookie.contains("Secure"));
    assert!(cookie.contains("HttpOnly"));
    assert!(cookie.contains("SameSite=Strict"));
    assert!(cookie.contains("Max-Age=0"));
}
