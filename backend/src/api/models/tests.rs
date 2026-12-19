use super::validate_utc_offset;
use super::{
    CompleteActiveWorkoutRequest, CreateActiveWorkoutRequest, CreateWorkoutRequest,
    CreateWorkoutSetInput, ReopenActiveWorkoutExerciseRequest,
    SelectActiveWorkoutExerciseOptionRequest, SkipActiveWorkoutExerciseRequest,
    UpdateActiveWorkoutRequest, active_workout_response, empty_string_to_none,
    validate_confirmed_position, validate_create_set_input, workout_detail_response,
    workout_exercises_performance_response, workout_progress_entry_response,
};
use crate::api::error::ApiError;
use crate::domain::{
    ActiveWorkout as DomainActiveWorkout, ActiveWorkoutExercise as DomainActiveWorkoutExercise,
    ActiveWorkoutSet as DomainActiveWorkoutSet, WorkoutDetail as DomainWorkoutDetail,
    WorkoutDetailCompletionStats as DomainWorkoutDetailCompletionStats,
    WorkoutDetailExercise as DomainWorkoutDetailExercise,
    WorkoutDetailHero as DomainWorkoutDetailHero,
    WorkoutDetailSetLine as DomainWorkoutDetailSetLine,
    WorkoutExercisesPerformanceGroup as DomainWorkoutExercisesPerformanceGroup,
    WorkoutExercisesPerformanceRow as DomainWorkoutExercisesPerformanceRow,
    WorkoutProgressEntry as DomainWorkoutProgressEntry,
};
use crate::models::CreateWorkoutExerciseInput;
use crate::models::create_workout_set_input::RepetitionKind as CreateWorkoutSetRepetitionKindInput;

fn assert_validation_message(result: Result<(), ApiError>, expected: &str) {
    match result.expect_err("validation should fail") {
        ApiError::Validation(message) => assert_eq!(message, expected),
        other => panic!("unexpected error: {other:?}"),
    }
}

fn assert_domain_validation_message<T: std::fmt::Debug>(
    result: Result<T, ApiError>,
    expected: &str,
) {
    match result.expect_err("validation should fail") {
        ApiError::Validation(message) => assert_eq!(message, expected),
        other => panic!("unexpected error: {other:?}"),
    }
}

fn sample_set_input() -> CreateWorkoutSetInput {
    CreateWorkoutSetInput {
        load_value: Some(20.0),
        repetition_kind: Some(Some(CreateWorkoutSetRepetitionKindInput::Reps)),
        repetition_value: Some(Some(10)),
    }
}

fn sample_create_workout_request() -> CreateWorkoutRequest {
    CreateWorkoutRequest {
        training_plan_id: "plan-id".to_owned(),
        gym_id: Some("gym-id".to_owned()),
        started_at: Some(Some("2026-01-20T09:00:00Z".to_owned())),
        completed_at: Some(Some("2026-01-20T09:20:00Z".to_owned())),
        exercises: vec![CreateWorkoutExerciseInput {
            training_plan_exercise_id: "exercise-1".to_owned(),
            position: 1,
            selected_training_plan_exercise_variant_id: Some(Some("  option-id  ".to_owned())),
            selected_variant_id: Some(Some("  variant-id  ".to_owned())),
            selected_station_id: Some(Some("  station-id  ".to_owned())),
            set: Box::new(sample_set_input()),
        }],
    }
}

fn sample_create_active_workout_request() -> CreateActiveWorkoutRequest {
    CreateActiveWorkoutRequest {
        training_plan_id: "plan-id".to_owned(),
        gym_id: Some(Some("gym-id".to_owned())),
        started_at: "2026-02-10T09:00:00Z".to_owned(),
    }
}

// @verifies REQ-0129
#[test]
fn empty_string_to_none_trims_non_empty_values() {
    assert_eq!(empty_string_to_none(None), None);
    assert_eq!(empty_string_to_none(Some("   ".to_owned())), None);
    assert_eq!(
        empty_string_to_none(Some("  value  ".to_owned())),
        Some("value".to_owned())
    );
}

// @verifies REQ-0218, REQ-0219
#[test]
fn validate_set_input_rejects_invalid_values_and_accepts_optional_reps() {
    assert!(
        validate_create_set_input(&CreateWorkoutSetInput {
            load_value: None,
            repetition_kind: None,
            repetition_value: None,
        })
        .is_ok()
    );

    assert_validation_message(
        validate_create_set_input(&CreateWorkoutSetInput {
            load_value: Some(f64::INFINITY),
            repetition_kind: Some(Some(CreateWorkoutSetRepetitionKindInput::Reps)),
            repetition_value: Some(Some(10)),
        }),
        "set.load_value must be a non-negative finite number when provided",
    );

    assert_validation_message(
        validate_create_set_input(&CreateWorkoutSetInput {
            load_value: Some(20.0),
            repetition_kind: Some(Some(CreateWorkoutSetRepetitionKindInput::Reps)),
            repetition_value: Some(Some(0)),
        }),
        "set.repetition_value must be greater than 0 when provided",
    );
}

// @verifies REQ-0217
#[test]
fn validate_confirmed_position_rejects_positions_below_one() {
    assert!(validate_confirmed_position(1, "field_name").is_ok());
    assert_validation_message(
        validate_confirmed_position(0, "last_confirmed_exercise_position"),
        "last_confirmed_exercise_position must be at least 1",
    );
}

// @verifies REQ-0129
#[test]
fn create_workout_request_maps_trimmed_optional_ids() {
    let workout = sample_create_workout_request()
        .validate_and_into_domain()
        .expect("request should validate");

    assert_eq!(workout.exercises.len(), 1);
    assert_eq!(
        workout.exercises[0]
            .selected_training_plan_exercise_variant_id
            .as_deref(),
        Some("option-id")
    );
    assert_eq!(
        workout.exercises[0].selected_variant_id.as_deref(),
        Some("variant-id")
    );
    assert_eq!(
        workout.exercises[0].selected_station_id.as_deref(),
        Some("station-id")
    );
    assert_eq!(
        workout.exercises[0].sets[0].completed_at.as_deref(),
        Some("2026-01-20T09:20:00Z")
    );
}

// @verifies REQ-0136
#[test]
fn create_workout_request_rejects_duplicate_positions() {
    let mut request = sample_create_workout_request();
    request.exercises.push(CreateWorkoutExerciseInput {
        training_plan_exercise_id: "exercise-2".to_owned(),
        position: 1,
        selected_training_plan_exercise_variant_id: None,
        selected_variant_id: None,
        selected_station_id: None,
        set: Box::new(sample_set_input()),
    });

    match request
        .validate_and_into_domain()
        .expect_err("request should fail")
    {
        ApiError::Validation(message) => {
            assert_eq!(message, "Exercise positions must be unique");
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0134, REQ-0136, REQ-0218, REQ-0219
#[test]
fn create_workout_request_rejects_missing_required_fields_and_invalid_exercise_values() {
    let mut request = sample_create_workout_request();
    request.training_plan_id = "  ".to_owned();
    assert_domain_validation_message(
        request.validate_and_into_domain(),
        "training_plan_id is required",
    );

    let mut request = sample_create_workout_request();
    request.gym_id = Some("  ".to_owned());
    request.exercises[0].selected_training_plan_exercise_variant_id = None;
    request.exercises[0].selected_variant_id = None;
    request.exercises[0].selected_station_id = None;
    assert!(request.validate_and_into_domain().is_ok());

    let mut request = sample_create_workout_request();
    request.exercises[0].training_plan_exercise_id = " ".to_owned();
    assert_domain_validation_message(
        request.validate_and_into_domain(),
        "training_plan_exercise_id is required",
    );

    let mut request = sample_create_workout_request();
    request.exercises[0].position = 0;
    assert_domain_validation_message(
        request.validate_and_into_domain(),
        "Exercise position must be at least 1",
    );

    let mut request = sample_create_workout_request();
    request.exercises[0].set.load_value = Some(-1.0);
    assert_domain_validation_message(
        request.validate_and_into_domain(),
        "set.load_value must be a non-negative finite number when provided",
    );

    let mut request = sample_create_workout_request();
    request.exercises[0].set.repetition_value = Some(Some(0));
    assert_domain_validation_message(
        request.validate_and_into_domain(),
        "set.repetition_value must be greater than 0 when provided",
    );
}

// @verifies REQ-0244
#[test]
fn create_workout_request_enforces_mode_dependent_option_context() {
    let mut configured_request = sample_create_workout_request();
    configured_request.exercises[0].selected_training_plan_exercise_variant_id = None;
    assert_domain_validation_message(
        configured_request.validate_and_into_domain(),
        "configured-gym workouts require selected_training_plan_exercise_variant_id for every exercise",
    );

    let mut configured_request_without_station = sample_create_workout_request();
    configured_request_without_station.exercises[0].selected_station_id = None;
    assert!(
        configured_request_without_station
            .validate_and_into_domain()
            .is_ok(),
        "configured-gym requests may omit selected_station_id before start-time variant checks"
    );

    let mut free_mode_request = sample_create_workout_request();
    free_mode_request.gym_id = None;
    free_mode_request.exercises[0].selected_training_plan_exercise_variant_id =
        Some(Some("option-id".to_owned()));
    assert_domain_validation_message(
        free_mode_request.validate_and_into_domain(),
        "free-mode workouts must not include selected option, variant, or station references",
    );
}

// @verifies REQ-0141, REQ-0129
#[test]
fn create_active_workout_request_maps_start_command() {
    let command = sample_create_active_workout_request()
        .validate_and_into_command()
        .expect("request should validate");

    assert_eq!(command.training_plan_id, "plan-id");
    assert_eq!(command.gym_id.as_deref(), Some("gym-id"));
    assert_eq!(command.started_at, "2026-02-10T09:00:00Z");

    let free_mode_command = CreateActiveWorkoutRequest {
        gym_id: Some(None),
        ..sample_create_active_workout_request()
    }
    .validate_and_into_command()
    .expect("nullable gym id should create a free-mode command");

    assert_eq!(free_mode_command.gym_id, None);

    let blank_gym_command = CreateActiveWorkoutRequest {
        gym_id: Some(Some("   ".to_owned())),
        ..sample_create_active_workout_request()
    }
    .validate_and_into_command()
    .expect("blank gym id should be treated as absent");

    assert_eq!(blank_gym_command.gym_id, None);
}

// @verifies REQ-0130
#[test]
fn create_active_workout_request_rejects_missing_command_fields() {
    let mut request = sample_create_active_workout_request();
    request.training_plan_id = " ".to_owned();
    assert_domain_validation_message(
        request.validate_and_into_command(),
        "training_plan_id is required",
    );

    let mut request = sample_create_active_workout_request();
    request.started_at = " ".to_owned();
    assert_domain_validation_message(
        request.validate_and_into_command(),
        "started_at is required",
    );
}

// @verifies REQ-0217
#[test]
fn active_workout_cursor_commands_validate_positions() {
    let advance = UpdateActiveWorkoutRequest {
        current_exercise_position: 2,
    }
    .validate_and_into_command()
    .expect("advance command should validate");
    assert_eq!(advance.current_exercise_position, 2);

    assert_domain_validation_message(
        UpdateActiveWorkoutRequest {
            current_exercise_position: 0,
        }
        .validate_and_into_command(),
        "current_exercise_position must be at least 1",
    );

    let reopen = ReopenActiveWorkoutExerciseRequest {
        current_exercise_position: 1,
    }
    .validate_and_into_command()
    .expect("reopen command should validate");
    assert_eq!(reopen.current_exercise_position, 1);

    assert_domain_validation_message(
        ReopenActiveWorkoutExerciseRequest {
            current_exercise_position: 0,
        }
        .validate_and_into_command(),
        "current_exercise_position must be at least 1",
    );
}

// @verifies REQ-0133, REQ-0129
#[test]
fn select_active_workout_exercise_option_request_maps_command() {
    let command = SelectActiveWorkoutExerciseOptionRequest {
        training_plan_exercise_variant_id: "option-id".to_owned(),
        selected_station_id: Some("  ".to_owned()),
    }
    .validate_and_into_command()
    .expect("stationless option command should validate");

    assert_eq!(command.training_plan_exercise_variant_id, "option-id");
    assert_eq!(command.selected_station_id, None);

    assert_domain_validation_message(
        SelectActiveWorkoutExerciseOptionRequest {
            training_plan_exercise_variant_id: " ".to_owned(),
            selected_station_id: None,
        }
        .validate_and_into_command(),
        "training_plan_exercise_variant_id is required",
    );
}

// @verifies REQ-0132, REQ-0217
#[test]
fn skip_active_workout_exercise_request_maps_command() {
    let command = SkipActiveWorkoutExerciseRequest {
        skipped_at: "2026-02-10T09:10:00Z".to_owned(),
        current_exercise_position: 2,
    }
    .validate_and_into_command()
    .expect("skip command should validate");

    assert_eq!(command.skipped_at, "2026-02-10T09:10:00Z");
    assert_eq!(command.current_exercise_position, 2);

    assert_domain_validation_message(
        SkipActiveWorkoutExerciseRequest {
            skipped_at: " ".to_owned(),
            current_exercise_position: 2,
        }
        .validate_and_into_command(),
        "skipped_at is required",
    );

    assert_domain_validation_message(
        SkipActiveWorkoutExerciseRequest {
            skipped_at: "2026-02-10T09:10:00Z".to_owned(),
            current_exercise_position: 0,
        }
        .validate_and_into_command(),
        "current_exercise_position must be at least 1",
    );
}

// @verifies REQ-0131
#[test]
fn complete_active_workout_request_maps_completion_command() {
    let command = CompleteActiveWorkoutRequest {
        completed_at: "2026-02-10T09:30:00Z".to_owned(),
        utc_offset_minutes: None,
    }
    .validate_and_into_command()
    .expect("completion command should validate");

    assert_eq!(command.completed_at, "2026-02-10T09:30:00Z");

    assert_domain_validation_message(
        CompleteActiveWorkoutRequest {
            completed_at: " ".to_owned(),
            utc_offset_minutes: None,
        }
        .validate_and_into_command(),
        "completed_at is required",
    );
}

// @verifies REQ-0142, REQ-0143
#[test]
fn active_workout_response_uses_dual_suggested_load_fields_for_total_mode() {
    let response = active_workout_response(DomainActiveWorkout {
        id: "workout-id".to_owned(),
        training_plan_id: "plan-id".to_owned(),
        training_plan_name: "Plan".to_owned(),
        gym_id: None,
        gym_name: None,
        started_at: "2026-02-10T09:00:00Z".to_owned(),
        updated_at: "2026-02-10T09:05:00Z".to_owned(),
        current_exercise_position: 1,
        total_exercise_count: 1,
        exercises: vec![DomainActiveWorkoutExercise {
            training_plan_exercise_id: "exercise-id".to_owned(),
            position: 1,
            exercise_name: "Bench Press".to_owned(),
            selected_training_plan_exercise_variant_id: Some("option-id".to_owned()),
            selected_variant_id: Some("variant-id".to_owned()),
            selected_variant_name: Some("Variant".to_owned()),
            repetition_kind: Some("REPS".to_owned()),
            load_input_mode: Some("TOTAL".to_owned()),
            set_tracking_mode: Some("BILATERAL".to_owned()),
            selected_station_id: Some("station-id".to_owned()),
            selected_station_name: Some("Station".to_owned()),
            effective_guidance: crate::domain::TrainingPlanGuidanceValues {
                rep_min: Some(8),
                rep_max: Some(12),
                target_sets: Some(3),
            },
            skipped_at: None,
            completed_at: None,
            completed_sets: Vec::new(),
            suggested_set: DomainActiveWorkoutSet {
                set_index: 1,
                set_side: "BILATERAL".to_owned(),
                load_value: Some(42.5),
                repetition_value: Some(8),
                basis: crate::domain::SuggestionBasis::None,
                explanation: None,
                alternative: None,
                other_station_hint: None,
            },
            next_set: crate::domain::ActiveWorkoutNextSetHint {
                set_index: 1,
                set_side: "BILATERAL".to_owned(),
            },
        }],
    })
    .expect("response mapping should succeed");

    let exercise = &response.workout.exercises[0];
    assert_eq!(exercise.effective_guidance.rep_min, Some(8));
    assert_eq!(exercise.effective_guidance.rep_max, Some(12));
    assert_eq!(exercise.effective_guidance.target_sets, Some(3));
    assert_eq!(
        exercise.load_input_mode,
        Some(super::ActiveWorkoutExerciseLoadInputModeResponse::Total)
    );
    assert_eq!(exercise.suggested_set.suggested_load_total_kg, Some(42.5));
    assert_eq!(exercise.suggested_set.suggested_load_input_kg, Some(42.5));
    assert_eq!(
        exercise.suggested_set.repetition_kind,
        Some(Some(super::ActiveWorkoutSetRepetitionKindResponse::Reps))
    );
    assert_eq!(exercise.suggested_set.repetition_value, Some(Some(8)));
}

fn per_side_secs_workout_response(
    suggested_set: DomainActiveWorkoutSet,
) -> super::ActiveWorkoutResponse {
    active_workout_response(DomainActiveWorkout {
        id: "workout-id".to_owned(),
        training_plan_id: "plan-id".to_owned(),
        training_plan_name: "Plan".to_owned(),
        gym_id: None,
        gym_name: None,
        started_at: "2026-02-10T09:00:00Z".to_owned(),
        updated_at: "2026-02-10T09:05:00Z".to_owned(),
        current_exercise_position: 1,
        total_exercise_count: 1,
        exercises: vec![DomainActiveWorkoutExercise {
            training_plan_exercise_id: "exercise-id".to_owned(),
            position: 1,
            exercise_name: "Cable Fly".to_owned(),
            selected_training_plan_exercise_variant_id: Some("option-id".to_owned()),
            selected_variant_id: Some("variant-id".to_owned()),
            selected_variant_name: Some("Variant".to_owned()),
            repetition_kind: Some("SECS".to_owned()),
            load_input_mode: Some("PER_SIDE".to_owned()),
            set_tracking_mode: Some("BILATERAL".to_owned()),
            selected_station_id: Some("station-id".to_owned()),
            selected_station_name: Some("Station".to_owned()),
            effective_guidance: crate::domain::TrainingPlanGuidanceValues::default(),
            skipped_at: None,
            completed_at: None,
            completed_sets: Vec::new(),
            suggested_set,
            next_set: crate::domain::ActiveWorkoutNextSetHint {
                set_index: 1,
                set_side: "BILATERAL".to_owned(),
            },
        }],
    })
    .expect("response mapping should succeed")
}

// @verifies REQ-0142, REQ-0143
#[test]
fn active_workout_response_uses_per_side_input_and_total_canonical_values() {
    let response = per_side_secs_workout_response(DomainActiveWorkoutSet {
        set_index: 1,
        set_side: "BILATERAL".to_owned(),
        load_value: Some(30.0),
        repetition_value: Some(12),
        basis: crate::domain::SuggestionBasis::None,
        explanation: None,
        alternative: None,
        other_station_hint: None,
    });

    let exercise = &response.workout.exercises[0];
    assert_eq!(
        exercise.load_input_mode,
        Some(super::ActiveWorkoutExerciseLoadInputModeResponse::PerSide)
    );
    assert_eq!(exercise.suggested_set.suggested_load_total_kg, Some(30.0));
    assert_eq!(exercise.suggested_set.suggested_load_input_kg, Some(15.0));
    assert_eq!(
        exercise.suggested_set.repetition_kind,
        Some(Some(super::ActiveWorkoutSetRepetitionKindResponse::Secs))
    );
    assert_eq!(exercise.suggested_set.repetition_value, Some(Some(12)));
}

// @verifies REQ-0144
#[test]
fn workout_detail_response_always_sets_workout_progress_field_when_unavailable() {
    let response = workout_detail_response(DomainWorkoutDetail {
        id: "workout-id".to_owned(),
        hero: DomainWorkoutDetailHero {
            training_plan_name: "Plan".to_owned(),
            started_at: Some("2026-02-10T09:00:00Z".to_owned()),
            completed_at: Some("2026-02-10T09:30:00Z".to_owned()),
            duration_minutes: Some(30),
            gym_name: Some("Gym".to_owned()),
        },
        completion_stats: DomainWorkoutDetailCompletionStats {
            exercise_count: 4,
            completed_set_count: 12,
            average_duration_minutes: Some(32),
            workout_progress: None,
        },
        exercises: Vec::new(),
    })
    .expect("response mapping should succeed");

    assert_eq!(response.completion_stats.workout_progress, None);
    assert_eq!(
        response.completion_stats.workout_progress_status,
        super::WorkoutDetailProgressStatus::NotEnoughData
    );
}

// @verifies REQ-0144
#[test]
fn workout_detail_response_sets_workout_progress_when_available() {
    let response = workout_detail_response(DomainWorkoutDetail {
        id: "workout-id".to_owned(),
        hero: DomainWorkoutDetailHero {
            training_plan_name: "Plan".to_owned(),
            started_at: Some("2026-02-10T09:00:00Z".to_owned()),
            completed_at: Some("2026-02-10T09:30:00Z".to_owned()),
            duration_minutes: Some(30),
            gym_name: Some("Gym".to_owned()),
        },
        completion_stats: DomainWorkoutDetailCompletionStats {
            exercise_count: 4,
            completed_set_count: 12,
            average_duration_minutes: Some(32),
            workout_progress: Some(0.78),
        },
        exercises: Vec::new(),
    })
    .expect("response mapping should succeed");

    assert_eq!(response.completion_stats.workout_progress, Some(0.78));
    assert_eq!(
        response.completion_stats.workout_progress_status,
        super::WorkoutDetailProgressStatus::Available
    );
}

// @verifies REQ-0146
#[test]
fn workout_progress_entry_response_uses_shared_tone_boundaries() {
    let gray = workout_progress_entry_response(DomainWorkoutProgressEntry {
        id: "w-gray".to_owned(),
        training_plan_name: "Plan".to_owned(),
        completed_at: "2026-02-10T09:00:00Z".to_owned(),
        workout_progress: None,
    });
    let red = workout_progress_entry_response(DomainWorkoutProgressEntry {
        id: "w-red".to_owned(),
        training_plan_name: "Plan".to_owned(),
        completed_at: "2026-02-10T09:00:00Z".to_owned(),
        workout_progress: Some(0.94),
    });
    let yellow_lower = workout_progress_entry_response(DomainWorkoutProgressEntry {
        id: "w-yellow-low".to_owned(),
        training_plan_name: "Plan".to_owned(),
        completed_at: "2026-02-10T09:00:00Z".to_owned(),
        workout_progress: Some(0.95),
    });
    let yellow_upper = workout_progress_entry_response(DomainWorkoutProgressEntry {
        id: "w-yellow-high".to_owned(),
        training_plan_name: "Plan".to_owned(),
        completed_at: "2026-02-10T09:00:00Z".to_owned(),
        workout_progress: Some(1.03),
    });
    let green = workout_progress_entry_response(DomainWorkoutProgressEntry {
        id: "w-green".to_owned(),
        training_plan_name: "Plan".to_owned(),
        completed_at: "2026-02-10T09:00:00Z".to_owned(),
        workout_progress: Some(1.04),
    });

    assert_eq!(gray.progress_tone, super::WorkoutProgressTone::Gray);
    assert_eq!(red.progress_tone, super::WorkoutProgressTone::Red);
    assert_eq!(
        yellow_lower.progress_tone,
        super::WorkoutProgressTone::Yellow
    );
    assert_eq!(
        yellow_upper.progress_tone,
        super::WorkoutProgressTone::Yellow
    );
    assert_eq!(green.progress_tone, super::WorkoutProgressTone::Green);
}

// @verifies REQ-0145
#[test]
fn workout_detail_response_maps_mixed_set_formats_and_nullable_fields() {
    let response = workout_detail_response(DomainWorkoutDetail {
        id: "workout-mixed".to_owned(),
        hero: DomainWorkoutDetailHero {
            training_plan_name: "Plan".to_owned(),
            started_at: Some("2026-02-10T09:00:00Z".to_owned()),
            completed_at: Some("2026-02-10T09:30:00Z".to_owned()),
            duration_minutes: Some(30),
            gym_name: Some("Gym".to_owned()),
        },
        completion_stats: DomainWorkoutDetailCompletionStats {
            exercise_count: 2,
            completed_set_count: 3,
            average_duration_minutes: Some(32),
            workout_progress: Some(0.78),
        },
        exercises: vec![
            DomainWorkoutDetailExercise {
                training_plan_exercise_id: "exercise-1".to_owned(),
                exercise_position: 2,
                exercise_name: "Split Squat".to_owned(),
                variant_id: Some("20000000-0000-0000-0000-000000000001".to_owned()),
                variant_name: Some("Dumbbell".to_owned()),
                station_name: Some("Rack 2".to_owned()),
                set_tracking_mode: Some("UNILATERAL".to_owned()),
                repetition_kind: Some("REPS".to_owned()),
                sets: vec![
                    DomainWorkoutDetailSetLine {
                        set_index: 1,
                        set_side: "LEFT".to_owned(),
                        load_value: Some(18.0),
                        repetition_kind: Some("REPS".to_owned()),
                        repetition_value: Some(10),
                    },
                    DomainWorkoutDetailSetLine {
                        set_index: 1,
                        set_side: "RIGHT".to_owned(),
                        load_value: Some(18.0),
                        repetition_kind: Some("REPS".to_owned()),
                        repetition_value: Some(9),
                    },
                ],
            },
            DomainWorkoutDetailExercise {
                training_plan_exercise_id: "exercise-2".to_owned(),
                exercise_position: 1,
                exercise_name: "Plank".to_owned(),
                variant_id: None,
                variant_name: None,
                station_name: None,
                set_tracking_mode: Some("BILATERAL".to_owned()),
                repetition_kind: Some("SECS".to_owned()),
                sets: vec![DomainWorkoutDetailSetLine {
                    set_index: 1,
                    set_side: "BILATERAL".to_owned(),
                    load_value: None,
                    repetition_kind: Some("SECS".to_owned()),
                    repetition_value: Some(45),
                }],
            },
        ],
    })
    .expect("response mapping should succeed");

    let unilateral = &response.exercises[0];
    assert_eq!(
        unilateral.set_tracking_mode,
        Some(Some(
            super::WorkoutDetailExerciseSetTrackingModeResponse::Unilateral
        ))
    );
    assert_eq!(
        unilateral.variant_id,
        Some(Some("20000000-0000-0000-0000-000000000001".to_owned()))
    );
    assert_eq!(
        unilateral.repetition_kind,
        Some(Some(
            super::WorkoutDetailExerciseRepetitionKindResponse::Reps
        ))
    );
    assert_eq!(
        unilateral.sets[0].set_side,
        super::WorkoutDetailSetSideResponse::Left
    );
    assert_eq!(
        unilateral.sets[1].set_side,
        super::WorkoutDetailSetSideResponse::Right
    );
    assert_eq!(
        unilateral.sets[0].repetition_kind,
        Some(Some(
            super::WorkoutDetailSetLineRepetitionKindResponse::Reps
        ))
    );
    assert_eq!(unilateral.sets[0].repetition_value, Some(Some(10)));
    assert_eq!(unilateral.sets[0].load_value, Some(Some(18.0)));

    let timed = &response.exercises[1];
    assert_eq!(timed.variant_id, Some(None));
    assert_eq!(timed.variant_name, Some(None));
    assert_eq!(timed.station_name, Some(None));
    assert_eq!(
        timed.set_tracking_mode,
        Some(Some(
            super::WorkoutDetailExerciseSetTrackingModeResponse::Bilateral
        ))
    );
    assert_eq!(
        timed.repetition_kind,
        Some(Some(
            super::WorkoutDetailExerciseRepetitionKindResponse::Secs
        ))
    );
    assert_eq!(
        timed.sets[0].set_side,
        super::WorkoutDetailSetSideResponse::Bilateral
    );
    assert_eq!(
        timed.sets[0].repetition_kind,
        Some(Some(
            super::WorkoutDetailSetLineRepetitionKindResponse::Secs
        ))
    );
    assert_eq!(timed.sets[0].repetition_value, Some(Some(45)));
    assert_eq!(timed.sets[0].load_value, Some(None));
}

// @verifies REQ-0149
#[test]
fn active_workout_response_rejects_unknown_load_input_mode() {
    let error = active_workout_response(DomainActiveWorkout {
        id: "workout-id".to_owned(),
        training_plan_id: "plan-id".to_owned(),
        training_plan_name: "Plan".to_owned(),
        gym_id: None,
        gym_name: None,
        started_at: "2026-02-10T09:00:00Z".to_owned(),
        updated_at: "2026-02-10T09:05:00Z".to_owned(),
        current_exercise_position: 1,
        total_exercise_count: 1,
        exercises: vec![DomainActiveWorkoutExercise {
            training_plan_exercise_id: "exercise-id".to_owned(),
            position: 1,
            exercise_name: "Cable Fly".to_owned(),
            selected_training_plan_exercise_variant_id: Some("option-id".to_owned()),
            selected_variant_id: Some("variant-id".to_owned()),
            selected_variant_name: Some("Variant".to_owned()),
            repetition_kind: Some("REPS".to_owned()),
            load_input_mode: Some("ONE_SIDE".to_owned()),
            set_tracking_mode: Some("BILATERAL".to_owned()),
            selected_station_id: Some("station-id".to_owned()),
            selected_station_name: Some("Station".to_owned()),
            effective_guidance: crate::domain::TrainingPlanGuidanceValues::default(),
            skipped_at: None,
            completed_at: None,
            completed_sets: Vec::new(),
            suggested_set: DomainActiveWorkoutSet {
                set_index: 1,
                set_side: "BILATERAL".to_owned(),
                load_value: Some(30.0),
                repetition_value: Some(12),
                basis: crate::domain::SuggestionBasis::None,
                explanation: None,
                alternative: None,
                other_station_hint: None,
            },
            next_set: crate::domain::ActiveWorkoutNextSetHint {
                set_index: 1,
                set_side: "BILATERAL".to_owned(),
            },
        }],
    })
    .expect_err("response mapping must fail");

    assert_eq!(error.field, "load_input_mode");
    assert_eq!(error.value, "ONE_SIDE");
}

// @verifies REQ-0149
#[test]
fn workout_detail_response_rejects_unknown_set_tracking_mode() {
    let error = workout_detail_response(DomainWorkoutDetail {
        id: "workout-id".to_owned(),
        hero: DomainWorkoutDetailHero {
            training_plan_name: "Plan".to_owned(),
            started_at: Some("2026-02-10T09:00:00Z".to_owned()),
            completed_at: Some("2026-02-10T09:30:00Z".to_owned()),
            duration_minutes: Some(30),
            gym_name: Some("Gym".to_owned()),
        },
        completion_stats: DomainWorkoutDetailCompletionStats {
            exercise_count: 1,
            completed_set_count: 1,
            average_duration_minutes: Some(32),
            workout_progress: Some(1.0),
        },
        exercises: vec![DomainWorkoutDetailExercise {
            training_plan_exercise_id: "exercise-1".to_owned(),
            exercise_position: 1,
            exercise_name: "Split Squat".to_owned(),
            variant_id: Some("20000000-0000-0000-0000-000000000001".to_owned()),
            variant_name: Some("Dumbbell".to_owned()),
            station_name: Some("Rack 2".to_owned()),
            set_tracking_mode: Some("ALTERNATING".to_owned()),
            repetition_kind: Some("REPS".to_owned()),
            sets: vec![DomainWorkoutDetailSetLine {
                set_index: 1,
                set_side: "LEFT".to_owned(),
                load_value: Some(18.0),
                repetition_kind: Some("REPS".to_owned()),
                repetition_value: Some(10),
            }],
        }],
    })
    .expect_err("response mapping must fail");

    assert_eq!(error.field, "set_tracking_mode");
    assert_eq!(error.value, "ALTERNATING");
}

// @verifies REQ-0147
#[test]
fn workout_exercises_performance_response_accepts_matching_group_and_row_tones() {
    let response =
        workout_exercises_performance_response(vec![DomainWorkoutExercisesPerformanceGroup {
            tone: "GREEN".to_owned(),
            rows: vec![DomainWorkoutExercisesPerformanceRow {
                variant_id: "20000000-0000-0000-0000-000000000001".to_owned(),
                exercise_name: "Row".to_owned(),
                variant_name: "Cable Row".to_owned(),
                last_performed_at: "2026-04-20T10:30:00Z".to_owned(),
                last_performed_days_ago: 2,
                last_performed_first_set_display: "40 kg x 10 reps".to_owned(),
                selected_station_average_score_30d: Some(1.05),
                variant_session_count_30d: 4,
                performance_status: "AVAILABLE".to_owned(),
                performance_tone: "GREEN".to_owned(),
                score_trend_30d: None,
                strength_progression_12m: None,
                personal_records_12m: None,
            }],
        }])
        .expect("matching tones should map");

    assert_eq!(response.groups.len(), 1);
    assert_eq!(response.groups[0].rows.len(), 1);
    assert_eq!(response.groups[0].rows[0].variant_session_count_30d, 4);
}

// @verifies REQ-0147
#[test]
fn workout_exercises_performance_response_rejects_mismatched_group_and_row_tones() {
    let error =
        workout_exercises_performance_response(vec![DomainWorkoutExercisesPerformanceGroup {
            tone: "GREEN".to_owned(),
            rows: vec![DomainWorkoutExercisesPerformanceRow {
                variant_id: "20000000-0000-0000-0000-000000000001".to_owned(),
                exercise_name: "Row".to_owned(),
                variant_name: "Cable Row".to_owned(),
                last_performed_at: "2026-04-20T10:30:00Z".to_owned(),
                last_performed_days_ago: 2,
                last_performed_first_set_display: "40 kg x 10 reps".to_owned(),
                selected_station_average_score_30d: Some(1.01),
                variant_session_count_30d: 3,
                performance_status: "AVAILABLE".to_owned(),
                performance_tone: "YELLOW".to_owned(),
                score_trend_30d: None,
                strength_progression_12m: None,
                personal_records_12m: None,
            }],
        }])
        .expect_err("mismatched row/group tones must fail");

    assert_eq!(
        error.field,
        "workout_exercises_performance_group_row_tone_alignment"
    );
    assert_eq!(error.value, "group=GREEN,row=YELLOW");
}

// @verifies REQ-0126
#[test]
fn variant_requests_map_enums_to_canonical_tokens() {
    use crate::models::{
        exercise_variant_create_request as create, exercise_variant_update_request as update,
    };

    let created = super::ExerciseVariantCreateRequest {
        name: "Curl".to_owned(),
        requires_station: true,
        load_input_mode: create::LoadInputMode::PerSide,
        set_tracking_mode: create::SetTrackingMode::Unilateral,
        repetition_kind: create::RepetitionKind::Secs,
    }
    .into_domain();
    assert_eq!(created.load_input_mode, "PER_SIDE");
    assert_eq!(created.set_tracking_mode, "UNILATERAL");
    assert_eq!(created.repetition_kind, "SECS");
    assert!(created.requires_station);

    let updated = super::ExerciseVariantUpdateRequest {
        name: "Curl".to_owned(),
        requires_station: None,
        load_input_mode: Some(update::LoadInputMode::Total),
        set_tracking_mode: None,
        repetition_kind: Some(update::RepetitionKind::Reps),
    }
    .into_domain();
    assert_eq!(updated.load_input_mode.as_deref(), Some("TOTAL"));
    assert_eq!(updated.set_tracking_mode, None);
    assert_eq!(updated.repetition_kind.as_deref(), Some("REPS"));
    assert_eq!(updated.requires_station, None);
}

// @verifies REQ-0127
#[test]
fn training_plan_definition_request_converts_order_variants_and_guidance() {
    use crate::models::{
        TrainingPlanExerciseDefinitionRequest, TrainingPlanExerciseGuidance,
        TrainingPlanExerciseVariantGuidanceOverride, TrainingPlanGuidance,
        TrainingPlanGuidanceValues,
    };

    let values = |rep_min, rep_max, target_sets| TrainingPlanGuidanceValues {
        rep_min,
        rep_max,
        target_sets,
    };
    let request = super::TrainingPlanDefinitionRequest {
        name: "Push".to_owned(),
        exercises: vec![
            TrainingPlanExerciseDefinitionRequest {
                exercise_id: "e2".to_owned(),
                allowed_variant_ids: vec!["v3".to_owned(), "v1".to_owned()],
            },
            TrainingPlanExerciseDefinitionRequest {
                exercise_id: "e1".to_owned(),
                allowed_variant_ids: Vec::new(),
            },
        ],
        guidance: Some(Box::new(TrainingPlanGuidance {
            exercises: vec![TrainingPlanExerciseGuidance {
                set_drop_percent: None,
                exercise_id: "e2".to_owned(),
                defaults: Box::new(values(Some(8), Some(12), Some(3))),
                variant_overrides: vec![TrainingPlanExerciseVariantGuidanceOverride {
                    variant_id: "v3".to_owned(),
                    guidance: Box::new(values(None, None, Some(5))),
                }],
            }],
        })),
        replace_existing_variant_override_count: Some(2),
    };

    let converted = request.into_domain();

    assert_eq!(converted.definition.name, "Push");
    let ids: Vec<_> = converted
        .definition
        .exercises
        .iter()
        .map(|exercise| exercise.exercise_id.as_str())
        .collect();
    assert_eq!(ids, ["e2", "e1"]);
    assert_eq!(
        converted.definition.exercises[0].allowed_variant_ids,
        ["v3", "v1"]
    );
    assert_eq!(converted.replace_existing_variant_override_count, Some(2));
    let guidance = converted.guidance.expect("guidance should be kept");
    assert_eq!(guidance.exercises[0].defaults.rep_min, Some(8));
    assert_eq!(guidance.exercises[0].defaults.rep_max, Some(12));
    assert_eq!(guidance.exercises[0].defaults.target_sets, Some(3));
    assert_eq!(guidance.exercises[0].variant_overrides[0].variant_id, "v3");
    assert_eq!(
        guidance.exercises[0].variant_overrides[0]
            .guidance
            .target_sets,
        Some(5)
    );
}

// @verifies REQ-0128
#[test]
fn load_profile_requests_map_unit_and_definition_kind_to_canonical_tokens() {
    use crate::models::{
        load_profile_create_request as create, load_profile_definition as definition,
        load_profile_update_request as update,
    };

    let definition_input = |kind| {
        Box::new(super::LoadProfileDefinitionRequest {
            kind,
            values: Some(vec![5.0, 10.0]),
            min: Some(2.5),
            step: Some(2.5),
        })
    };

    let created = super::LoadProfileCreateRequest {
        name: "Plates".to_owned(),
        weight_unit: create::WeightUnit::Lbs,
        definition: definition_input(definition::Kind::FixedList),
    }
    .validate_and_into_domain()
    .expect("create should convert");
    assert_eq!(created.weight_unit, "LBS");
    assert_eq!(created.definition.kind, "fixed_list");
    assert_eq!(created.definition.values, Some(vec![5.0, 10.0]));
    assert_eq!(created.definition.min, Some(2.5));
    assert_eq!(created.definition.step, Some(2.5));

    let updated = super::LoadProfileUpdateRequest {
        name: "Plates".to_owned(),
        weight_unit: Some(update::WeightUnit::Kg),
        definition: Some(definition_input(definition::Kind::Formula)),
    }
    .validate_and_into_domain()
    .expect("update should convert");
    assert_eq!(updated.weight_unit.as_deref(), Some("KG"));
    assert_eq!(updated.definition.expect("definition kept").kind, "formula");

    let untouched = super::LoadProfileUpdateRequest {
        name: "Plates".to_owned(),
        weight_unit: None,
        definition: None,
    }
    .validate_and_into_domain()
    .expect("update should convert");
    assert_eq!(untouched.weight_unit, None);
    assert_eq!(untouched.definition, None);
}

// @verifies REQ-0139
#[test]
fn historical_workout_sets_are_mapped_to_canonical_first_bilateral_kg_sets() {
    let workout = sample_create_workout_request()
        .validate_and_into_domain()
        .expect("request should validate");

    let set = &workout.exercises[0].sets[0];
    assert_eq!(set.set_index, 1);
    assert_eq!(set.set_side, "BILATERAL");
    assert_eq!(set.load_display_unit, "kg");
    assert_eq!(set.load_display_value, Some(20.0));
    assert_eq!(set.load_canonical_kg, Some(20.0));
    assert_eq!(set.repetition_value, Some(10));
    assert_eq!(set.completed_at.as_deref(), Some("2026-01-20T09:20:00Z"));
}

// @verifies REQ-0218, REQ-0219
#[test]
fn active_set_draft_validation_rejects_invalid_load_and_repetitions() {
    use super::{ActiveWorkoutSetDraftInput, validate_active_set_draft_input};

    assert!(
        validate_active_set_draft_input(&ActiveWorkoutSetDraftInput {
            load_value: None,
            repetition_value: None,
        })
        .is_ok()
    );
    assert_validation_message(
        validate_active_set_draft_input(&ActiveWorkoutSetDraftInput {
            load_value: Some(-0.5),
            repetition_value: Some(5),
        }),
        "set.load_value must be a non-negative finite number when provided",
    );
    assert_validation_message(
        validate_active_set_draft_input(&ActiveWorkoutSetDraftInput {
            load_value: Some(f64::NAN),
            repetition_value: None,
        }),
        "set.load_value must be a non-negative finite number when provided",
    );
    assert_validation_message(
        validate_active_set_draft_input(&ActiveWorkoutSetDraftInput {
            load_value: Some(10.0),
            repetition_value: Some(0),
        }),
        "set.repetition_value must be greater than 0 when provided",
    );
}

// @verifies REQ-0146
#[test]
fn workout_progress_entry_response_hides_unavailable_progress_and_reports_status() {
    let entry = |workout_progress| DomainWorkoutProgressEntry {
        id: "w".to_owned(),
        training_plan_name: "Plan".to_owned(),
        completed_at: "2026-02-10T09:00:00Z".to_owned(),
        workout_progress,
    };

    let missing = workout_progress_entry_response(entry(None));
    assert_eq!(missing.workout_progress, None);
    assert_eq!(
        missing.workout_progress_status,
        super::WorkoutProgressStatusResponse::NotEnoughData
    );

    let present = workout_progress_entry_response(entry(Some(1.0)));
    assert_eq!(present.workout_progress, Some(1.0));
    assert_eq!(
        present.workout_progress_status,
        super::WorkoutProgressStatusResponse::Available
    );
}

// @verifies REQ-0148
#[test]
fn performance_response_rejects_status_and_tone_outside_the_contract_vocabulary() {
    let row = |status: &str, tone: &str| DomainWorkoutExercisesPerformanceRow {
        variant_id: "20000000-0000-0000-0000-000000000001".to_owned(),
        exercise_name: "Row".to_owned(),
        variant_name: "Cable Row".to_owned(),
        last_performed_at: "2026-04-20T10:30:00Z".to_owned(),
        last_performed_days_ago: 2,
        last_performed_first_set_display: "40 kg x 10 reps".to_owned(),
        selected_station_average_score_30d: None,
        variant_session_count_30d: 1,
        performance_status: status.to_owned(),
        performance_tone: tone.to_owned(),
        score_trend_30d: None,
        strength_progression_12m: None,
        personal_records_12m: None,
    };

    let bad_status =
        workout_exercises_performance_response(vec![DomainWorkoutExercisesPerformanceGroup {
            tone: "GREEN".to_owned(),
            rows: vec![row("UNKNOWN", "GREEN")],
        }])
        .expect_err("unknown status must fail");
    assert_eq!(bad_status.field, "workout_exercises_performance_status");
    assert_eq!(bad_status.value, "UNKNOWN");

    let bad_tone =
        workout_exercises_performance_response(vec![DomainWorkoutExercisesPerformanceGroup {
            tone: "PURPLE".to_owned(),
            rows: Vec::new(),
        }])
        .expect_err("unknown tone must fail");
    assert_eq!(bad_tone.field, "workout_exercises_performance_group_tone");
    assert_eq!(bad_tone.value, "PURPLE");
}

// @verifies REQ-1136
#[test]
fn utc_offset_defaults_to_utc_and_stays_within_real_time_zones() {
    assert_eq!(validate_utc_offset(None).expect("default"), 0);
    assert_eq!(validate_utc_offset(Some(-720)).expect("minimum"), -720);
    assert_eq!(validate_utc_offset(Some(840)).expect("maximum"), 840);
    for offset in [-721, 841] {
        assert!(matches!(
            validate_utc_offset(Some(offset)),
            Err(ApiError::Validation(_))
        ));
    }
}

// @verifies REQ-1188
#[test]
fn active_workout_response_carries_basis_explanation_alternative_and_hint() {
    let response = per_side_secs_workout_response(DomainActiveWorkoutSet {
        set_index: 1,
        set_side: "BILATERAL".to_owned(),
        load_value: Some(30.0),
        repetition_value: None,
        basis: crate::domain::SuggestionBasis::None,
        explanation: Some("No history at this station.".to_owned()),
        alternative: Some(crate::domain::SuggestionAlternative {
            load_value: Some(26.0),
            repetition_value: Some(8),
            explanation: "Lighter.".to_owned(),
        }),
        other_station_hint: Some(crate::domain::OtherStationHint {
            station_name: "Dumbbell Rack".to_owned(),
            load_value: Some(20.0),
            repetition_value: Some(9),
            completed_at: "2026-03-10T09:30:00Z".to_owned(),
        }),
    });

    let suggested_set = serde_json::to_value(&response.workout.exercises[0].suggested_set)
        .expect("suggested set should serialize");
    assert_eq!(suggested_set["basis"], serde_json::json!("NONE"));
    assert_eq!(
        suggested_set["explanation"],
        serde_json::json!("No history at this station.")
    );
    assert_eq!(
        suggested_set["alternative"],
        serde_json::json!({
            "suggested_load_input_kg": 13.0,
            "suggested_load_total_kg": 26.0,
            "repetition_value": 8,
            "explanation": "Lighter."
        })
    );
    assert_eq!(
        suggested_set["other_station_hint"],
        serde_json::json!({
            "station_name": "Dumbbell Rack",
            "load_input_kg": 10.0,
            "load_total_kg": 20.0,
            "repetition_value": 9,
            "completed_at": "2026-03-10T09:30:00Z"
        })
    );
}
