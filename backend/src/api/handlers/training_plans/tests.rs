use super::training_plan_exercise_variant_response;
use crate::domain::ConfiguredGymTrainingPlanExerciseVariantOption;

fn sample_option() -> ConfiguredGymTrainingPlanExerciseVariantOption {
    ConfiguredGymTrainingPlanExerciseVariantOption {
        id: "option-id".to_owned(),
        training_plan_exercise_id: "exercise-id".to_owned(),
        exercise_name: "Bench Press".to_owned(),
        exercise_position: 1,
        rep_min: Some(8),
        rep_max: Some(12),
        target_sets: Some(3),
        variant_id: "variant-id".to_owned(),
        variant_name: "Barbell".to_owned(),
        repetition_kind: "REPS".to_owned(),
        load_input_mode: "TOTAL".to_owned(),
        set_tracking_mode: "BILATERAL".to_owned(),
        station_id: Some("station-id".to_owned()),
        station_name: Some("Rack".to_owned()),
        station_profile_loads_kg: vec![20.0, 22.5],
        suggested_start_load_kg: Some(20.0),
        last_completed_at: Some("2026-04-20T10:00:00Z".to_owned()),
        fallback_selection_rank: 1,
    }
}

// @verifies REQ-0149
#[test]
fn training_plan_variant_mapping_rejects_unknown_repetition_kind() {
    let mut option = sample_option();
    option.repetition_kind = "HOLDS".to_owned();

    let error = training_plan_exercise_variant_response(option).expect_err("must fail");
    assert_eq!(error.field, "repetition_kind");
    assert_eq!(error.value, "HOLDS");
}

// @verifies REQ-0149
#[test]
fn training_plan_variant_mapping_rejects_unknown_load_input_mode() {
    let mut option = sample_option();
    option.load_input_mode = "SINGLE_SIDE".to_owned();

    let error = training_plan_exercise_variant_response(option).expect_err("must fail");
    assert_eq!(error.field, "load_input_mode");
    assert_eq!(error.value, "SINGLE_SIDE");
}

// @verifies REQ-0149
#[test]
fn training_plan_variant_mapping_rejects_unknown_set_tracking_mode() {
    let mut option = sample_option();
    option.set_tracking_mode = "ALTERNATING".to_owned();

    let error = training_plan_exercise_variant_response(option).expect_err("must fail");
    assert_eq!(error.field, "set_tracking_mode");
    assert_eq!(error.value, "ALTERNATING");
}
