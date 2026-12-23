use super::progression_and_stationless::{BARBELL_RACK_ID, BENCH, record_level_session};
use super::*;

#[derive(Clone, Copy)]
struct OwnedSuggestionReferences {
    exercise: &'static str,
    variant: &'static str,
    training_plan: &'static str,
    training_plan_version: &'static str,
    training_plan_exercise: &'static str,
    load_profile: &'static str,
    gym: &'static str,
    station: &'static str,
}

const USER_A_ID: &str = "00000000-0000-0000-0000-000000000011";
const USER_A_SUGGESTION_IDS: OwnedSuggestionReferences = OwnedSuggestionReferences {
    exercise: "19000000-0000-0000-0000-000000000911",
    variant: "29000000-0000-0000-0000-000000000911",
    training_plan: "39000000-0000-0000-0000-000000000901",
    training_plan_version: "39100000-0000-0000-0000-000000000901",
    training_plan_exercise: "39200000-0000-0000-0000-000000000901",
    load_profile: "49000000-0000-0000-0000-000000000911",
    gym: "59000000-0000-0000-0000-000000000911",
    station: "59100000-0000-0000-0000-000000000911",
};
const USER_B_SUGGESTION_IDS: OwnedSuggestionReferences = OwnedSuggestionReferences {
    exercise: "19000000-0000-0000-0000-000000000912",
    variant: "29000000-0000-0000-0000-000000000912",
    training_plan: "39000000-0000-0000-0000-000000000912",
    training_plan_version: "39100000-0000-0000-0000-000000000912",
    training_plan_exercise: "39200000-0000-0000-0000-000000000912",
    load_profile: "49000000-0000-0000-0000-000000000912",
    gym: "59000000-0000-0000-0000-000000000912",
    station: "59100000-0000-0000-0000-000000000912",
};

async fn insert_owned_suggestion_reference_fixture(
    pool: &sqlx::PgPool,
    user_id: &str,
    ids: OwnedSuggestionReferences,
    label: &str,
) {
    sqlx::query(
        "INSERT INTO exercises (id, user_id, name)
         VALUES ($1::uuid, $2::uuid, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(ids.exercise)
    .bind(user_id)
    .bind(format!("{label} Suggestion Exercise"))
    .execute(pool)
    .await
    .expect("owned suggestion exercise should insert");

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
         VALUES ($1::uuid, $2::uuid, $3, TRUE, 'TOTAL', 'BILATERAL', 'REPS', $4::uuid)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(ids.variant)
    .bind(ids.exercise)
    .bind(format!("{label} Suggestion Variant"))
    .bind(user_id)
    .execute(pool)
    .await
    .expect("owned suggestion variant should insert");

    sqlx::query(
        "INSERT INTO training_plans (id, user_id, name)
         VALUES ($1::uuid, $2::uuid, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(ids.training_plan)
    .bind(user_id)
    .bind(format!("{label} Suggestion Plan"))
    .execute(pool)
    .await
    .expect("owned suggestion plan should insert");

    sqlx::query(
        "INSERT INTO training_plan_versions (id, training_plan_id, version_number, user_id)
         VALUES ($1::uuid, $2::uuid, 1, $3::uuid)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(ids.training_plan_version)
    .bind(ids.training_plan)
    .bind(user_id)
    .execute(pool)
    .await
    .expect("owned suggestion plan version should insert");

    sqlx::query(
        "INSERT INTO training_plan_exercises (
             id,
             training_plan_version_id,
             exercise_id,
             user_id,
             position
         )
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 1)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(ids.training_plan_exercise)
    .bind(ids.training_plan_version)
    .bind(ids.exercise)
    .bind(user_id)
    .execute(pool)
    .await
    .expect("owned suggestion training-plan exercise should insert");

    sqlx::query(
        "INSERT INTO load_profiles (id, user_id, name, weight_unit, definition)
         VALUES ($1::uuid, $2::uuid, $3, 'KG', $4::jsonb)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(ids.load_profile)
    .bind(user_id)
    .bind(format!("{label} Suggestion Profile"))
    .bind(r#"{"kind":"fixed_list","values":[5,10,15,20]}"#)
    .execute(pool)
    .await
    .expect("owned suggestion load profile should insert");

    sqlx::query(
        "INSERT INTO gyms (id, user_id, name)
         VALUES ($1::uuid, $2::uuid, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(ids.gym)
    .bind(user_id)
    .bind(format!("{label} Suggestion Gym"))
    .execute(pool)
    .await
    .expect("owned suggestion gym should insert");

    sqlx::query(
        "INSERT INTO equipment_stations (id, user_id, gym_id, name, load_profile_id)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(ids.station)
    .bind(user_id)
    .bind(ids.gym)
    .bind(format!("{label} Suggestion Station"))
    .bind(ids.load_profile)
    .execute(pool)
    .await
    .expect("owned suggestion station should insert");
}

// @verifies REQ-0274
#[tokio::test]
async fn suggestions_history_scope_ignores_different_exercise_even_when_newer() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());

    repository
        .create_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000002".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-01-04T09:00:00Z".to_owned()),
            completed_at: Some("2026-01-04T09:25:00Z".to_owned()),
            current_exercise_position: None,
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000007".to_owned(),
                position: 1,
                selected_variant_id: Some("20000000-0000-0000-0000-00000000000e".to_owned()),
                selected_station_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
                selected_training_plan_exercise_variant_id: None,
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![NewWorkoutSet {
                    set_index: 1,
                    set_side: "BILATERAL".to_owned(),
                    repetition_kind: None,
                    repetition_value: Some(7),
                    load_display_value: Some(37.5),
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: Some(37.5),
                    completed_at: Some("2026-01-04T09:08:00Z".to_owned()),
                    suggestion: None,
                }],
            }],
        })
        .await
        .expect("same-exercise history should create");

    repository
        .create_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000002".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-01-29T09:00:00Z".to_owned()),
            completed_at: Some("2026-01-29T09:25:00Z".to_owned()),
            current_exercise_position: None,
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000008".to_owned(),
                position: 2,
                selected_variant_id: Some("20000000-0000-0000-0000-00000000000f".to_owned()),
                selected_station_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
                selected_training_plan_exercise_variant_id: None,
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![NewWorkoutSet {
                    set_index: 1,
                    set_side: "BILATERAL".to_owned(),
                    repetition_kind: None,
                    repetition_value: Some(5),
                    load_display_value: Some(60.0),
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: Some(60.0),
                    completed_at: Some("2026-01-29T09:08:00Z".to_owned()),
                    suggestion: None,
                }],
            }],
        })
        .await
        .expect("different-exercise history should create");

    let created = repository
        .create_active_workout(&NewWorkout {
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
                sets: vec![],
            }],
            ..active_workout_fixture()
        })
        .await
        .expect("active workout create should succeed");

    let first_exercise = &created.exercises[0];
    assert_eq!(
        first_exercise.completed_sets,
        [] as [pumpbuddy_backend::domain::CompletedActiveWorkoutSet; 0]
    );
    assert_eq!(first_exercise.suggested_set.load_value, Some(37.5));
    assert_eq!(first_exercise.suggested_set.repetition_value, Some(7));
}

// @verifies REQ-0274
#[tokio::test]
async fn suggestions_history_scope_ignores_other_user_history() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());

    insert_owned_suggestion_reference_fixture(&db.pool, USER_A_ID, USER_A_SUGGESTION_IDS, "User A")
        .await;

    repository
        .create_workout_for_user(
            &NewWorkout {
                training_plan_id: USER_A_SUGGESTION_IDS.training_plan.to_owned(),
                gym_id: Some(USER_A_SUGGESTION_IDS.gym.to_owned()),
                started_at: Some("2026-01-30T09:00:00Z".to_owned()),
                completed_at: Some("2026-01-30T09:25:00Z".to_owned()),
                current_exercise_position: None,
                exercises: vec![NewWorkoutExercise {
                    training_plan_exercise_id: USER_A_SUGGESTION_IDS
                        .training_plan_exercise
                        .to_owned(),
                    position: 1,
                    selected_variant_id: Some(USER_A_SUGGESTION_IDS.variant.to_owned()),
                    selected_station_id: Some(USER_A_SUGGESTION_IDS.station.to_owned()),
                    selected_training_plan_exercise_variant_id: None,
                    load_input_mode: None,
                    set_tracking_mode: None,
                    skipped_at: None,
                    completed_at: None,
                    sets: vec![NewWorkoutSet {
                        set_index: 1,
                        set_side: "BILATERAL".to_owned(),
                        repetition_kind: None,
                        repetition_value: Some(4),
                        load_display_value: Some(60.0),
                        load_display_unit: "kg".to_owned(),
                        load_canonical_kg: Some(60.0),
                        completed_at: Some("2026-01-30T09:08:00Z".to_owned()),
                        suggestion: None,
                    }],
                }],
            },
            USER_A_ID,
        )
        .await
        .expect("user-a workout should create");

    let created = repository
        .create_active_workout(&NewWorkout {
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
                sets: vec![],
            }],
            ..active_workout_fixture()
        })
        .await
        .expect("active workout create should succeed");

    let first_exercise = &created.exercises[0];
    assert_eq!(
        first_exercise.completed_sets,
        [] as [pumpbuddy_backend::domain::CompletedActiveWorkoutSet; 0]
    );
    assert_eq!(first_exercise.suggested_set.load_value, Some(20.0));
    assert_eq!(first_exercise.suggested_set.repetition_value, Some(10));
}

// @verifies REQ-0277
#[tokio::test]
async fn free_mode_start_ignores_historical_variant_loads_and_uses_default_load() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());

    repository
        .create_workout(&NewWorkout {
            started_at: Some("2026-02-04T09:00:00Z".to_owned()),
            completed_at: Some("2026-02-04T09:30:00Z".to_owned()),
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
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![NewWorkoutSet {
                    set_index: 1,
                    set_side: "BILATERAL".to_owned(),
                    repetition_kind: None,
                    repetition_value: Some(9),
                    load_display_value: Some(10.19),
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: Some(10.19),
                    completed_at: Some("2026-02-04T09:05:00Z".to_owned()),
                    suggestion: None,
                }],
            }],
            ..active_workout_fixture()
        })
        .await
        .expect("historical configured-gym workout should be created");

    let created = repository
        .create_active_workout(&NewWorkout {
            gym_id: None,
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000007".to_owned(),
                position: 1,
                selected_variant_id: None,
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: None,
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![],
            }],
            ..active_workout_fixture()
        })
        .await
        .expect("free-mode active workout should be created");

    let first_exercise = &created.exercises[0];
    assert_eq!(first_exercise.selected_variant_id, None);
    assert_eq!(first_exercise.selected_station_id, None);
    assert_eq!(first_exercise.suggested_set.load_value, Some(10.0));
}

// @verifies REQ-0274
#[tokio::test]
async fn suggestions_history_scope_ignores_other_users_candidates() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());

    repository
        .create_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000002".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-01-18T09:00:00Z".to_owned()),
            completed_at: Some("2026-01-18T09:25:00Z".to_owned()),
            current_exercise_position: None,
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000007".to_owned(),
                position: 1,
                selected_variant_id: Some("20000000-0000-0000-0000-00000000000e".to_owned()),
                selected_station_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
                selected_training_plan_exercise_variant_id: None,
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![NewWorkoutSet {
                    set_index: 1,
                    set_side: "BILATERAL".to_owned(),
                    repetition_kind: None,
                    repetition_value: Some(8),
                    load_display_value: Some(30.0),
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: Some(30.0),
                    completed_at: Some("2026-01-18T09:08:00Z".to_owned()),
                    suggestion: None,
                }],
            }],
        })
        .await
        .expect("same-user historical workout should create");

    insert_owned_suggestion_reference_fixture(&db.pool, USER_B_ID, USER_B_SUGGESTION_IDS, "User B")
        .await;

    repository
        .create_workout_for_user(
            &NewWorkout {
                training_plan_id: USER_B_SUGGESTION_IDS.training_plan.to_owned(),
                gym_id: Some(USER_B_SUGGESTION_IDS.gym.to_owned()),
                started_at: Some("2026-01-21T09:00:00Z".to_owned()),
                completed_at: Some("2026-01-21T09:25:00Z".to_owned()),
                current_exercise_position: None,
                exercises: vec![NewWorkoutExercise {
                    training_plan_exercise_id: USER_B_SUGGESTION_IDS
                        .training_plan_exercise
                        .to_owned(),
                    position: 1,
                    selected_variant_id: Some(USER_B_SUGGESTION_IDS.variant.to_owned()),
                    selected_station_id: Some(USER_B_SUGGESTION_IDS.station.to_owned()),
                    selected_training_plan_exercise_variant_id: None,
                    load_input_mode: None,
                    set_tracking_mode: None,
                    skipped_at: None,
                    completed_at: None,
                    sets: vec![NewWorkoutSet {
                        set_index: 1,
                        set_side: "BILATERAL".to_owned(),
                        repetition_kind: None,
                        repetition_value: Some(5),
                        load_display_value: Some(70.0),
                        load_display_unit: "kg".to_owned(),
                        load_canonical_kg: Some(70.0),
                        completed_at: Some("2026-01-21T09:08:00Z".to_owned()),
                        suggestion: None,
                    }],
                }],
            },
            USER_B_ID,
        )
        .await
        .expect("other-user historical workout should create");

    let created = repository
        .create_active_workout(&NewWorkout {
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
                sets: vec![],
            }],
            ..active_workout_fixture()
        })
        .await
        .expect("active workout create should succeed");

    let first_exercise = &created.exercises[0];
    assert_eq!(
        first_exercise.completed_sets,
        [] as [pumpbuddy_backend::domain::CompletedActiveWorkoutSet; 0]
    );
    assert_eq!(first_exercise.suggested_set.load_value, Some(30.0));
    assert_eq!(first_exercise.suggested_set.repetition_value, Some(8));
}

// @verifies REQ-0279
#[tokio::test]
async fn active_workout_suggestions_clamp_to_configured_max_while_preserving_saved_over_max_loads()
{
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());

    sqlx::query(
        "INSERT INTO user_preferences (user_id, preference_key, preference_value)
         VALUES ($1::uuid, 'max_load_kg', '200')
         ON CONFLICT (user_id, preference_key)
         DO UPDATE SET preference_value = EXCLUDED.preference_value",
    )
    .bind(DEV_USER_ID)
    .execute(&db.pool)
    .await
    .expect("max-load preference upsert should succeed");
    record_level_session(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        "2026-01-30",
        &[(Some(230.0), 8)],
    )
    .await;

    let created = repository
        .create_active_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000002".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-02-02T09:00:00Z".to_owned()),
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
                    repetition_value: Some(8),
                    load_display_value: Some(230.0),
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: Some(230.0),
                    completed_at: Some("2026-02-02T09:05:00Z".to_owned()),
                    suggestion: None,
                }],
            }],
        })
        .await
        .expect("active workout create should succeed");

    let first_exercise = &created.exercises[0];
    assert_eq!(first_exercise.completed_sets.len(), 1);
    assert_eq!(first_exercise.completed_sets[0].load_value, Some(230.0));
    assert_eq!(first_exercise.suggested_set.load_value, Some(200.0));
    assert_eq!(first_exercise.suggested_set.repetition_value, Some(7));
}
