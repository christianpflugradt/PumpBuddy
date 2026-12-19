use super::{
    NewWorkout, NewWorkoutExercise, REPETITION_KIND_REPS, REPETITION_KIND_SECS, StationStatus,
    TrainingPlanExerciseGuidance, TrainingPlanExerciseVariantGuidanceOverride,
    TrainingPlanGuidance, TrainingPlanGuidanceValues, normalize_repetition_kind,
};

fn workout(gym_id: Option<&str>, exercise: NewWorkoutExercise) -> NewWorkout {
    NewWorkout {
        training_plan_id: "plan".to_owned(),
        gym_id: gym_id.map(str::to_owned),
        started_at: None,
        completed_at: None,
        current_exercise_position: None,
        exercises: vec![exercise],
    }
}

fn exercise(
    option: Option<&str>,
    variant: Option<&str>,
    station: Option<&str>,
) -> NewWorkoutExercise {
    NewWorkoutExercise {
        training_plan_exercise_id: "tpe".to_owned(),
        position: 1,
        selected_variant_id: variant.map(str::to_owned),
        selected_station_id: station.map(str::to_owned),
        selected_training_plan_exercise_variant_id: option.map(str::to_owned),
        load_input_mode: None,
        set_tracking_mode: None,
        skipped_at: None,
        completed_at: None,
        sets: Vec::new(),
    }
}

fn values(
    rep_min: Option<i32>,
    rep_max: Option<i32>,
    target_sets: Option<i32>,
) -> TrainingPlanGuidanceValues {
    TrainingPlanGuidanceValues {
        rep_min,
        rep_max,
        target_sets,
    }
}

fn guidance_exercise(id: &str, variant_ids: &[&str]) -> TrainingPlanExerciseGuidance {
    TrainingPlanExerciseGuidance {
        set_drop_percent: None,
        exercise_id: id.to_owned(),
        defaults: TrainingPlanGuidanceValues::default(),
        variant_overrides: variant_ids
            .iter()
            .map(|variant_id| TrainingPlanExerciseVariantGuidanceOverride {
                variant_id: (*variant_id).to_owned(),
                guidance: TrainingPlanGuidanceValues::default(),
            })
            .collect(),
    }
}

// @verifies REQ-0510
#[test]
fn repetition_kind_keeps_secs_and_defaults_everything_else_to_reps() {
    assert_eq!(REPETITION_KIND_REPS, "REPS");
    assert_eq!(REPETITION_KIND_SECS, "SECS");
    assert_eq!(normalize_repetition_kind(Some("SECS")), "SECS");
    assert_eq!(normalize_repetition_kind(Some("REPS")), "REPS");
    assert_eq!(normalize_repetition_kind(Some("secs")), "REPS");
    assert_eq!(normalize_repetition_kind(Some("unknown")), "REPS");
    assert_eq!(normalize_repetition_kind(None), "REPS");
}

// @verifies REQ-0375
#[test]
fn guidance_values_must_be_positive_when_provided() {
    assert!(values(None, None, None).validate().is_ok());
    assert!(values(Some(8), Some(12), Some(3)).validate().is_ok());
    assert!(values(Some(0), None, None).validate().is_err());
    assert!(values(None, Some(-1), None).validate().is_err());
    assert!(values(None, None, Some(0)).validate().is_err());
}

// @verifies REQ-0375
#[test]
fn guidance_rep_min_must_not_exceed_rep_max() {
    assert!(values(Some(10), Some(10), None).validate().is_ok());
    assert!(values(Some(12), Some(8), None).validate().is_err());
}

// @verifies REQ-0375
#[test]
fn guidance_exercise_ids_must_be_unique_and_non_empty() {
    let valid = TrainingPlanGuidance {
        exercises: vec![guidance_exercise("a", &[]), guidance_exercise("b", &[])],
    };
    assert!(valid.validate().is_ok());

    let duplicate = TrainingPlanGuidance {
        exercises: vec![guidance_exercise("a", &[]), guidance_exercise("a", &[])],
    };
    assert!(duplicate.validate().is_err());

    let blank = TrainingPlanGuidance {
        exercises: vec![guidance_exercise("  ", &[])],
    };
    assert!(blank.validate().is_err());
}

// @verifies REQ-0375
#[test]
fn guidance_variant_ids_must_be_unique_and_non_empty() {
    let duplicate = TrainingPlanGuidance {
        exercises: vec![guidance_exercise("a", &["v", "v"])],
    };
    assert!(duplicate.validate().is_err());

    let blank = TrainingPlanGuidance {
        exercises: vec![guidance_exercise("a", &[" "])],
    };
    assert!(blank.validate().is_err());
}

// @verifies REQ-0244
#[test]
fn configured_gym_workouts_require_option_and_variant_for_every_exercise() {
    let complete = workout(Some("gym"), exercise(Some("option"), Some("variant"), None));
    assert!(complete.validate_mode_invariants().is_ok());

    let missing_option = workout(Some("gym"), exercise(None, Some("variant"), None));
    assert!(missing_option.validate_mode_invariants().is_err());

    let missing_variant = workout(Some("gym"), exercise(Some("option"), None, None));
    assert!(missing_variant.validate_mode_invariants().is_err());
}

// @verifies REQ-0244
#[test]
fn free_mode_workouts_reject_any_selection_reference() {
    assert!(
        workout(None, exercise(None, None, None))
            .validate_mode_invariants()
            .is_ok()
    );
    for selected in [
        exercise(Some("option"), None, None),
        exercise(None, Some("variant"), None),
        exercise(None, None, Some("station")),
    ] {
        assert!(workout(None, selected).validate_mode_invariants().is_err());
    }
}

// @verifies REQ-0206
#[test]
fn blank_gym_id_derives_free_mode() {
    let blank_gym = workout(Some("   "), exercise(None, None, None));
    assert!(blank_gym.validate_mode_invariants().is_ok());

    let blank_gym_with_selection = workout(Some(""), exercise(Some("option"), None, None));
    assert!(blank_gym_with_selection.validate_mode_invariants().is_err());
}

// @verifies REQ-0518
#[test]
fn station_status_labels_match_persisted_values() {
    assert_eq!(StationStatus::New.as_str(), "new");
    assert_eq!(StationStatus::Active.as_str(), "active");
    assert_eq!(StationStatus::Inactive.as_str(), "inactive");
}
