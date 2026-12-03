use super::map_workout_validation_error;
use crate::{
    api::ApiError,
    application::workouts::{MissingExerciseRealizability, WorkoutValidationError},
};

// @verifies REQ-0210
#[test]
fn configured_gym_start_blocked_mapping_includes_selected_gym_and_sorted_missing_exercises() {
    let mapped = map_workout_validation_error(WorkoutValidationError::ConfiguredGymStartBlocked {
        message: "blocked".to_owned(),
        selected_gym_id: "gym-1".to_owned(),
        missing_exercises: vec![
            MissingExerciseRealizability {
                training_plan_exercise_id: "z".to_owned(),
                exercise_name: "Third".to_owned(),
                exercise_position: 3,
                reason: "no_realizable_option_in_selected_gym".to_owned(),
            },
            MissingExerciseRealizability {
                training_plan_exercise_id: "a".to_owned(),
                exercise_name: "First".to_owned(),
                exercise_position: 1,
                reason: "no_realizable_option_in_selected_gym".to_owned(),
            },
        ],
    });

    match mapped {
        ApiError::ValidationWithDetails { details, .. } => {
            assert_eq!(details.selected_gym_id.as_deref(), Some("gym-1"));
            assert_eq!(details.missing_exercises.len(), 2);
            assert_eq!(details.missing_exercises[0].training_plan_exercise_id, "a");
            assert_eq!(details.missing_exercises[1].training_plan_exercise_id, "z");
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0154
#[test]
fn workout_service_errors_map_to_validation_not_found_and_internal() {
    assert!(matches!(
        map_workout_validation_error(WorkoutValidationError::Validation("bad".to_owned())),
        ApiError::Validation(message) if message == "bad"
    ));
    assert!(matches!(
        map_workout_validation_error(WorkoutValidationError::NotFound("gone".to_owned())),
        ApiError::NotFound(message) if message == "gone"
    ));
    assert!(matches!(
        map_workout_validation_error(WorkoutValidationError::Internal),
        ApiError::Internal
    ));
    assert!(matches!(
        map_workout_validation_error(WorkoutValidationError::Persistence(
            crate::persistence::PersistenceError::Conflict("busy".to_owned())
        )),
        ApiError::Conflict(message) if message == "busy"
    ));
}
