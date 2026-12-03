use super::{
    LoadInputMode, RepetitionKind, SetTrackingMode, load_input_mode, load_input_mode_optional,
    repetition_kind, repetition_kind_optional, set_tracking_mode, set_tracking_mode_optional,
};

// @verifies REQ-0150
#[test]
fn translation_helpers_accept_known_values() {
    assert_eq!(repetition_kind("REPS").unwrap(), RepetitionKind::Reps);
    assert_eq!(repetition_kind("SECS").unwrap(), RepetitionKind::Secs);
    assert_eq!(load_input_mode("TOTAL").unwrap(), LoadInputMode::Total);
    assert_eq!(load_input_mode("PER_SIDE").unwrap(), LoadInputMode::PerSide);
    assert_eq!(
        set_tracking_mode("BILATERAL").unwrap(),
        SetTrackingMode::Bilateral
    );
    assert_eq!(
        set_tracking_mode("UNILATERAL").unwrap(),
        SetTrackingMode::Unilateral
    );
}

// @verifies REQ-0149, REQ-0150
#[test]
fn translation_helpers_reject_unknown_values() {
    let repetition_kind_error = repetition_kind("METERS").expect_err("must fail");
    assert_eq!(repetition_kind_error.field, "repetition_kind");
    assert_eq!(repetition_kind_error.value, "METERS");

    let load_input_mode_error = load_input_mode("ONE_SIDE").expect_err("must fail");
    assert_eq!(load_input_mode_error.field, "load_input_mode");
    assert_eq!(load_input_mode_error.value, "ONE_SIDE");

    let set_tracking_mode_error = set_tracking_mode("SINGLE").expect_err("must fail");
    assert_eq!(set_tracking_mode_error.field, "set_tracking_mode");
    assert_eq!(set_tracking_mode_error.value, "SINGLE");
}

// @verifies REQ-0149
#[test]
fn optional_helpers_preserve_none_and_fail_on_unknown_values() {
    assert_eq!(repetition_kind_optional(None).unwrap(), None);
    assert_eq!(load_input_mode_optional(None).unwrap(), None);
    assert_eq!(set_tracking_mode_optional(None).unwrap(), None);

    let repetition_kind_error = repetition_kind_optional(Some("UNKNOWN")).expect_err("must fail");
    assert_eq!(repetition_kind_error.field, "repetition_kind");

    let load_input_mode_error = load_input_mode_optional(Some("UNKNOWN")).expect_err("must fail");
    assert_eq!(load_input_mode_error.field, "load_input_mode");

    let set_tracking_mode_error =
        set_tracking_mode_optional(Some("UNKNOWN")).expect_err("must fail");
    assert_eq!(set_tracking_mode_error.field, "set_tracking_mode");
}
