#[path = "persistence_integration/active_workout_lifecycle.rs"]
mod active_workout_lifecycle;
#[path = "persistence_integration/durability_and_cancel.rs"]
mod durability_and_cancel;
#[path = "persistence_integration/options_and_gyms.rs"]
mod options_and_gyms;
#[path = "persistence_integration/progression_and_stationless.rs"]
mod progression_and_stationless;
#[path = "persistence_integration/session_history.rs"]
mod session_history;
#[path = "persistence_integration/strava_connections.rs"]
mod strava_connections;
#[path = "persistence_integration/strava_shares.rs"]
mod strava_shares;
#[path = "persistence_integration/suggestion_engine.rs"]
mod suggestion_engine;
mod support;
#[path = "persistence_integration/training_plan_writes.rs"]
mod training_plan_writes;
#[path = "persistence_integration/user_scope_and_seed.rs"]
mod user_scope_and_seed;
#[path = "persistence_integration/workout_persistence.rs"]
mod workout_persistence;

use self::support::{TestDatabase, test_lock};
use pumpbuddy_backend::application::workouts::{
    WorkoutValidationError, fetch_active_workout_by_id_from_repository,
    fetch_active_workout_from_repository, fetch_workout_summary_from_repository,
};
use pumpbuddy_backend::domain::{
    ActiveWorkoutSet, GymStationAvailability, GymUpdate, NewGym, NewWorkout, NewWorkoutExercise,
    NewWorkoutSet, ProgressionOutcome, SuggestionBasis,
};
use pumpbuddy_backend::persistence::{DomainRepository, PersistenceError};
use sqlx::Row;
use std::collections::{BTreeMap, HashSet};

const DEV_USER_ID: &str = "00000000-0000-0000-0000-000000000001";
const USER_B_ID: &str = "00000000-0000-0000-0000-000000000012";

fn persistence_error_from_validation(
    error: WorkoutValidationError,
) -> pumpbuddy_backend::persistence::PersistenceError {
    match error {
        WorkoutValidationError::Persistence(error) => error,
        WorkoutValidationError::NotFound(message) => {
            pumpbuddy_backend::persistence::PersistenceError::NotFound(message)
        }
        WorkoutValidationError::Validation(message)
        | WorkoutValidationError::ConfiguredGymStartBlocked { message, .. } => {
            pumpbuddy_backend::persistence::PersistenceError::Conflict(message)
        }
        WorkoutValidationError::Internal => {
            pumpbuddy_backend::persistence::PersistenceError::Conflict(
                "Internal workout validation error".to_owned(),
            )
        }
    }
}

// Test-only compatibility shim:
// keep integration tests readable while production repository APIs stay
// explicitly user-scoped.
trait LegacyRepositoryTestExt {
    async fn fetch_training_plan_exercise_variant_summaries(
        &self,
        training_plan_id: &str,
        gym_id: &str,
    ) -> Result<
        Vec<pumpbuddy_backend::domain::ConfiguredGymTrainingPlanExerciseVariantOption>,
        pumpbuddy_backend::persistence::PersistenceError,
    >;
    async fn fetch_gym_summaries(
        &self,
    ) -> Result<
        Vec<pumpbuddy_backend::domain::GymSummary>,
        pumpbuddy_backend::persistence::PersistenceError,
    >;
    async fn create_workout(
        &self,
        new_workout: &NewWorkout,
    ) -> Result<pumpbuddy_backend::domain::Workout, pumpbuddy_backend::persistence::PersistenceError>;
    async fn fetch_workout(
        &self,
        workout_id: &str,
    ) -> Result<
        Option<pumpbuddy_backend::domain::Workout>,
        pumpbuddy_backend::persistence::PersistenceError,
    >;
    async fn fetch_workout_summary(
        &self,
        workout_id: &str,
    ) -> Result<
        Option<pumpbuddy_backend::domain::WorkoutSummary>,
        pumpbuddy_backend::persistence::PersistenceError,
    >;
    async fn create_active_workout(
        &self,
        new_workout: &NewWorkout,
    ) -> Result<
        pumpbuddy_backend::domain::ActiveWorkout,
        pumpbuddy_backend::persistence::PersistenceError,
    >;
    async fn fetch_first_active_workout(
        &self,
    ) -> Result<
        Option<pumpbuddy_backend::domain::ActiveWorkout>,
        pumpbuddy_backend::persistence::PersistenceError,
    >;
    async fn fetch_active_workout(
        &self,
        workout_id: &str,
    ) -> Result<
        Option<pumpbuddy_backend::domain::ActiveWorkout>,
        pumpbuddy_backend::persistence::PersistenceError,
    >;
    async fn update_active_workout(
        &self,
        workout_id: &str,
        new_workout: &NewWorkout,
    ) -> Result<
        pumpbuddy_backend::domain::ActiveWorkout,
        pumpbuddy_backend::persistence::PersistenceError,
    >;
    async fn complete_active_workout(
        &self,
        workout_id: &str,
        new_workout: &NewWorkout,
    ) -> Result<
        pumpbuddy_backend::domain::WorkoutSummary,
        pumpbuddy_backend::persistence::PersistenceError,
    >;
    async fn cancel_active_workout(
        &self,
        workout_id: &str,
    ) -> Result<(), pumpbuddy_backend::persistence::PersistenceError>;
}

impl LegacyRepositoryTestExt for DomainRepository {
    async fn fetch_training_plan_exercise_variant_summaries(
        &self,
        training_plan_id: &str,
        gym_id: &str,
    ) -> Result<
        Vec<pumpbuddy_backend::domain::ConfiguredGymTrainingPlanExerciseVariantOption>,
        pumpbuddy_backend::persistence::PersistenceError,
    > {
        self.fetch_training_plan_exercise_variant_summaries_for_user(
            training_plan_id,
            gym_id,
            DEV_USER_ID,
        )
        .await
    }

    async fn fetch_gym_summaries(
        &self,
    ) -> Result<
        Vec<pumpbuddy_backend::domain::GymSummary>,
        pumpbuddy_backend::persistence::PersistenceError,
    > {
        self.fetch_gym_summaries_for_user(DEV_USER_ID).await
    }

    async fn create_workout(
        &self,
        new_workout: &NewWorkout,
    ) -> Result<pumpbuddy_backend::domain::Workout, pumpbuddy_backend::persistence::PersistenceError>
    {
        self.create_workout_for_user(new_workout, DEV_USER_ID).await
    }

    async fn fetch_workout(
        &self,
        workout_id: &str,
    ) -> Result<
        Option<pumpbuddy_backend::domain::Workout>,
        pumpbuddy_backend::persistence::PersistenceError,
    > {
        self.fetch_workout_for_user(workout_id, DEV_USER_ID).await
    }

    async fn fetch_workout_summary(
        &self,
        workout_id: &str,
    ) -> Result<
        Option<pumpbuddy_backend::domain::WorkoutSummary>,
        pumpbuddy_backend::persistence::PersistenceError,
    > {
        match fetch_workout_summary_from_repository(self, workout_id, DEV_USER_ID).await {
            Ok(summary) => Ok(Some(summary)),
            Err(WorkoutValidationError::NotFound(_)) => Ok(None),
            Err(error) => Err(persistence_error_from_validation(error)),
        }
    }

    async fn create_active_workout(
        &self,
        new_workout: &NewWorkout,
    ) -> Result<
        pumpbuddy_backend::domain::ActiveWorkout,
        pumpbuddy_backend::persistence::PersistenceError,
    > {
        self.create_active_workout_for_user(new_workout, DEV_USER_ID)
            .await?;
        fetch_active_workout_from_repository(self, DEV_USER_ID)
            .await
            .map_err(persistence_error_from_validation)
    }

    async fn fetch_first_active_workout(
        &self,
    ) -> Result<
        Option<pumpbuddy_backend::domain::ActiveWorkout>,
        pumpbuddy_backend::persistence::PersistenceError,
    > {
        match fetch_active_workout_from_repository(self, DEV_USER_ID).await {
            Ok(workout) => Ok(Some(workout)),
            Err(WorkoutValidationError::NotFound(_)) => Ok(None),
            Err(error) => Err(persistence_error_from_validation(error)),
        }
    }

    async fn fetch_active_workout(
        &self,
        workout_id: &str,
    ) -> Result<
        Option<pumpbuddy_backend::domain::ActiveWorkout>,
        pumpbuddy_backend::persistence::PersistenceError,
    > {
        match fetch_active_workout_by_id_from_repository(self, workout_id, DEV_USER_ID).await {
            Ok(workout) => Ok(Some(workout)),
            Err(WorkoutValidationError::NotFound(_)) => Ok(None),
            Err(error) => Err(persistence_error_from_validation(error)),
        }
    }

    async fn update_active_workout(
        &self,
        workout_id: &str,
        new_workout: &NewWorkout,
    ) -> Result<
        pumpbuddy_backend::domain::ActiveWorkout,
        pumpbuddy_backend::persistence::PersistenceError,
    > {
        self.update_active_workout_for_user(workout_id, new_workout, DEV_USER_ID)
            .await?;
        fetch_active_workout_by_id_from_repository(self, workout_id, DEV_USER_ID)
            .await
            .map_err(persistence_error_from_validation)
    }

    async fn complete_active_workout(
        &self,
        workout_id: &str,
        new_workout: &NewWorkout,
    ) -> Result<
        pumpbuddy_backend::domain::WorkoutSummary,
        pumpbuddy_backend::persistence::PersistenceError,
    > {
        self.complete_active_workout_for_user(workout_id, new_workout, DEV_USER_ID)
            .await?;
        fetch_workout_summary_from_repository(self, workout_id, DEV_USER_ID)
            .await
            .map_err(persistence_error_from_validation)
    }

    async fn cancel_active_workout(
        &self,
        workout_id: &str,
    ) -> Result<(), pumpbuddy_backend::persistence::PersistenceError> {
        self.cancel_active_workout_for_user(workout_id, DEV_USER_ID)
            .await
    }
}

async fn clear_user_workout_history(pool: &sqlx::PgPool, user_id: &str) {
    sqlx::query("DELETE FROM workout_sets WHERE user_id = $1::uuid")
        .bind(user_id)
        .execute(pool)
        .await
        .expect("workout set cleanup should succeed");

    sqlx::query("DELETE FROM workout_exercises WHERE user_id = $1::uuid")
        .bind(user_id)
        .execute(pool)
        .await
        .expect("workout exercise cleanup should succeed");

    sqlx::query("DELETE FROM workouts WHERE user_id = $1::uuid")
        .bind(user_id)
        .execute(pool)
        .await
        .expect("workout cleanup should succeed");
}

fn completed_single_exercise_workout(
    completed_at: &str,
    variant_id: &str,
    station_id: Option<&str>,
    option_id: &str,
    repetition_value: i32,
    load_kg: f64,
) -> NewWorkout {
    NewWorkout {
        training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
        gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
        started_at: Some("2026-01-01T09:00:00Z".to_owned()),
        completed_at: Some(completed_at.to_owned()),
        current_exercise_position: Some(1),
        exercises: vec![NewWorkoutExercise {
            training_plan_exercise_id: "32000000-0000-0000-0000-000000000001".to_owned(),
            position: 1,
            selected_variant_id: Some(variant_id.to_owned()),
            selected_station_id: station_id.map(str::to_owned),
            selected_training_plan_exercise_variant_id: Some(option_id.to_owned()),
            load_input_mode: None,
            set_tracking_mode: Some("BILATERAL".to_owned()),
            skipped_at: None,
            completed_at: Some(completed_at.to_owned()),
            sets: vec![NewWorkoutSet {
                set_index: 1,
                set_side: "BILATERAL".to_owned(),
                repetition_kind: None,
                repetition_value: Some(repetition_value),
                load_display_value: Some(load_kg),
                load_display_unit: "kg".to_owned(),
                load_canonical_kg: Some(load_kg),
                completed_at: Some(completed_at.to_owned()),
                suggestion: None,
            }],
        }],
    }
}

fn completed_four_exercise_workout_for_progress(
    completed_at: &str,
    covered_exercise_count: usize,
) -> NewWorkout {
    let covered_variant_id = "20000000-0000-0000-0000-000000000001";
    let uncovered_variant_id = "20000000-0000-0000-0000-000000000004";

    let covered_exercise =
        |position: i32, repetition_value: i32, load_kg: f64| NewWorkoutExercise {
            training_plan_exercise_id: "32000000-0000-0000-0000-000000000001".to_owned(),
            position,
            selected_variant_id: Some(covered_variant_id.to_owned()),
            selected_station_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            selected_training_plan_exercise_variant_id: Some(
                "33000000-0000-0000-0000-000000000001".to_owned(),
            ),
            load_input_mode: None,
            set_tracking_mode: Some("BILATERAL".to_owned()),
            skipped_at: None,
            completed_at: Some(completed_at.to_owned()),
            sets: vec![NewWorkoutSet {
                set_index: 1,
                set_side: "BILATERAL".to_owned(),
                repetition_kind: None,
                repetition_value: Some(repetition_value),
                load_display_value: Some(load_kg),
                load_display_unit: "kg".to_owned(),
                load_canonical_kg: Some(load_kg),
                completed_at: Some(completed_at.to_owned()),
                suggestion: None,
            }],
        };

    let uncovered_exercise =
        |position: i32, repetition_value: i32, load_kg: f64| NewWorkoutExercise {
            training_plan_exercise_id: "32000000-0000-0000-0000-000000000005".to_owned(),
            position,
            selected_variant_id: Some(uncovered_variant_id.to_owned()),
            selected_station_id: None,
            selected_training_plan_exercise_variant_id: Some(
                "33000000-0000-0000-0000-000000000005".to_owned(),
            ),
            load_input_mode: None,
            set_tracking_mode: Some("BILATERAL".to_owned()),
            skipped_at: None,
            completed_at: Some(completed_at.to_owned()),
            sets: vec![NewWorkoutSet {
                set_index: 1,
                set_side: "BILATERAL".to_owned(),
                repetition_kind: None,
                repetition_value: Some(repetition_value),
                load_display_value: Some(load_kg),
                load_display_unit: "kg".to_owned(),
                load_canonical_kg: Some(load_kg),
                completed_at: Some(completed_at.to_owned()),
                suggestion: None,
            }],
        };

    let mut exercises = Vec::with_capacity(4);
    exercises.push(covered_exercise(1, 20, 10.0)); // ratio 2.00 => clamp 1.20
    exercises.push(covered_exercise(2, 5, 10.0)); // ratio 0.50 => clamp 0.70
    exercises.push(if covered_exercise_count >= 3 {
        covered_exercise(3, 10, 10.0) // ratio 1.00
    } else {
        uncovered_exercise(3, 9, 10.0)
    });
    exercises.push(uncovered_exercise(4, 9, 10.0));

    NewWorkout {
        training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
        gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
        started_at: Some("2026-01-01T09:00:00Z".to_owned()),
        completed_at: Some(completed_at.to_owned()),
        current_exercise_position: Some(4),
        exercises,
    }
}

fn active_workout_fixture() -> NewWorkout {
    NewWorkout {
        training_plan_id: "30000000-0000-0000-0000-000000000002".to_owned(),
        gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
        started_at: Some("2026-02-01T09:00:00Z".to_owned()),
        completed_at: None,
        current_exercise_position: Some(1),
        exercises: vec![NewWorkoutExercise {
            training_plan_exercise_id: "32000000-0000-0000-0000-000000000007".to_owned(),
            position: 1,
            selected_variant_id: Some("20000000-0000-0000-0000-00000000000e".to_owned()),
            selected_station_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            selected_training_plan_exercise_variant_id: Some(
                "33000000-0000-0000-0000-000000000008".to_owned(),
            ),
            load_input_mode: None,
            set_tracking_mode: None,
            skipped_at: None,
            completed_at: None,
            sets: vec![NewWorkoutSet {
                set_index: 1,
                set_side: "BILATERAL".to_owned(),
                repetition_kind: None,
                repetition_value: Some(10),
                load_display_value: Some(20.0),
                load_display_unit: "kg".to_owned(),
                load_canonical_kg: Some(20.0),
                completed_at: Some("2026-02-01T09:05:00Z".to_owned()),
                suggestion: None,
            }],
        }],
    }
}
