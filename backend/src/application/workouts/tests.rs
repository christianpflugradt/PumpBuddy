use super::{
    ActiveWorkoutAdvanceCommand, ActiveWorkoutCompletionCommand,
    ActiveWorkoutOptionSelectionCommand, ActiveWorkoutSetDraft, ActiveWorkoutSkipCommand,
    ActiveWorkoutStartCommand, ConfiguredGymVariantContext, ConfiguredGymVariantMetadata,
    WorkoutValidationError, active_workout_exercise_transition_snapshot, assemble_workout_detail,
    assemble_workout_summary, cancel_active_workout, canonical_confirmed_load,
    complete_active_workout, completed_sets_after_confirm, completed_sets_after_latest_delete,
    confirm_active_workout_set, create_active_workout, create_workout,
    delete_latest_active_workout_set, derived_configured_gym_id, fetch_active_workout,
    fetch_active_workout_by_id, fetch_configured_gym_variant_context,
    fetch_workout_exercises_performance, fetch_workout_history, fetch_workout_progress,
    historical_candidate_to_set, new_workout_exercise_from_active,
    select_active_workout_exercise_option, skip_active_workout_exercise, update_active_workout,
    validate_active_workout, validate_active_workout_set_semantics,
    validate_active_workout_set_sides, validate_active_workout_start, validate_backward_reopen,
    validate_command_cursor, validate_completion_ready, validate_configured_gym_profile_loads,
    validate_confirmable_exercise, validate_current_exercise_position, validate_exercise_position,
    validate_exercises_match_training_plan, validate_fallback_selection_lock,
    validate_forward_navigation, validate_option_selectable_exercise, validate_postpone,
    validate_set_draft, validate_skip_cursor,
};
use crate::{
    domain::{
        ActiveWorkout, ActiveWorkoutExercise, ActiveWorkoutNextSetHint, ActiveWorkoutSet,
        CompletedActiveWorkoutSet, NewWorkout, NewWorkoutExercise, NewWorkoutSet,
        WorkoutDetailHero,
    },
    persistence::{
        HistoricalSuggestionCandidate, PersistenceError, StationLoadRepository,
        TrainingPlanRepository, WorkoutDetailReadModel, WorkoutSummaryReadModel, new_repository,
    },
    test_support::{
        connect_with_retry, reset_test_database, resolve_test_database_url, test_db_lock,
    },
    workout_suggestion_logic,
};
use sqlx::PgPool;
use std::collections::HashMap;

const DEV_USER_ID: &str = "00000000-0000-0000-0000-000000000001";
const USER_B_ID: &str = "00000000-0000-0000-0000-000000000012";
const USER_B_EXERCISE_ID: &str = "10000000-0000-0000-0000-000000009901";
const USER_B_VARIANT_ID: &str = "20000000-0000-0000-0000-000000009901";
const USER_B_TRAINING_PLAN_ID: &str = "30000000-0000-0000-0000-000000009901";
const USER_B_TRAINING_PLAN_VERSION_ID: &str = "31000000-0000-0000-0000-000000009901";
const USER_B_TRAINING_PLAN_EXERCISE_ID: &str = "32000000-0000-0000-0000-000000009901";
const USER_B_TRAINING_PLAN_EXERCISE_VARIANT_ID: &str = "33000000-0000-0000-0000-000000009901";

async fn require_pool() -> PgPool {
    let database_url = resolve_test_database_url().await;
    let pool = connect_with_retry(&database_url).await;

    reset_test_database(&pool).await;
    pool
}

async fn configured_variant_context(
    repository: &(impl TrainingPlanRepository + ?Sized),
    workout: &NewWorkout,
) -> ConfiguredGymVariantContext {
    fetch_configured_gym_variant_context(repository, workout, DEV_USER_ID)
        .await
        .expect("variant context should load")
        .expect("workout should be configured-gym mode")
}

fn progress_summary_read_model() -> WorkoutSummaryReadModel {
    WorkoutSummaryReadModel {
        id: "workout-1".to_owned(),
        training_plan_id: "plan-1".to_owned(),
        training_plan_name: "Strength Plan".to_owned(),
        gym_id: Some("gym-1".to_owned()),
        gym_name: Some("Main Gym".to_owned()),
        started_at: Some("2026-01-01T10:00:00Z".to_owned()),
        completed_at: Some("2026-01-01T10:30:00Z".to_owned()),
        exercise_count: 4,
        completed_set_count: 12,
        average_duration_minutes: Some(30),
        exercise_scores_by_id: HashMap::from([
            ("a".to_owned(), Some(200)),
            ("b".to_owned(), Some(50)),
            ("c".to_owned(), Some(100)),
            ("d".to_owned(), Some(75)),
        ]),
        baseline_by_exercise_id: HashMap::from([
            ("a".to_owned(), 100),
            ("b".to_owned(), 100),
            ("c".to_owned(), 100),
        ]),
    }
}

// @verifies REQ-0258
#[test]
fn workout_summary_assembly_computes_progress_from_raw_scores() {
    let summary = assemble_workout_summary(progress_summary_read_model());

    let expected = (1.20 + 0.70 + 1.00) / 3.0;
    assert!((summary.workout_progress.expect("progress") - expected).abs() < 1e-9);
    assert_eq!(summary.id, "workout-1");
    assert_eq!(summary.completed_set_count, 12);
}

// @verifies REQ-0259
#[test]
fn workout_detail_assembly_uses_summary_inputs_for_completion_progress() {
    let detail = assemble_workout_detail(WorkoutDetailReadModel {
        id: "workout-1".to_owned(),
        hero: WorkoutDetailHero {
            training_plan_name: "Strength Plan".to_owned(),
            started_at: Some("2026-01-01T10:00:00Z".to_owned()),
            completed_at: Some("2026-01-01T10:30:00Z".to_owned()),
            duration_minutes: Some(30),
            gym_name: Some("Main Gym".to_owned()),
        },
        summary: progress_summary_read_model(),
        exercises: Vec::new(),
    });

    let expected = (1.20 + 0.70 + 1.00) / 3.0;
    assert!(
        (detail
            .completion_stats
            .workout_progress
            .expect("detail progress")
            - expected)
            .abs()
            < 1e-9
    );
    assert_eq!(detail.hero.training_plan_name, "Strength Plan");
}

// @verifies REQ-0278
#[test]
fn historical_candidate_assembly_uses_default_load_when_history_load_is_null() {
    let set = historical_candidate_to_set(HistoricalSuggestionCandidate {
        set_index: 1,
        set_side: "BILATERAL".to_owned(),
        load_value: None,
        repetition_value: Some(9),
    });

    assert_eq!(
        set.load_value,
        workout_suggestion_logic::FREE_MODE_DEFAULT_LOAD_KG
    );
    assert_eq!(set.repetition_value, Some(9));
}

async fn insert_user_b_training_plan_option_fixture(pool: &PgPool) {
    sqlx::query(
        "INSERT INTO exercises (id, user_id, name)
         VALUES ($1::uuid, $2::uuid, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_EXERCISE_ID)
    .bind(USER_B_ID)
    .bind("User B Application Exercise")
    .execute(pool)
    .await
    .expect("foreign exercise insert should succeed");

    sqlx::query(
        "INSERT INTO exercise_variants (
             id,
             exercise_id,
             name,
             requires_station,
             load_input_mode,
             set_tracking_mode,
             repetition_kind,
             user_id
         )
         VALUES ($1::uuid, $2::uuid, $3, FALSE, 'TOTAL', 'BILATERAL', 'REPS', $4::uuid)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_VARIANT_ID)
    .bind(USER_B_EXERCISE_ID)
    .bind("User B Application Variant")
    .bind(USER_B_ID)
    .execute(pool)
    .await
    .expect("foreign variant insert should succeed");

    sqlx::query(
        "INSERT INTO training_plans (id, user_id, name)
         VALUES ($1::uuid, $2::uuid, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_TRAINING_PLAN_ID)
    .bind(USER_B_ID)
    .bind("Foreign User Plan")
    .execute(pool)
    .await
    .expect("foreign training plan insert should succeed");

    sqlx::query(
        "INSERT INTO training_plan_versions (id, training_plan_id, version_number, user_id)
         VALUES ($1::uuid, $2::uuid, $3, $4::uuid)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_TRAINING_PLAN_VERSION_ID)
    .bind(USER_B_TRAINING_PLAN_ID)
    .bind(1_i32)
    .bind(USER_B_ID)
    .execute(pool)
    .await
    .expect("foreign training plan version insert should succeed");

    sqlx::query(
        "INSERT INTO training_plan_exercises (
            id,
            training_plan_version_id,
            exercise_id,
            user_id,
            position
         )
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_TRAINING_PLAN_EXERCISE_ID)
    .bind(USER_B_TRAINING_PLAN_VERSION_ID)
    .bind(USER_B_EXERCISE_ID)
    .bind(USER_B_ID)
    .bind(1_i32)
    .execute(pool)
    .await
    .expect("foreign training plan exercise insert should succeed");

    sqlx::query(
        "INSERT INTO training_plan_exercise_variants (
            id,
            training_plan_exercise_id,
            exercise_variant_id,
            selection_order,
            user_id
         )
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(USER_B_TRAINING_PLAN_EXERCISE_VARIANT_ID)
    .bind(USER_B_TRAINING_PLAN_EXERCISE_ID)
    .bind(USER_B_VARIANT_ID)
    .bind(1_i32)
    .bind(USER_B_ID)
    .execute(pool)
    .await
    .expect("foreign training plan option insert should succeed");
}

fn sample_workout() -> NewWorkout {
    NewWorkout {
        training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
        gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
        started_at: Some("2026-02-10T09:00:00Z".to_owned()),
        completed_at: None,
        current_exercise_position: None,
        exercises: vec![NewWorkoutExercise {
            training_plan_exercise_id: "32000000-0000-0000-0000-000000000001".to_owned(),
            position: 1,
            selected_variant_id: None,
            selected_station_id: None,
            selected_training_plan_exercise_variant_id: None,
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
                completed_at: None,
            }],
        }],
    }
}

fn workout_with_multi_option_exercise() -> NewWorkout {
    let exercise_position = 5;
    NewWorkout {
        training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
        gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
        started_at: Some("2026-02-10T09:00:00Z".to_owned()),
        completed_at: None,
        current_exercise_position: Some(exercise_position),
        exercises: vec![NewWorkoutExercise {
            training_plan_exercise_id: "32000000-0000-0000-0000-000000000006".to_owned(),
            position: exercise_position,
            selected_variant_id: Some("20000000-0000-0000-0000-000000000005".to_owned()),
            selected_station_id: Some("50000000-0000-0000-0000-000000000009".to_owned()),
            selected_training_plan_exercise_variant_id: Some(
                "33000000-0000-0000-0000-000000000006".to_owned(),
            ),
            load_input_mode: None,
            set_tracking_mode: None,
            skipped_at: None,
            completed_at: None,
            sets: vec![],
        }],
    }
}

fn active_workout_exercise_with_sets(
    set_tracking_mode: &str,
    completed_sets: Vec<CompletedActiveWorkoutSet>,
    next_set_index: i32,
    next_set_side: &str,
) -> ActiveWorkoutExercise {
    ActiveWorkoutExercise {
        training_plan_exercise_id: "32000000-0000-0000-0000-000000000001".to_owned(),
        position: 1,
        exercise_name: "Split Squat".to_owned(),
        selected_training_plan_exercise_variant_id: None,
        selected_variant_id: None,
        selected_variant_name: None,
        repetition_kind: Some("REPS".to_owned()),
        load_input_mode: Some("TOTAL".to_owned()),
        set_tracking_mode: Some(set_tracking_mode.to_owned()),
        selected_station_id: None,
        selected_station_name: None,
        effective_guidance: crate::domain::TrainingPlanGuidanceValues::default(),
        skipped_at: None,
        completed_at: None,
        completed_sets,
        suggested_set: ActiveWorkoutSet {
            set_index: next_set_index,
            set_side: next_set_side.to_owned(),
            load_value: 0.0,
            repetition_value: Some(0),
        },
        next_set: ActiveWorkoutNextSetHint {
            set_index: next_set_index,
            set_side: next_set_side.to_owned(),
        },
    }
}

fn completed_set(set_index: i32, set_side: &str) -> CompletedActiveWorkoutSet {
    CompletedActiveWorkoutSet {
        set_index,
        set_side: set_side.to_owned(),
        load_value: Some(20.0),
        repetition_value: Some(10),
    }
}

// @verifies REQ-0221, REQ-0222
#[test]
fn confirm_active_workout_set_uses_backend_next_set_hint() {
    let exercise = active_workout_exercise_with_sets(
        "UNILATERAL",
        vec![
            completed_set(1, "LEFT"),
            completed_set(1, "RIGHT"),
            completed_set(2, "LEFT"),
        ],
        2,
        "RIGHT",
    );

    let completed_sets = completed_sets_after_confirm(
        &exercise,
        Some(22.5),
        ActiveWorkoutSetDraft {
            load_value: Some(21.0),
            repetition_value: Some(9),
        },
    );

    assert_eq!(
        completed_sets
            .iter()
            .map(|set| (set.set_index, set.set_side.as_str()))
            .collect::<Vec<_>>(),
        vec![(1, "LEFT"), (1, "RIGHT"), (2, "LEFT"), (2, "RIGHT")]
    );
    assert_eq!(completed_sets[3].load_value, Some(22.5));
    assert_eq!(completed_sets[3].repetition_value, Some(9));
}

// @verifies REQ-0227
#[test]
fn delete_latest_active_workout_set_removes_latest_unilateral_index() {
    let exercise = active_workout_exercise_with_sets(
        "UNILATERAL",
        vec![
            completed_set(1, "LEFT"),
            completed_set(1, "RIGHT"),
            completed_set(2, "LEFT"),
            completed_set(2, "RIGHT"),
        ],
        3,
        "LEFT",
    );

    let completed_sets = completed_sets_after_latest_delete(&exercise);

    assert_eq!(
        completed_sets
            .iter()
            .map(|set| (set.set_index, set.set_side.as_str()))
            .collect::<Vec<_>>(),
        vec![(1, "LEFT"), (1, "RIGHT")]
    );
}

// @verifies REQ-0205
#[tokio::test]
async fn validate_exercises_match_training_plan_checks_membership_against_repository() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let valid_workout = sample_workout();

    validate_exercises_match_training_plan(&repository, &valid_workout, DEV_USER_ID)
        .await
        .expect("matching exercises should validate");

    let mut invalid_workout = valid_workout;
    invalid_workout.exercises[0].training_plan_exercise_id =
        "32000000-0000-0000-0000-00000000000d".to_owned();

    match validate_exercises_match_training_plan(&repository, &invalid_workout, DEV_USER_ID)
        .await
        .expect_err("exercise from another plan should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "Each exercise must belong to the selected training plan"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0205
#[tokio::test]
async fn validate_exercises_match_training_plan_ignores_foreign_user_training_plan_rows() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    insert_user_b_training_plan_option_fixture(&pool).await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.training_plan_id = USER_B_TRAINING_PLAN_ID.to_owned();
    workout.exercises[0].training_plan_exercise_id = USER_B_TRAINING_PLAN_EXERCISE_ID.to_owned();

    match validate_exercises_match_training_plan(&repository, &workout, DEV_USER_ID)
        .await
        .expect_err("foreign user plan rows must not be visible during validation")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "Each exercise must belong to the selected training plan"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0203
#[tokio::test]
async fn validate_active_workout_rejects_training_plans_without_exercises() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool.clone());
    sqlx::query(
        "INSERT INTO training_plans (id, name)
         VALUES ($1::uuid, $2)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind("00000000-0000-0000-0000-000000009999")
    .bind("Empty Plan")
    .execute(&pool)
    .await
    .expect("empty training plan should insert");

    let mut workout = sample_workout();
    workout.training_plan_id = "00000000-0000-0000-0000-000000009999".to_owned();
    workout.exercises.clear();

    match validate_active_workout(&repository, &workout, 1, DEV_USER_ID)
        .await
        .expect_err("plans without exercises should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(message, "Selected training plan has no exercises");
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0204
#[tokio::test]
async fn validate_active_workout_rejects_total_count_mismatch() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let workout = sample_workout();

    match validate_active_workout(&repository, &workout, 4, DEV_USER_ID)
        .await
        .expect_err("mismatched counts should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "total_exercise_count must match the selected training plan"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0247
#[test]
fn active_workout_set_side_validation_accepts_unilateral_left_pending_right() {
    let mut workout = sample_workout();
    workout.exercises[0].set_tracking_mode = Some("UNILATERAL".to_owned());
    workout.exercises[0].sets[0].set_side = "LEFT".to_owned();

    validate_active_workout_set_sides(&workout)
        .expect("left-only unilateral snapshot should validate");
}

// @verifies REQ-0246, REQ-0247
#[test]
fn active_workout_set_side_validation_accepts_unilateral_left_right_pairs() {
    let mut workout = sample_workout();
    workout.exercises[0].set_tracking_mode = Some("UNILATERAL".to_owned());
    workout.exercises[0].sets[0].set_side = "LEFT".to_owned();
    let mut right_set = workout.exercises[0].sets[0].clone();
    right_set.set_side = "RIGHT".to_owned();
    workout.exercises[0].sets.push(right_set);

    validate_active_workout_set_sides(&workout)
        .expect("complete unilateral LEFT/RIGHT pair should validate");
}

// @verifies REQ-0246
#[test]
fn active_workout_set_side_validation_rejects_bilateral_row_for_unilateral_exercise() {
    let mut workout = sample_workout();
    workout.exercises[0].set_tracking_mode = Some("UNILATERAL".to_owned());

    match validate_active_workout_set_sides(&workout)
        .expect_err("unilateral exercise with bilateral set should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "UNILATERAL exercises must use set_side LEFT or RIGHT"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0245
#[test]
fn active_workout_set_side_validation_rejects_left_row_for_bilateral_exercise() {
    let mut workout = sample_workout();
    workout.exercises[0].set_tracking_mode = Some("BILATERAL".to_owned());
    workout.exercises[0].sets[0].set_side = "LEFT".to_owned();

    match validate_active_workout_set_sides(&workout)
        .expect_err("bilateral exercise with left set should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(message, "BILATERAL exercises must use set_side BILATERAL");
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0247
#[test]
fn active_workout_set_side_validation_rejects_unilateral_right_without_left() {
    let mut workout = sample_workout();
    workout.exercises[0].set_tracking_mode = Some("UNILATERAL".to_owned());
    workout.exercises[0].sets[0].set_side = "RIGHT".to_owned();

    match validate_active_workout_set_sides(&workout)
        .expect_err("right-only unilateral snapshot should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "UNILATERAL exercises must record LEFT before RIGHT for each set_index without gaps"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0247
#[test]
fn active_workout_set_side_validation_rejects_unilateral_gap_before_later_index() {
    let mut workout = sample_workout();
    workout.exercises[0].set_tracking_mode = Some("UNILATERAL".to_owned());
    workout.exercises[0].sets[0].set_side = "LEFT".to_owned();
    let mut later_set = workout.exercises[0].sets[0].clone();
    later_set.set_index = 2;
    workout.exercises[0].sets.push(later_set);

    match validate_active_workout_set_sides(&workout)
        .expect_err("later index before completing prior pair should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "UNILATERAL exercises must record LEFT before RIGHT for each set_index without gaps"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0247
#[test]
fn active_workout_set_side_validation_rejects_unilateral_right_before_left() {
    let mut workout = sample_workout();
    workout.exercises[0].set_tracking_mode = Some("UNILATERAL".to_owned());
    workout.exercises[0].sets[0].set_side = "RIGHT".to_owned();
    let mut left_set = workout.exercises[0].sets[0].clone();
    left_set.set_side = "LEFT".to_owned();
    workout.exercises[0].sets.push(left_set);

    match validate_active_workout_set_sides(&workout)
        .expect_err("right-before-left unilateral snapshot should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "UNILATERAL exercises must record LEFT before RIGHT for each set_index without gaps"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0248
#[test]
fn active_workout_set_side_validation_rejects_duplicate_set_index_and_side() {
    let mut workout = sample_workout();
    let duplicate_set = workout.exercises[0].sets[0].clone();
    workout.exercises[0].sets.push(duplicate_set);

    match validate_active_workout_set_sides(&workout)
        .expect_err("duplicate set_index and set_side should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "completed_sets must not contain duplicate set_index and set_side rows"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0211
#[tokio::test]
async fn active_workout_selection_consistency_rejects_variant_mismatch_for_option() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000002".to_owned());
    workout.exercises[0].selected_station_id =
        Some("50000000-0000-0000-0000-000000000001".to_owned());

    match validate_active_workout(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect_err("mismatched option context should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "selected_variant_id must match selected_training_plan_exercise_variant_id"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0211
#[tokio::test]
async fn active_workout_selection_consistency_rejects_option_for_other_exercise() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000003".to_owned());
    workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000003".to_owned());
    workout.exercises[0].selected_station_id =
        Some("50000000-0000-0000-0000-000000000003".to_owned());

    match validate_active_workout(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect_err("option from another exercise should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "selected_training_plan_exercise_variant_id must belong to the matching training plan exercise"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0211
#[tokio::test]
async fn active_workout_selection_consistency_rejects_station_mismatch_for_option() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_station_id =
        Some("50000000-0000-0000-0000-000000000003".to_owned());

    match validate_active_workout(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect_err("station mismatch should fail")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "selected_station_id must match selected_training_plan_exercise_variant_id"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0209, REQ-0210
#[tokio::test]
async fn active_workout_selection_consistency_rejects_when_no_options_exist_for_gym() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    sqlx::query(
        "INSERT INTO gyms (id, name)
         VALUES ($1::uuid, $2)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind("00000000-0000-0000-0000-000000009001")
    .bind("No Options Gym")
    .execute(&pool)
    .await
    .expect("gym insert should succeed");

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.gym_id = Some("00000000-0000-0000-0000-000000009001".to_owned());

    match validate_active_workout_start(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect_err("gym without options should fail")
    {
        WorkoutValidationError::ConfiguredGymStartBlocked {
            message,
            selected_gym_id,
            missing_exercises,
        } => {
            assert_eq!(
                message,
                "Configured-gym workout start requires realizable options for every plan exercise"
            );
            assert_eq!(selected_gym_id, "00000000-0000-0000-0000-000000009001");
            assert_eq!(missing_exercises.len(), 4);
            assert!(
                missing_exercises
                    .iter()
                    .all(|exercise| exercise.reason == "no_realizable_option_in_selected_gym")
            );
            assert!(missing_exercises.windows(2).all(|window| {
                let left = &window[0];
                let right = &window[1];
                (left.exercise_position, &left.training_plan_exercise_id)
                    <= (right.exercise_position, &right.training_plan_exercise_id)
            }));
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0209, REQ-0210
#[tokio::test]
async fn active_workout_start_rejects_when_any_plan_exercise_is_unrealizable_in_selected_gym() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    sqlx::query(
        "DELETE FROM workout_exercises
         WHERE selected_training_plan_exercise_variant_id IN (
             SELECT id
             FROM training_plan_exercise_variants
             WHERE training_plan_exercise_id = $1::uuid
         )",
    )
    .bind("32000000-0000-0000-0000-000000000005")
    .execute(&pool)
    .await
    .expect("dependent workout exercise delete should succeed");

    sqlx::query(
        "DELETE FROM training_plan_exercise_variants
         WHERE training_plan_exercise_id = $1::uuid",
    )
    .bind("32000000-0000-0000-0000-000000000005")
    .execute(&pool)
    .await
    .expect("option delete should succeed");

    let repository = new_repository(pool);
    let workout = sample_workout();

    match validate_active_workout_start(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect_err("single unrealizable exercise should block configured-gym start")
    {
        WorkoutValidationError::ConfiguredGymStartBlocked {
            message,
            selected_gym_id,
            missing_exercises,
        } => {
            assert_eq!(
                message,
                "Configured-gym workout start requires realizable options for every plan exercise"
            );
            assert_eq!(selected_gym_id, "50000000-0000-0000-0000-000000000001");
            assert!(missing_exercises.iter().any(|exercise| {
                exercise.training_plan_exercise_id == "32000000-0000-0000-0000-000000000005"
                    && exercise.reason == "no_realizable_option_in_selected_gym"
            }));
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0209
#[tokio::test]
async fn active_workout_start_ignores_foreign_user_options_for_realizability() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    sqlx::query(
        "DELETE FROM workout_exercises
         WHERE selected_training_plan_exercise_variant_id IN (
             SELECT id
             FROM training_plan_exercise_variants
             WHERE training_plan_exercise_id = $1::uuid
               AND user_id = $2::uuid
         )",
    )
    .bind("32000000-0000-0000-0000-000000000005")
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("dependent workout exercise delete should succeed");

    sqlx::query(
        "DELETE FROM training_plan_exercise_variants
         WHERE training_plan_exercise_id = $1::uuid
           AND user_id = $2::uuid",
    )
    .bind("32000000-0000-0000-0000-000000000005")
    .bind(DEV_USER_ID)
    .execute(&pool)
    .await
    .expect("dev option delete should succeed");

    insert_user_b_training_plan_option_fixture(&pool).await;

    let repository = new_repository(pool);
    let workout = sample_workout();

    match validate_active_workout_start(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect_err("foreign user options must not satisfy realizability")
    {
        WorkoutValidationError::ConfiguredGymStartBlocked {
            message,
            selected_gym_id,
            missing_exercises,
        } => {
            assert_eq!(
                message,
                "Configured-gym workout start requires realizable options for every plan exercise"
            );
            assert_eq!(selected_gym_id, "50000000-0000-0000-0000-000000000001");
            assert!(missing_exercises.iter().any(|exercise| {
                exercise.training_plan_exercise_id == "32000000-0000-0000-0000-000000000005"
                    && exercise.reason == "no_realizable_option_in_selected_gym"
            }));
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

#[tokio::test]
async fn validate_active_workout_start_accepts_seeded_gym_with_stationless_options() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let workout = sample_workout();

    validate_active_workout_start(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect("seeded gym should support configured start preparation");
}

// @verifies REQ-0212
#[tokio::test]
async fn validate_active_workout_start_accepts_stationless_option_without_selected_station_id() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.exercises[0].training_plan_exercise_id =
        "32000000-0000-0000-0000-000000000004".to_owned();
    workout.exercises[0].position = 4;
    workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000004".to_owned());
    workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000016".to_owned());
    workout.exercises[0].selected_station_id = None;

    validate_active_workout_start(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect("stationless variants should not require selected_station_id");
}

// @verifies REQ-0212
#[tokio::test]
async fn validate_active_workout_start_rejects_station_required_option_without_selected_station_id()
{
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_station_id = None;

    match validate_active_workout_start(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect_err("station-required variants should require selected_station_id")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "selected_station_id is required for station-required selected_training_plan_exercise_variant_id"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0211
#[tokio::test]
async fn active_workout_selection_consistency_accepts_matching_option_variant_station() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_station_id =
        Some("50000000-0000-0000-0000-000000000001".to_owned());

    validate_active_workout(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect("matching option context should validate");
}

// @verifies REQ-0226
#[tokio::test]
async fn active_workout_selection_consistency_rejects_off_profile_set_loads_in_configured_gym() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_station_id =
        Some("50000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].sets[0].load_display_value = Some(21.0);
    workout.exercises[0].sets[0].load_canonical_kg = Some(21.0);

    match validate_active_workout(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect_err("off-profile load should fail in configured-gym mode")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "set.load_value must match selected station load profile values in configured-gym mode"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0252
#[tokio::test]
async fn configured_gym_profile_load_validation_accepts_canonical_total_for_per_side_variant() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000002".to_owned());
    workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000002".to_owned());
    workout.exercises[0].selected_station_id =
        Some("50000000-0000-0000-0000-000000000002".to_owned());
    workout.exercises[0].sets[0].load_display_value = Some(20.0);
    workout.exercises[0].sets[0].load_canonical_kg = Some(20.0);
    let variant_context = configured_variant_context(&repository, &workout).await;

    validate_configured_gym_profile_loads(
        &repository,
        &workout,
        Some(&variant_context),
        DEV_USER_ID,
    )
    .await
    .expect("per-side variants should validate canonical total values against per-side profiles");
}

// @verifies REQ-0252
#[tokio::test]
async fn configured_gym_profile_load_validation_rejects_off_profile_canonical_total_for_per_side_variant()
 {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000002".to_owned());
    workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000002".to_owned());
    workout.exercises[0].selected_station_id =
        Some("50000000-0000-0000-0000-000000000002".to_owned());
    workout.exercises[0].sets[0].load_display_value = Some(21.0);
    workout.exercises[0].sets[0].load_canonical_kg = Some(21.0);
    let variant_context = configured_variant_context(&repository, &workout).await;

    match validate_configured_gym_profile_loads(
        &repository,
        &workout,
        Some(&variant_context),
        DEV_USER_ID,
    )
    .await
    .expect_err("off-profile per-side canonical total should fail in configured-gym mode")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "set.load_value must match selected station load profile values in configured-gym mode"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0253
#[tokio::test]
async fn active_workout_selection_consistency_rejects_null_set_loads_for_station_based_configured_gym()
 {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_station_id =
        Some("50000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].sets[0].load_display_value = None;
    workout.exercises[0].sets[0].load_canonical_kg = None;

    match validate_active_workout(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect_err("null station-based set load should fail in configured-gym mode")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "set.load_value must be provided when selected_station_id is set in configured-gym mode"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0254
#[tokio::test]
async fn active_workout_selection_consistency_allows_null_set_loads_for_stationless_configured_gym()
{
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000001".to_owned());
    workout.exercises[0].selected_station_id = None;
    workout.exercises[0].sets[0].load_display_value = None;
    workout.exercises[0].sets[0].load_canonical_kg = None;

    validate_active_workout(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect("stationless configured-gym should allow null set loads");
}

// @verifies REQ-0255
#[tokio::test]
async fn active_workout_selection_consistency_allows_non_profile_loads_in_free_mode() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut workout = sample_workout();
    workout.gym_id = None;
    workout.exercises[0].sets[0].load_display_value = Some(22.5);
    workout.exercises[0].sets[0].load_canonical_kg = Some(22.5);

    validate_active_workout(&repository, &workout, 6, DEV_USER_ID)
        .await
        .expect("free mode should not enforce station profile values");
}

// @verifies REQ-0256
#[tokio::test]
async fn configured_gym_profile_load_validation_surfaces_malformed_profile_definitions() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    sqlx::query(
        "INSERT INTO gyms (id, name)
         VALUES ($1::uuid, $2)",
    )
    .bind("00000000-0000-0000-0000-000000009101")
    .bind("Malformed Definition Gym")
    .execute(&pool)
    .await
    .expect("gym insert should succeed");

    sqlx::query(
        "INSERT INTO load_profiles (id, name, weight_unit, definition)
         VALUES ($1::uuid, $2, $3, $4::jsonb)",
    )
    .bind("00000000-0000-0000-0000-000000009201")
    .bind("Malformed Definition Profile")
    .bind("KG")
    .bind(r#"{"kind":"fixed_list","values":["bad"]}"#)
    .execute(&pool)
    .await
    .expect("load profile insert should succeed");

    sqlx::query(
        "INSERT INTO equipment_stations (id, gym_id, name, load_profile_id)
         VALUES ($1::uuid, $2::uuid, $3, $4::uuid)",
    )
    .bind("00000000-0000-0000-0000-000000009301")
    .bind("00000000-0000-0000-0000-000000009101")
    .bind("Malformed Definition Station")
    .bind("00000000-0000-0000-0000-000000009201")
    .execute(&pool)
    .await
    .expect("station insert should succeed");

    let repository = new_repository(pool);
    let workout = NewWorkout {
        training_plan_id: "00000000-0000-0000-0000-000000009401".to_owned(),
        gym_id: Some("00000000-0000-0000-0000-000000009101".to_owned()),
        started_at: None,
        completed_at: None,
        current_exercise_position: None,
        exercises: vec![NewWorkoutExercise {
            training_plan_exercise_id: "00000000-0000-0000-0000-000000009501".to_owned(),
            position: 1,
            selected_variant_id: None,
            selected_station_id: Some("00000000-0000-0000-0000-000000009301".to_owned()),
            selected_training_plan_exercise_variant_id: None,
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
                completed_at: None,
            }],
        }],
    };

    let variant_context = ConfiguredGymVariantContext {
        gym_id: "00000000-0000-0000-0000-000000009101".to_owned(),
        options_by_exercise_and_option: std::collections::HashMap::new(),
    };

    match validate_configured_gym_profile_loads(
        &repository,
        &workout,
        Some(&variant_context),
        DEV_USER_ID,
    )
    .await
    .expect_err("malformed profile definition should surface persistence error")
    {
        WorkoutValidationError::Persistence(PersistenceError::Conflict(message)) => {
            assert!(message.contains("fixed_list value at index 0 must be numeric"));
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

#[tokio::test]
async fn active_workout_selection_consistency_allows_fallback_change_before_first_completed_set() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let initial_workout = workout_with_multi_option_exercise();
    repository
        .create_active_workout_for_user(&initial_workout, DEV_USER_ID)
        .await
        .expect("active workout should be created");
    let created = fetch_active_workout(&repository, DEV_USER_ID)
        .await
        .expect("created active workout should hydrate");

    let mut updated_workout = initial_workout;
    updated_workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000007".to_owned());
    updated_workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000006".to_owned());
    updated_workout.exercises[0].selected_station_id =
        Some("50000000-0000-0000-0000-000000000005".to_owned());

    validate_fallback_selection_lock(&repository, &created.id, DEV_USER_ID, &updated_workout)
        .await
        .expect("fallback should remain mutable before first completed set");
}

// @verifies REQ-0215, REQ-0216
#[tokio::test]
async fn select_active_workout_exercise_option_accepts_current_exercise_station_option() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let initial_workout = workout_with_multi_option_exercise();
    repository
        .create_active_workout_for_user(&initial_workout, DEV_USER_ID)
        .await
        .expect("active workout should be created");
    let created = fetch_active_workout(&repository, DEV_USER_ID)
        .await
        .expect("created active workout should hydrate");

    let updated = select_active_workout_exercise_option(
        &repository,
        &created.id,
        5,
        ActiveWorkoutOptionSelectionCommand {
            training_plan_exercise_variant_id: "33000000-0000-0000-0000-000000000006".to_owned(),
            selected_station_id: Some("50000000-0000-0000-0000-00000000000b".to_owned()),
        },
        DEV_USER_ID,
    )
    .await
    .expect("current exercise station option should be selectable");

    let mut current_exercises = updated
        .exercises
        .iter()
        .filter(|exercise| exercise.position == 5);
    let updated_exercise = current_exercises
        .next()
        .expect("position 5 exercise should hydrate");
    assert!(
        current_exercises.next().is_none(),
        "station selection should update the existing exercise without duplicating it"
    );

    assert_eq!(
        updated_exercise
            .selected_training_plan_exercise_variant_id
            .as_deref(),
        Some("33000000-0000-0000-0000-000000000006")
    );
    assert_eq!(
        updated_exercise.selected_variant_id.as_deref(),
        Some("20000000-0000-0000-0000-000000000005")
    );
    assert_eq!(
        updated_exercise.selected_station_id.as_deref(),
        Some("50000000-0000-0000-0000-00000000000b")
    );
}

#[tokio::test]
async fn active_workout_selection_consistency_rejects_fallback_change_after_first_completed_set() {
    let _guard = test_db_lock().lock().await;
    let pool = require_pool().await;

    let repository = new_repository(pool);
    let mut initial_workout = workout_with_multi_option_exercise();
    initial_workout.exercises[0].sets.push(NewWorkoutSet {
        set_index: 1,
        set_side: "BILATERAL".to_owned(),
        repetition_kind: None,
        repetition_value: Some(10),
        load_display_value: Some(20.0),
        load_display_unit: "kg".to_owned(),
        load_canonical_kg: Some(20.0),
        completed_at: None,
    });

    repository
        .create_active_workout_for_user(&initial_workout, DEV_USER_ID)
        .await
        .expect("active workout should be created");
    let created = fetch_active_workout(&repository, DEV_USER_ID)
        .await
        .expect("created active workout should hydrate");

    let mut updated_workout = initial_workout;
    updated_workout.exercises[0].selected_training_plan_exercise_variant_id =
        Some("33000000-0000-0000-0000-000000000007".to_owned());
    updated_workout.exercises[0].selected_variant_id =
        Some("20000000-0000-0000-0000-000000000006".to_owned());
    updated_workout.exercises[0].selected_station_id =
        Some("50000000-0000-0000-0000-000000000005".to_owned());

    match validate_fallback_selection_lock(&repository, &created.id, DEV_USER_ID, &updated_workout)
        .await
        .expect_err("fallback change should be locked after first completed set")
    {
        WorkoutValidationError::Validation(message) => {
            assert_eq!(
                message,
                "Fallback selection cannot change after first completed set"
            );
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

fn assert_validation<T: std::fmt::Debug>(
    result: Result<T, WorkoutValidationError>,
    expected: &str,
) {
    match result.expect_err("validation should fail") {
        WorkoutValidationError::Validation(message) => assert_eq!(message, expected),
        other => panic!("unexpected error: {other:?}"),
    }
}

fn assert_conflict<T: std::fmt::Debug>(result: Result<T, WorkoutValidationError>) {
    match result.expect_err("postpone should be refused") {
        WorkoutValidationError::Persistence(PersistenceError::Conflict(_)) => {}
        other => panic!("unexpected error: {other:?}"),
    }
}

fn plan_exercise(
    position: i32,
    completed_sets: Vec<CompletedActiveWorkoutSet>,
    skipped_at: Option<&str>,
) -> ActiveWorkoutExercise {
    ActiveWorkoutExercise {
        position,
        skipped_at: skipped_at.map(str::to_owned),
        ..active_workout_exercise_with_sets("BILATERAL", completed_sets, 1, "BILATERAL")
    }
}

fn bilateral_set(set_index: i32) -> CompletedActiveWorkoutSet {
    completed_set(set_index, "BILATERAL")
}

fn active_workout_with(
    gym_id: Option<&str>,
    current_exercise_position: i32,
    exercises: Vec<ActiveWorkoutExercise>,
) -> ActiveWorkout {
    ActiveWorkout {
        id: "workout-1".to_owned(),
        training_plan_id: "plan-1".to_owned(),
        training_plan_name: "Plan".to_owned(),
        gym_id: gym_id.map(str::to_owned),
        gym_name: None,
        started_at: "2026-02-10T09:00:00Z".to_owned(),
        updated_at: "2026-02-10T09:00:00Z".to_owned(),
        current_exercise_position,
        total_exercise_count: i32::try_from(exercises.len()).expect("small count"),
        exercises,
    }
}

fn three_exercise_workout(
    current: i32,
    first: ActiveWorkoutExercise,
    second: ActiveWorkoutExercise,
) -> ActiveWorkout {
    active_workout_with(
        None,
        current,
        vec![first, second, plan_exercise(3, vec![], None)],
    )
}

struct StubStationLoads(Vec<f64>);

impl StationLoadRepository for StubStationLoads {
    fn fetch_station_profile_loads_for_user_and_gym(
        &self,
        _selected_station_id: &str,
        _gym_id: &str,
        _user_id: &str,
    ) -> impl Future<Output = Result<Vec<f64>, PersistenceError>> {
        std::future::ready(Ok(self.0.clone()))
    }
}

fn draft(load_value: Option<f64>, repetition_value: Option<i32>) -> ActiveWorkoutSetDraft {
    ActiveWorkoutSetDraft {
        load_value,
        repetition_value,
    }
}

// @verifies REQ-0206
#[test]
fn workout_mode_is_derived_from_a_non_blank_gym_id() {
    assert_eq!(derived_configured_gym_id(Some("gym-1")), Some("gym-1"));
    assert_eq!(derived_configured_gym_id(Some("  gym-1 ")), Some("gym-1"));
    assert_eq!(derived_configured_gym_id(Some("")), None);
    assert_eq!(derived_configured_gym_id(Some("   ")), None);
    assert_eq!(derived_configured_gym_id(None), None);
}

// @verifies REQ-0217
#[test]
fn positions_must_lie_within_the_workout() {
    assert_validation(
        validate_exercise_position(0),
        "exercise_position must be at least 1",
    );
    validate_exercise_position(1).expect("first position is valid");

    let workout = three_exercise_workout(
        1,
        plan_exercise(1, vec![], None),
        plan_exercise(2, vec![], None),
    );
    assert_validation(
        validate_command_cursor(&workout, 0),
        "current_exercise_position must be at least 1",
    );
    assert_validation(
        validate_command_cursor(&workout, 4),
        "current_exercise_position must not exceed total_exercise_count",
    );
    validate_command_cursor(&workout, 3).expect("last position is valid");
}

// @verifies REQ-0218
#[test]
fn set_draft_load_must_be_finite_and_non_negative() {
    let message = "set.load_value must be a non-negative finite number when provided";
    assert_validation(validate_set_draft(draft(Some(-0.5), Some(5))), message);
    assert_validation(validate_set_draft(draft(Some(f64::NAN), Some(5))), message);
    assert_validation(
        validate_set_draft(draft(Some(f64::INFINITY), Some(5))),
        message,
    );
    validate_set_draft(draft(Some(0.0), Some(5))).expect("zero load is valid");
    validate_set_draft(draft(None, Some(5))).expect("missing load is valid");
}

// @verifies REQ-0219
#[test]
fn set_draft_repetitions_must_be_positive() {
    assert_validation(
        validate_set_draft(draft(Some(10.0), Some(0))),
        "set.repetition_value must be greater than 0 when provided",
    );
    validate_set_draft(draft(Some(10.0), Some(1))).expect("one repetition is valid");
    validate_set_draft(draft(Some(10.0), None)).expect("missing repetitions are valid");
}

// @verifies REQ-0220
#[test]
fn only_the_current_exercise_can_be_addressed() {
    let workout = three_exercise_workout(
        2,
        plan_exercise(1, vec![], None),
        plan_exercise(2, vec![], None),
    );
    assert_validation(
        validate_current_exercise_position(&workout, 1, "confirm a set"),
        "Only the current exercise can confirm a set",
    );
    validate_current_exercise_position(&workout, 2, "confirm a set")
        .expect("current exercise is addressable");
}

// @verifies REQ-0222
#[test]
fn recorded_sets_are_ordered_by_index_and_side() {
    let exercise = active_workout_exercise_with_sets(
        "UNILATERAL",
        vec![
            completed_set(2, "LEFT"),
            completed_set(1, "RIGHT"),
            completed_set(1, "LEFT"),
        ],
        2,
        "RIGHT",
    );

    let sets = completed_sets_after_confirm(&exercise, Some(20.0), draft(Some(20.0), Some(8)));

    assert_eq!(
        sets.iter()
            .map(|set| (set.set_index, set.set_side.as_str()))
            .collect::<Vec<_>>(),
        vec![(1, "LEFT"), (1, "RIGHT"), (2, "LEFT"), (2, "RIGHT")]
    );
}

// @verifies REQ-0223
#[test]
fn configured_gym_sets_need_a_selected_option() {
    let mut exercise = plan_exercise(1, vec![], None);
    let configured = active_workout_with(Some("gym-1"), 1, vec![exercise.clone()]);
    assert_validation(
        validate_confirmable_exercise(&configured, &exercise),
        "Configured-gym exercise option must be selected before confirming a set",
    );
    exercise.selected_training_plan_exercise_variant_id = Some("   ".to_owned());
    assert_validation(
        validate_confirmable_exercise(&configured, &exercise),
        "Configured-gym exercise option must be selected before confirming a set",
    );
    exercise.selected_training_plan_exercise_variant_id = Some("option-1".to_owned());
    validate_confirmable_exercise(&configured, &exercise).expect("selected option is enough");

    let free = active_workout_with(None, 1, vec![plan_exercise(1, vec![], None)]);
    validate_confirmable_exercise(&free, &free.exercises[0]).expect("free mode needs no option");
}

// @verifies REQ-0224, REQ-0225
#[tokio::test]
async fn confirmed_load_is_stored_as_total_load_and_stationless_options_store_none() {
    let repository = StubStationLoads(Vec::new());
    let free = active_workout_with(None, 1, vec![plan_exercise(1, vec![], None)]);
    let mut exercise = plan_exercise(1, vec![], None);

    exercise.load_input_mode = Some("TOTAL".to_owned());
    assert_eq!(
        canonical_confirmed_load(&repository, &free, &exercise, Some(22.5), DEV_USER_ID)
            .await
            .expect("total load"),
        Some(22.5)
    );
    exercise.load_input_mode = Some("PER_SIDE".to_owned());
    assert_eq!(
        canonical_confirmed_load(&repository, &free, &exercise, Some(10.0), DEV_USER_ID)
            .await
            .expect("per-side load"),
        Some(20.0)
    );
    assert_eq!(
        canonical_confirmed_load(&repository, &free, &exercise, None, DEV_USER_ID)
            .await
            .expect("no load"),
        None
    );

    exercise.selected_training_plan_exercise_variant_id = Some("option-1".to_owned());
    exercise.selected_station_id = None;
    assert_eq!(
        canonical_confirmed_load(&repository, &free, &exercise, Some(30.0), DEV_USER_ID)
            .await
            .expect("stationless option"),
        None
    );
}

// @verifies REQ-0226
#[tokio::test]
async fn confirmed_station_loads_must_match_the_station_profile() {
    let repository = StubStationLoads(vec![10.0, 12.5, 15.0]);
    let configured = active_workout_with(Some("gym-1"), 1, vec![plan_exercise(1, vec![], None)]);
    let mut exercise = plan_exercise(1, vec![], None);
    exercise.selected_station_id = Some("station-1".to_owned());
    exercise.selected_training_plan_exercise_variant_id = Some("option-1".to_owned());
    exercise.load_input_mode = Some("PER_SIDE".to_owned());

    assert_eq!(
        canonical_confirmed_load(&repository, &configured, &exercise, Some(12.5), DEV_USER_ID)
            .await
            .expect("profile load"),
        Some(25.0)
    );
    assert_validation(
        canonical_confirmed_load(&repository, &configured, &exercise, Some(11.0), DEV_USER_ID)
            .await,
        "set.load_value must match selected station load profile values in configured-gym mode",
    );

    let empty = StubStationLoads(Vec::new());
    assert_validation(
        canonical_confirmed_load(&empty, &configured, &exercise, Some(12.5), DEV_USER_ID).await,
        "selected_station_id must reference a station with load profile values",
    );
}

// @verifies REQ-0227
#[test]
fn delete_latest_set_removes_only_the_latest_bilateral_set() {
    let exercise = active_workout_exercise_with_sets(
        "BILATERAL",
        vec![bilateral_set(1), bilateral_set(2)],
        3,
        "BILATERAL",
    );

    let sets = completed_sets_after_latest_delete(&exercise);

    assert_eq!(sets.len(), 1);
    assert_eq!(sets[0].set_index, 1);
}

// @verifies REQ-0229
#[test]
fn advance_must_move_exactly_one_exercise_forward() {
    let workout = three_exercise_workout(
        1,
        plan_exercise(1, vec![bilateral_set(1)], None),
        plan_exercise(2, vec![], None),
    );
    validate_forward_navigation(&workout, 2).expect("next exercise is allowed");
    let message = "current_exercise_position must advance to the next exercise";
    assert_validation(validate_forward_navigation(&workout, 3), message);
    assert_validation(validate_forward_navigation(&workout, 1), message);
}

// @verifies REQ-0230
#[test]
fn advance_requires_progress_on_the_current_exercise() {
    let untouched = three_exercise_workout(
        1,
        plan_exercise(1, vec![], None),
        plan_exercise(2, vec![], None),
    );
    assert_validation(
        validate_forward_navigation(&untouched, 2),
        "Current exercise must have completed sets or skipped_at before advancing",
    );
    let skipped = three_exercise_workout(
        1,
        plan_exercise(1, vec![], Some("2026-02-10T09:05:00Z")),
        plan_exercise(2, vec![], None),
    );
    validate_forward_navigation(&skipped, 2).expect("skipped exercise may be left");
}

// @verifies REQ-0231
#[test]
fn reopen_is_limited_to_the_previous_exercise_without_new_progress() {
    let workout = three_exercise_workout(
        2,
        plan_exercise(1, vec![bilateral_set(1)], None),
        plan_exercise(2, vec![], None),
    );
    validate_backward_reopen(&workout, 1).expect("previous exercise can be reopened");
    assert_validation(
        validate_backward_reopen(&workout, 3),
        "current_exercise_position must reopen the previous exercise",
    );

    let progressed = three_exercise_workout(
        2,
        plan_exercise(1, vec![bilateral_set(1)], None),
        plan_exercise(2, vec![bilateral_set(1)], None),
    );
    assert_validation(
        validate_backward_reopen(&progressed, 1),
        "Current exercise must not have progress before reopening previous exercise",
    );

    let empty_previous = three_exercise_workout(
        2,
        plan_exercise(1, vec![], None),
        plan_exercise(2, vec![], None),
    );
    assert_validation(
        validate_backward_reopen(&empty_previous, 1),
        "Previous exercise must have completed sets or skipped_at before reopening",
    );
    let skipped_previous = three_exercise_workout(
        2,
        plan_exercise(1, vec![], Some("2026-02-10T09:05:00Z")),
        plan_exercise(2, vec![], None),
    );
    validate_backward_reopen(&skipped_previous, 1).expect("skipped exercise can be reopened");
}

// @verifies REQ-0232
#[test]
fn reopened_exercise_keeps_sets_and_loses_its_markers() {
    let mut exercise = plan_exercise(1, vec![bilateral_set(1)], Some("2026-02-10T09:05:00Z"));
    exercise.completed_at = Some("2026-02-10T09:06:00Z".to_owned());

    let reopened =
        new_workout_exercise_from_active(&exercise, exercise.completed_sets.clone(), true);
    assert_eq!(reopened.sets.len(), 1);
    assert!(reopened.skipped_at.is_none());
    assert!(reopened.completed_at.is_none());

    let carried =
        new_workout_exercise_from_active(&exercise, exercise.completed_sets.clone(), false);
    assert_eq!(carried.skipped_at, exercise.skipped_at);
    assert_eq!(carried.completed_at, exercise.completed_at);
}

// @verifies REQ-0233
#[test]
fn skip_moves_to_the_next_exercise_or_stays_on_the_last() {
    let workout = three_exercise_workout(
        1,
        plan_exercise(1, vec![], None),
        plan_exercise(2, vec![], None),
    );
    validate_skip_cursor(&workout, 1, 2).expect("next exercise");
    validate_skip_cursor(&workout, 3, 3).expect("last exercise stays");
    let message = "current_exercise_position must move to the next exercise after skip";
    assert_validation(validate_skip_cursor(&workout, 1, 3), message);
    assert_validation(validate_skip_cursor(&workout, 3, 2), message);
}

// @verifies REQ-0236
#[test]
fn completion_requires_every_exercise_to_be_processed() {
    let open = three_exercise_workout(
        3,
        plan_exercise(1, vec![bilateral_set(1)], None),
        plan_exercise(2, vec![], Some("2026-02-10T09:05:00Z")),
    );
    assert_validation(
        validate_completion_ready(&open),
        "All exercises must be completed or skipped before completing workout",
    );

    let done = active_workout_with(
        None,
        3,
        vec![
            plan_exercise(1, vec![bilateral_set(1)], None),
            plan_exercise(2, vec![], Some("2026-02-10T09:05:00Z")),
        ],
    );
    validate_completion_ready(&done).expect("all exercises processed");
}

// @verifies REQ-0213, REQ-0214
#[test]
fn options_change_only_in_configured_mode_for_the_untouched_current_exercise() {
    let exercise = plan_exercise(1, vec![], None);
    let free = active_workout_with(None, 1, vec![exercise.clone()]);
    assert_validation(
        validate_option_selectable_exercise(&free, &exercise),
        "Exercise options can be selected only in configured-gym mode",
    );

    let configured = active_workout_with(
        Some("gym-1"),
        2,
        vec![exercise.clone(), plan_exercise(2, vec![], None)],
    );
    assert_validation(
        validate_option_selectable_exercise(&configured, &exercise),
        "Only the current exercise option can be selected",
    );

    let current = plan_exercise(2, vec![bilateral_set(1)], None);
    let message = "Exercise option cannot change after progress is recorded";
    assert_validation(
        validate_option_selectable_exercise(&configured, &current),
        message,
    );
    let skipped = plan_exercise(2, vec![], Some("2026-02-10T09:05:00Z"));
    assert_validation(
        validate_option_selectable_exercise(&configured, &skipped),
        message,
    );

    validate_option_selectable_exercise(&configured, &plan_exercise(2, vec![], None))
        .expect("untouched current exercise is selectable");
}

// @verifies REQ-0244
#[test]
fn command_snapshots_must_obey_the_mode_invariants() {
    let mut selected = plan_exercise(1, vec![], None);
    selected.selected_variant_id = Some("variant-1".to_owned());
    let free = active_workout_with(None, 1, vec![selected.clone()]);
    let free_exercise = new_workout_exercise_from_active(&selected, Vec::new(), false);
    assert_validation(
        active_workout_exercise_transition_snapshot(&free, 1, vec![free_exercise], None),
        "free-mode workouts must not include selected option, variant, or station references",
    );

    let bare = plan_exercise(1, vec![], None);
    let configured = active_workout_with(Some("gym-1"), 1, vec![bare.clone()]);
    let bare_exercise = new_workout_exercise_from_active(&bare, Vec::new(), false);
    assert_validation(
        active_workout_exercise_transition_snapshot(&configured, 1, vec![bare_exercise], None),
        "configured-gym workouts require selected_training_plan_exercise_variant_id for every exercise",
    );

    let plain = active_workout_with(None, 2, vec![plan_exercise(1, vec![], None)]);
    let snapshot = active_workout_exercise_transition_snapshot(
        &plain,
        2,
        Vec::new(),
        Some("2026-02-10T10:00:00Z".to_owned()),
    )
    .expect("free snapshot");
    assert_eq!(snapshot.training_plan_id, "plan-1");
    assert_eq!(snapshot.current_exercise_position, Some(2));
    assert_eq!(
        snapshot.completed_at.as_deref(),
        Some("2026-02-10T10:00:00Z")
    );
}

// @verifies REQ-0249
#[test]
fn set_tracking_mode_must_be_known() {
    let mut workout = sample_workout();
    workout.exercises[0].set_tracking_mode = Some("TRIPLE".to_owned());
    assert_validation(
        validate_active_workout_set_sides(&workout),
        "exercise.set_tracking_mode must be BILATERAL or UNILATERAL",
    );
}

// @verifies REQ-0250
#[test]
fn stated_modes_must_match_the_selected_variant() {
    let context = ConfiguredGymVariantContext {
        gym_id: "gym-1".to_owned(),
        options_by_exercise_and_option: HashMap::from([(
            ("tpe-1".to_owned(), "option-1".to_owned()),
            vec![ConfiguredGymVariantMetadata {
                variant_id: "variant-1".to_owned(),
                station_id: Some("station-1".to_owned()),
                load_input_mode: "PER_SIDE".to_owned(),
                set_tracking_mode: "UNILATERAL".to_owned(),
                repetition_kind: "SECS".to_owned(),
            }],
        )]),
    };
    let build = || {
        let mut workout = sample_workout();
        let exercise = &mut workout.exercises[0];
        exercise.training_plan_exercise_id = "tpe-1".to_owned();
        exercise.selected_training_plan_exercise_variant_id = Some("option-1".to_owned());
        exercise.selected_variant_id = Some("variant-1".to_owned());
        exercise.selected_station_id = Some("station-1".to_owned());
        exercise.sets[0].set_side = "LEFT".to_owned();
        workout
    };

    validate_active_workout_set_semantics(&build(), Some(&context)).expect("matching modes");

    let mut load_mode = build();
    load_mode.exercises[0].load_input_mode = Some("TOTAL".to_owned());
    assert_validation(
        validate_active_workout_set_semantics(&load_mode, Some(&context)),
        "exercise.load_input_mode must match selected variant metadata",
    );
    let mut tracking = build();
    tracking.exercises[0].set_tracking_mode = Some("BILATERAL".to_owned());
    assert_validation(
        validate_active_workout_set_semantics(&tracking, Some(&context)),
        "exercise.set_tracking_mode must match selected variant metadata",
    );
    let mut kind = build();
    kind.exercises[0].sets[0].repetition_kind = Some("REPS".to_owned());
    assert_validation(
        validate_active_workout_set_semantics(&kind, Some(&context)),
        "set.repetition_kind must match selected variant metadata",
    );
    let mut governed = build();
    governed.exercises[0].sets[0].set_side = "BILATERAL".to_owned();
    assert_validation(
        validate_active_workout_set_semantics(&governed, Some(&context)),
        "UNILATERAL exercises must use set_side LEFT or RIGHT",
    );
}

fn free_start_command() -> ActiveWorkoutStartCommand {
    ActiveWorkoutStartCommand {
        training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
        gym_id: None,
        started_at: "2026-02-10T09:00:00Z".to_owned(),
    }
}

// @verifies REQ-0201, REQ-0202, REQ-0207
#[tokio::test]
async fn free_mode_start_begins_clean_without_selections_and_refuses_a_second_workout() {
    let _guard = test_db_lock().lock().await;
    let repository = new_repository(require_pool().await);

    let started = create_active_workout(&repository, free_start_command(), DEV_USER_ID)
        .await
        .expect("free workout should start");

    assert_eq!(started.current_exercise_position, 1);
    assert_eq!(started.total_exercise_count, 6);
    assert_eq!(started.exercises.len(), 6);
    assert!(started.gym_id.is_none());
    for exercise in &started.exercises {
        assert_eq!(exercise.completed_sets, Vec::new());
        assert!(exercise.skipped_at.is_none());
        assert!(exercise.completed_at.is_none());
        assert!(exercise.selected_variant_id.is_none());
        assert!(exercise.selected_station_id.is_none());
        assert!(
            exercise
                .selected_training_plan_exercise_variant_id
                .is_none()
        );
    }

    match create_active_workout(&repository, free_start_command(), DEV_USER_ID)
        .await
        .expect_err("second start must conflict")
    {
        WorkoutValidationError::Persistence(PersistenceError::Conflict(message)) => {
            assert_eq!(message, "An active workout already exists");
        }
        other => panic!("unexpected error: {other:?}"),
    }
    let unchanged = fetch_active_workout(&repository, DEV_USER_ID)
        .await
        .expect("existing workout remains");
    assert_eq!(unchanged.id, started.id);
}

// @verifies REQ-0208
#[tokio::test]
async fn configured_start_preselects_the_first_allowed_option_of_every_exercise() {
    let _guard = test_db_lock().lock().await;
    let repository = new_repository(require_pool().await);
    let plan_id = "30000000-0000-0000-0000-000000000001";
    let gym_id = "50000000-0000-0000-0000-000000000001";

    let started = create_active_workout(
        &repository,
        ActiveWorkoutStartCommand {
            gym_id: Some(gym_id.to_owned()),
            ..free_start_command()
        },
        DEV_USER_ID,
    )
    .await
    .expect("configured workout should start");
    let options = repository
        .fetch_training_plan_exercise_variant_summaries_for_user(plan_id, gym_id, DEV_USER_ID)
        .await
        .expect("options should load");

    assert_eq!(started.exercises.len(), 6);
    for exercise in &started.exercises {
        let expected = options
            .iter()
            .filter(|option| option.training_plan_exercise_id == exercise.training_plan_exercise_id)
            .min_by(|left, right| {
                left.fallback_selection_rank
                    .cmp(&right.fallback_selection_rank)
                    .then_with(|| left.id.cmp(&right.id))
                    .then_with(|| left.station_id.cmp(&right.station_id))
            })
            .expect("every exercise has an option");
        assert_eq!(
            exercise
                .selected_training_plan_exercise_variant_id
                .as_deref(),
            Some(expected.id.as_str())
        );
        assert_eq!(
            exercise.selected_variant_id.as_deref(),
            Some(expected.variant_id.as_str())
        );
        assert_eq!(exercise.selected_station_id, expected.station_id);
    }
}

// @verifies REQ-0215
#[tokio::test]
async fn option_selection_rejects_foreign_options_and_mismatched_stations() {
    let _guard = test_db_lock().lock().await;
    let repository = new_repository(require_pool().await);
    let initial_workout = workout_with_multi_option_exercise();
    repository
        .create_active_workout_for_user(&initial_workout, DEV_USER_ID)
        .await
        .expect("active workout should be created");
    let created = fetch_active_workout(&repository, DEV_USER_ID)
        .await
        .expect("created active workout should hydrate");

    assert_validation(
        select_active_workout_exercise_option(
            &repository,
            &created.id,
            5,
            ActiveWorkoutOptionSelectionCommand {
                training_plan_exercise_variant_id: "33000000-0000-0000-0000-000000000001"
                    .to_owned(),
                selected_station_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            },
            DEV_USER_ID,
        )
        .await,
        "training_plan_exercise_variant_id must belong to the selected exercise",
    );
    assert_validation(
        select_active_workout_exercise_option(
            &repository,
            &created.id,
            5,
            ActiveWorkoutOptionSelectionCommand {
                training_plan_exercise_variant_id: "33000000-0000-0000-0000-000000000006"
                    .to_owned(),
                selected_station_id: Some("50000000-0000-0000-0000-000000000005".to_owned()),
            },
            DEV_USER_ID,
        )
        .await,
        "selected_station_id must match training_plan_exercise_variant_id",
    );
}

// @verifies REQ-0227, REQ-0230, REQ-0234, REQ-0236
#[tokio::test]
async fn workout_commands_refuse_invalid_transitions_on_the_stored_workout() {
    let _guard = test_db_lock().lock().await;
    let repository = new_repository(require_pool().await);
    let started = create_active_workout(&repository, free_start_command(), DEV_USER_ID)
        .await
        .expect("free workout should start");
    let id = started.id.as_str();

    match delete_latest_active_workout_set(&repository, id, 1, DEV_USER_ID)
        .await
        .expect_err("nothing to delete")
    {
        WorkoutValidationError::NotFound(message) => {
            assert_eq!(message, "Completed active workout set not found");
        }
        other => panic!("unexpected error: {other:?}"),
    }
    assert_validation(
        update_active_workout(
            &repository,
            id,
            ActiveWorkoutAdvanceCommand {
                current_exercise_position: 2,
            },
            DEV_USER_ID,
        )
        .await,
        "Current exercise must have completed sets or skipped_at before advancing",
    );
    assert_validation(
        complete_active_workout(
            &repository,
            id,
            ActiveWorkoutCompletionCommand {
                completed_at: "2026-02-10T10:00:00Z".to_owned(),
            },
            DEV_USER_ID,
        )
        .await,
        "All exercises must be completed or skipped before completing workout",
    );

    confirm_active_workout_set(&repository, id, 1, draft(Some(20.0), Some(10)), DEV_USER_ID)
        .await
        .expect("set should be confirmed");
    assert_validation(
        skip_active_workout_exercise(
            &repository,
            id,
            1,
            ActiveWorkoutSkipCommand {
                skipped_at: "2026-02-10T09:10:00Z".to_owned(),
                current_exercise_position: 2,
            },
            DEV_USER_ID,
        )
        .await,
        "Completed exercises cannot be skipped",
    );
}

// @verifies REQ-0237, REQ-0238
#[tokio::test]
async fn completion_answers_with_the_summary_and_ends_resume_and_cancel() {
    let _guard = test_db_lock().lock().await;
    let repository = new_repository(require_pool().await);
    let started = create_active_workout(&repository, free_start_command(), DEV_USER_ID)
        .await
        .expect("free workout should start");
    let id = started.id.as_str();

    for position in 1..=6 {
        skip_active_workout_exercise(
            &repository,
            id,
            position,
            ActiveWorkoutSkipCommand {
                skipped_at: "2026-02-10T09:10:00Z".to_owned(),
                current_exercise_position: (position + 1).min(6),
            },
            DEV_USER_ID,
        )
        .await
        .expect("exercise should be skipped");
    }
    let summary = complete_active_workout(
        &repository,
        id,
        ActiveWorkoutCompletionCommand {
            completed_at: "2026-02-10T10:00:00Z".to_owned(),
        },
        DEV_USER_ID,
    )
    .await
    .expect("workout should complete");

    assert_eq!(summary.id, id);
    assert!(summary.completed_at.is_some());
    match fetch_active_workout_by_id(&repository, id, DEV_USER_ID)
        .await
        .expect_err("completed workout is not active")
    {
        WorkoutValidationError::NotFound(message) => {
            assert_eq!(message, "Active workout not found");
        }
        other => panic!("unexpected error: {other:?}"),
    }
    match cancel_active_workout(&repository, id, DEV_USER_ID)
        .await
        .expect_err("completed workout cannot be cancelled")
    {
        WorkoutValidationError::Persistence(PersistenceError::Conflict(message)) => {
            assert_eq!(message, "Completed workouts cannot be cancelled");
        }
        other => panic!("unexpected error: {other:?}"),
    }
}

// @verifies REQ-0257, REQ-0262
#[tokio::test]
async fn insights_are_scoped_to_the_requesting_user() {
    let _guard = test_db_lock().lock().await;
    let repository = new_repository(require_pool().await);
    let user_without_history = "00000000-0000-0000-0000-0000000000aa";

    assert_ne!(
        fetch_workout_history(&repository, DEV_USER_ID)
            .await
            .expect("history should load"),
        Vec::new()
    );
    assert_eq!(
        fetch_workout_history(&repository, user_without_history)
            .await
            .expect("history should load"),
        Vec::new()
    );
    assert_eq!(
        fetch_workout_progress(&repository, user_without_history)
            .await
            .expect("progress should load"),
        Vec::new()
    );
    assert_eq!(
        fetch_workout_exercises_performance(&repository, user_without_history)
            .await
            .expect("performance should load"),
        Vec::new()
    );
}

// @verifies REQ-0205, REQ-0264
#[tokio::test]
async fn finished_workout_creation_validates_the_plan_before_storing() {
    let _guard = test_db_lock().lock().await;
    let repository = new_repository(require_pool().await);
    let mut foreign = sample_workout();
    foreign.exercises[0].training_plan_exercise_id =
        "32000000-0000-0000-0000-00000000000d".to_owned();
    assert_validation(
        create_workout(&repository, &foreign, DEV_USER_ID).await,
        "Each exercise must belong to the selected training plan",
    );
    assert!(
        fetch_active_workout(&repository, DEV_USER_ID)
            .await
            .is_err(),
        "a rejected workout must not be stored"
    );

    let workout = NewWorkout {
        training_plan_id: "30000000-0000-0000-0000-000000000002".to_owned(),
        gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
        started_at: Some("2026-01-15T09:00:00Z".to_owned()),
        completed_at: Some("2026-01-15T09:35:00Z".to_owned()),
        current_exercise_position: None,
        exercises: vec![NewWorkoutExercise {
            training_plan_exercise_id: "32000000-0000-0000-0000-000000000007".to_owned(),
            position: 1,
            selected_variant_id: Some("20000000-0000-0000-0000-00000000000e".to_owned()),
            selected_station_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            selected_training_plan_exercise_variant_id: Some(
                "33000000-0000-0000-0000-000000000008".to_owned(),
            ),
            load_input_mode: None,
            set_tracking_mode: Some("UNILATERAL".to_owned()),
            skipped_at: None,
            completed_at: None,
            sets: ["LEFT", "RIGHT"]
                .into_iter()
                .map(|side| NewWorkoutSet {
                    set_index: 1,
                    set_side: side.to_owned(),
                    repetition_kind: None,
                    repetition_value: Some(10),
                    load_display_value: Some(20.0),
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: Some(20.0),
                    completed_at: Some("2026-01-15T09:05:00Z".to_owned()),
                })
                .collect(),
        }],
    };
    let summary = create_workout(&repository, &workout, DEV_USER_ID)
        .await
        .expect("finished workout should be stored");
    assert_eq!(summary.exercise_count, 1);
    assert_eq!(summary.completed_set_count, 2);
    assert!(summary.completed_at.is_some());
}

// Residual gap accepted for this item:
// combinations where only one or two selection IDs are present are already validated by
// API-layer invariant tests; duplicating them here would add low signal.

// @verifies REQ-1160
#[test]
fn postpone_is_limited_to_the_untouched_current_exercise_that_is_not_last() {
    let workout = three_exercise_workout(
        1,
        plan_exercise(1, vec![], None),
        plan_exercise(2, vec![], None),
    );
    let (current, next) =
        validate_postpone(&workout, 1).expect("untouched exercise can be postponed");
    assert_eq!((current.position, next.position), (1, 2));

    assert_validation(
        validate_postpone(&workout, 2),
        "Only the current exercise can be postponed",
    );
    assert_validation(
        validate_postpone(&workout, 4),
        "current_exercise_position must not exceed total_exercise_count",
    );

    let with_sets = three_exercise_workout(
        1,
        plan_exercise(1, vec![bilateral_set(1)], None),
        plan_exercise(2, vec![], None),
    );
    assert_conflict(validate_postpone(&with_sets, 1));

    let skipped = three_exercise_workout(
        1,
        plan_exercise(1, vec![], Some("2026-02-10T09:05:00Z")),
        plan_exercise(2, vec![], None),
    );
    assert_conflict(validate_postpone(&skipped, 1));

    let last = three_exercise_workout(
        3,
        plan_exercise(1, vec![], None),
        plan_exercise(2, vec![], None),
    );
    assert_conflict(validate_postpone(&last, 3));
}
