use crate::log_line::sanitize_value;

// @verifies REQ-0173
#[test]
fn field_values_are_single_line_and_escaped() {
    assert_eq!(sanitize_value("a\nb\rc\"d\\e"), "a b c\\\"d\\\\e");
}

// @verifies REQ-0173
#[test]
fn long_field_values_are_cut_to_180_characters_with_an_ellipsis() {
    let sanitized = sanitize_value(&"x".repeat(300));

    assert_eq!(sanitized, format!("{}...", "x".repeat(180)));
    assert_eq!(sanitize_value("short"), "short");
}
