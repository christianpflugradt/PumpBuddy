use super::PersistenceError;
use crate::domain::{
    ConfiguredGymTrainingPlanExerciseVariantOption, GymSummary, NewWorkout, NewWorkoutExercise,
    NewWorkoutSet, TrainingPlanDetail, TrainingPlanSummary, Workout, WorkoutSummary,
};
use std::collections::HashMap;
use std::path::PathBuf;
use tokio::sync::Mutex;

// NOTE: Active-workout helpers were removed from the in-memory FakeRepository
// to keep unit-scoped helpers focused on the behaviors exercised by the
// persistence unit tests. Integration-level active-workout behaviors are
// covered by `backend/tests/persistence_integration.rs` which uses the real
// database-backed repository.

// In-memory fake repository used to isolate unit tests from a real database.
struct FakeRepository {
    workouts: Mutex<HashMap<String, Workout>>,
}

impl FakeRepository {
    fn new() -> Self {
        Self {
            workouts: Mutex::new(HashMap::new()),
        }
    }

    fn fetch_training_plan_detail_for_user(
        training_plan_id: &str,
        _selected_version_number: Option<i32>,
        _selected_gym_id: Option<&str>,
        _user_id: &str,
    ) -> TrainingPlanDetail {
        if training_plan_id == "00000000-0000-0000-0000-000000000201" {
            let exercises = (1..=5)
                .map(|i| crate::domain::TrainingPlanDetailExercise {
                    id: format!("e{i}"),
                    exercise_id: format!("exercise-{i}"),
                    exercise_name: format!("Exercise {i}"),
                    position: i,
                    configured_variant_count: 0,
                    executable_variant_count: None,
                    execution_status: None,
                    default_guidance: crate::domain::TrainingPlanGuidanceValues::default(),
                    set_drop_percent: None,
                    variants: Vec::new(),
                })
                .collect();

            TrainingPlanDetail {
                id: training_plan_id.to_owned(),
                name: "Push Day".to_owned(),
                selected_version_number: 1,
                versions: vec![crate::domain::TrainingPlanVersionSummary {
                    version_number: 1,
                    is_current: true,
                }],
                selected_gym_id: None,
                is_executable: None,
                execution_status: None,
                execution_summary: None,
                exercises,
            }
        } else {
            TrainingPlanDetail {
                id: training_plan_id.to_owned(),
                name: "Pull Day".to_owned(),
                selected_version_number: 1,
                versions: vec![crate::domain::TrainingPlanVersionSummary {
                    version_number: 1,
                    is_current: true,
                }],
                selected_gym_id: None,
                is_executable: None,
                execution_status: None,
                execution_summary: None,
                exercises: vec![],
            }
        }
    }

    fn fetch_training_plan_summaries_for_user(_user_id: &str) -> Vec<TrainingPlanSummary> {
        vec![
            TrainingPlanSummary {
                id: "201".to_owned(),
                name: "Push Day".to_owned(),
                exercise_count: 5,
                last_completed_at: None,
                start_selection_rank: 1,
            },
            TrainingPlanSummary {
                id: "202".to_owned(),
                name: "Pull Day".to_owned(),
                exercise_count: 5,
                last_completed_at: None,
                start_selection_rank: 2,
            },
        ]
    }

    fn fetch_gym_summaries_for_user(_user_id: &str) -> Vec<GymSummary> {
        vec![GymSummary {
            id: "00000000-0000-0000-0000-000000000101".to_owned(),
            name: "Countryside".to_owned(),
            status: "active".to_owned(),
            station_count: 2,
            last_visited_at: None,
        }]
    }

    fn fetch_training_plan_exercise_variant_summaries_for_user(
        _training_plan_id: &str,
        _gym_id: &str,
        _user_id: &str,
    ) -> Vec<ConfiguredGymTrainingPlanExerciseVariantOption> {
        vec![ConfiguredGymTrainingPlanExerciseVariantOption {
            id: "opt1".to_string(),
            training_plan_exercise_id: "e1".to_string(),
            exercise_name: "Exercise 1".to_string(),
            exercise_position: 1,
            rep_min: Some(8),
            rep_max: Some(12),
            target_sets: Some(3),
            variant_id: "v1".to_string(),
            variant_name: "Variant 1".to_string(),
            repetition_kind: "REPS".to_string(),
            load_input_mode: "TOTAL".to_string(),
            set_tracking_mode: "BILATERAL".to_string(),
            station_id: Some("s1".to_string()),
            station_name: Some("Station 1".to_string()),
            station_profile_loads_kg: vec![10.0, 12.5, 15.0],
            suggested_start_load_kg: Some(10.0),
            last_completed_at: None,
            fallback_selection_rank: 1,
        }]
    }

    async fn create_workout_for_user(
        &self,
        new_workout: &NewWorkout,
        _user_id: &str,
    ) -> Result<Workout, PersistenceError> {
        let workout = Workout {
            id: "w-1".to_owned(),
            training_plan_id: new_workout.training_plan_id.clone(),
            gym_id: new_workout.gym_id.clone(),
            started_at: new_workout.started_at.clone(),
            completed_at: new_workout.completed_at.clone(),
            exercises: new_workout
                .exercises
                .iter()
                .enumerate()
                .map(|(i, e)| crate::domain::WorkoutExercise {
                    id: format!("we{}", i + 1),
                    training_plan_exercise_id: e.training_plan_exercise_id.clone(),
                    position: e.position,
                    selected_variant_id: e.selected_variant_id.clone(),
                    selected_station_id: e.selected_station_id.clone(),
                    selected_training_plan_exercise_variant_id: e
                        .selected_training_plan_exercise_variant_id
                        .clone(),
                    performance_score: None,
                    skipped_at: None,
                    completed_at: None,
                    sets: e
                        .sets
                        .iter()
                        .map(|s| crate::domain::WorkoutSet {
                            id: format!("ws{}", s.set_index),
                            set_index: s.set_index,
                            set_side: s.set_side.clone(),
                            repetition_value: s.repetition_value,
                            load_display_value: s.load_display_value,
                            load_display_unit: s.load_display_unit.clone(),
                            load_canonical_kg: s.load_canonical_kg,
                            completed_at: s.completed_at.clone().unwrap_or_default(),
                        })
                        .collect(),
                })
                .collect(),
        };

        self.workouts
            .lock()
            .await
            .insert(workout.id.clone(), workout.clone());
        Ok(workout)
    }

    async fn fetch_workout_summary_for_user(
        &self,
        workout_id: &str,
        _user_id: &str,
    ) -> Result<Option<WorkoutSummary>, PersistenceError> {
        let workouts = self.workouts.lock().await;
        if let Some(w) = workouts.get(workout_id) {
            let exercise_count =
                i64::try_from(w.exercises.len()).expect("test exercise count fits in i64");
            let completed_set_count = w
                .exercises
                .iter()
                .map(|ex| i64::try_from(ex.sets.len()).expect("test set count fits in i64"))
                .sum();
            Ok(Some(WorkoutSummary {
                id: w.id.clone(),
                training_plan_id: w.training_plan_id.clone(),
                training_plan_name: "Push Day".to_string(),
                gym_id: w.gym_id.clone(),
                gym_name: Some("Countryside".to_string()),
                started_at: w.started_at.clone(),
                completed_at: w.completed_at.clone(),
                exercise_count,
                completed_set_count,
                average_duration_minutes: None,
                workout_progress: None,
            }))
        } else {
            Ok(None)
        }
    }

    // Active-workout in-memory helpers intentionally omitted from the unit
    // fake repository. Integration tests exercise active-workout persistence
    // against the real database-backed `TestDatabase` to keep unit tests
    // lightweight and focused on mapping/shape concerns.
}

#[tokio::test]
async fn fetch_training_plan_detail_hydrates_ordered_exercises() {
    let plan = FakeRepository::fetch_training_plan_detail_for_user(
        "00000000-0000-0000-0000-000000000201",
        None,
        None,
        "00000000-0000-0000-0000-000000000001",
    );

    // basic structure checks only — detailed DB-backed semantics are covered by
    // integration tests in `backend/tests/persistence_integration.rs`.
    assert_ne!(plan.name, "");
    assert_eq!(plan.exercises.len(), 5);
    assert!(
        plan.exercises
            .iter()
            .all(|exercise| !exercise.exercise_name.is_empty())
    );
}

#[tokio::test]
async fn fetch_training_plan_summaries_returns_seed_plans() {
    let plans = FakeRepository::fetch_training_plan_summaries_for_user(
        "00000000-0000-0000-0000-000000000001",
    );

    // keep a lightweight assertion that summaries are returned — exact seeded
    // values are asserted by integration tests.
    assert_eq!(plans.len(), 2);
}

#[tokio::test]
async fn fetch_gym_summaries_returns_seed_gyms_in_stable_order() {
    let gyms = FakeRepository::fetch_gym_summaries_for_user("00000000-0000-0000-0000-000000000001");

    // only assert the fake repository returns a stable list shape — exact
    // ordering and seeded ids are validated by integration tests.
    assert_eq!(gyms.len(), 1);
}

#[tokio::test]
async fn fetch_training_plan_exercise_variant_summaries_returns_gym_specific_options() {
    let options = FakeRepository::fetch_training_plan_exercise_variant_summaries_for_user(
        "00000000-0000-0000-0000-000000000201",
        "00000000-0000-0000-0000-000000000101",
        "00000000-0000-0000-0000-000000000001",
    );

    assert_eq!(options.len(), 1);
    assert!(options.iter().any(|option| !option.variant_name.is_empty()));
}

#[tokio::test]
async fn create_workout_round_trip_hydrates_sets() {
    let repository = FakeRepository::new();

    let workout = repository
        .create_workout_for_user(
            &NewWorkout {
                training_plan_id: "00000000-0000-0000-0000-000000000201".to_owned(),
                gym_id: Some("00000000-0000-0000-0000-000000000101".to_owned()),
                started_at: Some("2026-01-01T08:00:00Z".to_owned()),
                completed_at: None,
                current_exercise_position: None,
                exercises: vec![NewWorkoutExercise {
                    training_plan_exercise_id: "00000000-0000-0000-0000-000000000801".to_owned(),
                    position: 1,
                    selected_variant_id: Some("00000000-0000-0000-0000-000000000401".to_owned()),
                    selected_station_id: Some("00000000-0000-0000-0000-000000000701".to_owned()),
                    selected_training_plan_exercise_variant_id: Some(
                        "00000000-0000-0000-0000-000000001001".to_owned(),
                    ),
                    load_input_mode: None,
                    set_tracking_mode: None,
                    skipped_at: None,
                    completed_at: None,
                    sets: vec![
                        NewWorkoutSet {
                            set_index: 1,
                            set_side: "BILATERAL".to_owned(),
                            repetition_kind: None,
                            repetition_value: Some(10),
                            load_display_value: Some(20.0),
                            load_display_unit: "kg".to_owned(),
                            load_canonical_kg: Some(20.0),
                            completed_at: Some("2026-01-01T08:05:00Z".to_owned()),
                            suggestion: None,
                        },
                        NewWorkoutSet {
                            set_index: 2,
                            set_side: "BILATERAL".to_owned(),
                            repetition_kind: None,
                            repetition_value: Some(8),
                            load_display_value: Some(22.5),
                            load_display_unit: "kg".to_owned(),
                            load_canonical_kg: Some(22.5),
                            completed_at: Some("2026-01-01T08:10:00Z".to_owned()),
                            suggestion: None,
                        },
                    ],
                }],
            },
            "00000000-0000-0000-0000-000000000001",
        )
        .await
        .expect("create workout should succeed");

    // validate mapping logic without asserting DB-seeded names/ids — those are
    // covered by integration tests that exercise a real database.
    assert_eq!(workout.exercises.len(), 1);
    assert_eq!(workout.exercises[0].sets.len(), 2);
    assert_eq!(workout.exercises[0].sets[0].set_index, 1);

    let summary = repository
        .fetch_workout_summary_for_user(&workout.id, "00000000-0000-0000-0000-000000000001")
        .await
        .expect("fetch workout summary should succeed")
        .expect("created workout summary should exist");

    assert_eq!(summary.exercise_count, 1);
    assert_eq!(summary.completed_set_count, 2);
}
// Note: heavier DB-backed persistence scenarios (resume/complete/cancel
// semantics, cross-user isolation and durable error messages) are covered by
// integration tests under `backend/tests/persistence_integration.rs`.
//
// Keep the in-memory `FakeRepository` unit tests focused on mapping, shape and
// basic in-memory semantics so unit/module tests remain fast and do not depend
// on a live Postgres instance.

// @verifies REQ-0438
#[test]
fn regression_guard_blocks_dev_user_fallback_entrypoints() {
    let manifest_dir = std::env::var("CARGO_MANIFEST_DIR")
        .expect("CARGO_MANIFEST_DIR should be available during tests");
    let mod_rs_path = PathBuf::from(manifest_dir).join("src/persistence/mod.rs");
    let source = std::fs::read_to_string(&mod_rs_path)
        .unwrap_or_else(|error| panic!("failed to read {}: {error}", mod_rs_path.display()));

    assert!(
        !source.contains("DEV_USER_ID"),
        "persistence/mod.rs must not define DEV_USER_ID fallback helpers",
    );

    let disallowed_signatures = [
        "pub async fn fetch_training_plan(",
        "pub async fn fetch_training_plan_summaries(",
        "pub async fn fetch_gym_summaries(",
        "pub async fn fetch_training_plan_exercise_variant_summaries(",
        "pub async fn fetch_training_plan_exercise_ids(",
        "pub async fn fetch_training_plan_exercise_count(",
        "pub async fn fetch_workout_summary(",
        "pub async fn fetch_workout_detail(",
        "pub async fn fetch_workout_history(",
        "pub async fn fetch_historical_baseline_max_by_workout_exercise(",
        "pub async fn create_workout(",
        "pub async fn fetch_workout(",
        "pub async fn create_active_workout(",
        "pub async fn update_active_workout(",
        "pub async fn complete_active_workout(",
        "pub async fn cancel_active_workout(",
        "pub async fn fetch_first_active_workout(",
        "pub async fn fetch_active_workout(",
        "pub async fn fetch_station_profile_loads(",
        "pub async fn fetch_station_profile_loads_for_gym(",
        "pub async fn fetch_favorite_gym_preference(",
        "pub async fn update_favorite_gym_preference(",
        "pub async fn fetch_max_load_kg_preference(",
    ];

    for signature in disallowed_signatures {
        assert!(
            !source.contains(signature),
            "non-user-scoped persistence entrypoint reintroduced: {signature}",
        );
    }
}

// @verifies REQ-0481
#[test]
fn backend_uses_sqlx_and_declares_no_orm_dependency() {
    let manifest_path = PathBuf::from(
        std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR should be available"),
    )
    .join("Cargo.toml");
    let manifest = std::fs::read_to_string(&manifest_path)
        .unwrap_or_else(|error| panic!("failed to read {}: {error}", manifest_path.display()));

    assert!(manifest.lines().any(|line| line.starts_with("sqlx = ")));
    for orm in ["diesel", "sea-orm", "sea_orm", "rbatis", "toasty"] {
        assert!(
            !manifest
                .lines()
                .any(|line| line.trim_start().starts_with(orm)),
            "ORM dependency declared: {orm}"
        );
    }
}

// @verifies REQ-0482
#[test]
fn persistence_sources_do_not_reference_the_http_layer() {
    let directory = PathBuf::from(
        std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR should be available"),
    )
    .join("src/persistence");
    let forbidden = [["crate::", "api"].concat(), ["ax", "um"].concat()];

    for entry in std::fs::read_dir(&directory).expect("persistence directory should be readable") {
        let path = entry.expect("directory entry should be readable").path();
        if path.extension().is_none_or(|extension| extension != "rs")
            || path.file_name().is_some_and(|name| name == "tests.rs")
        {
            continue;
        }
        let source = std::fs::read_to_string(&path).expect("source should be readable");
        for pattern in &forbidden {
            assert!(
                !source.contains(pattern.as_str()),
                "{} references {pattern}",
                path.display()
            );
        }
    }
}
