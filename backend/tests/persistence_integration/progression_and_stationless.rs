// @verifies REQ-0013
// @verifies REQ-0061
// @verifies REQ-0064
// @verifies REQ-0281
// @verifies REQ-0478
#[tokio::test]
async fn last_session_progresses_with_sparse_history_until_the_completion_gap_exceeds_28_days() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    sqlx::query(
        "INSERT INTO training_plan_exercise_guidance (
             training_plan_id, exercise_id, rep_min, rep_max, user_id
         )
         SELECT tpv.training_plan_id, tpe.exercise_id, 8, 12, tpe.user_id
         FROM training_plan_exercise_variants peo
         JOIN training_plan_exercises tpe ON tpe.id = peo.training_plan_exercise_id
         JOIN training_plan_versions tpv ON tpv.id = tpe.training_plan_version_id
         WHERE peo.id = $1::uuid
         ON CONFLICT (training_plan_id, exercise_id)
         DO UPDATE SET rep_min = EXCLUDED.rep_min, rep_max = EXCLUDED.rep_max",
    )
    .bind("33000000-0000-0000-0000-000000000008")
    .execute(&db.pool)
    .await
    .expect("rep bounds update should succeed");

    let mut history = active_workout_fixture();
    history.started_at = Some("2026-03-14T08:00:00Z".to_owned());
    history.completed_at = Some("2026-03-15T08:20:00Z".to_owned());
    history.current_exercise_position = None;
    let set = &mut history.exercises[0].sets[0];
    set.repetition_value = Some(12);
    set.load_display_value = Some(30.0);
    set.load_canonical_kg = Some(30.0);
    set.completed_at = Some("2026-03-14T08:10:00Z".to_owned());
    repository
        .create_workout(&history)
        .await
        .expect("workout with the matching set should create");

    let mut active = active_workout_fixture();
    active.exercises[0].sets.clear();
    let mut uncovered = active.clone();
    uncovered.started_at = Some("2026-03-16T08:00:00Z".to_owned());
    uncovered.completed_at = Some("2026-03-16T08:20:00Z".to_owned());
    uncovered.current_exercise_position = None;
    repository
        .create_workout(&uncovered)
        .await
        .expect("newer workout without the matching set should create");

    for (started_at, expected_load, expected_reps) in [
        ("2026-04-12T08:20:00Z", 32.5, 8),
        ("2026-04-12T08:20:01Z", 30.0, 12),
    ] {
        active.started_at = Some(started_at.to_owned());
        let created = repository
            .create_active_workout(&active)
            .await
            .expect("active workout should create");
        let suggestion = &created.exercises[0].suggested_set;
        assert_eq!(suggestion.load_value, expected_load, "{started_at}");
        assert_eq!(suggestion.repetition_value, Some(expected_reps), "{started_at}");
        assert_eq!(created.exercises[1].suggested_set.repetition_value, Some(10));
        repository
            .cancel_active_workout(&created.id)
            .await
            .expect("active workout should cancel");
    }
}

// @verifies REQ-0062
// @verifies REQ-0278
#[tokio::test]
async fn last_session_progression_increases_repetitions_for_loadless_options() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    sqlx::query(
        "INSERT INTO training_plan_exercise_guidance (
             training_plan_id, exercise_id, rep_min, rep_max, user_id
         )
         SELECT tpv.training_plan_id, tpe.exercise_id, $1, $2, tpe.user_id
         FROM training_plan_exercise_variants peo
         JOIN training_plan_exercises tpe ON tpe.id = peo.training_plan_exercise_id
         JOIN training_plan_versions tpv ON tpv.id = tpe.training_plan_version_id
         WHERE peo.id = $3::uuid
         ON CONFLICT (training_plan_id, exercise_id)
         DO UPDATE SET rep_min = EXCLUDED.rep_min, rep_max = EXCLUDED.rep_max",
    )
    .bind(9_i32)
    .bind(11_i32)
    .bind("33000000-0000-0000-0000-000000000004")
    .execute(&db.pool)
    .await
    .expect("rep bounds update should succeed");

    let historical_reps = [14, 10];
    for (index, reps) in historical_reps.into_iter().enumerate() {
        repository
            .create_workout(&NewWorkout {
                training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
                gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
                started_at: Some(format!("2026-03-1{index}T09:00:00Z")),
                completed_at: Some(format!("2026-03-1{index}T09:20:00Z")),
                current_exercise_position: None,
                exercises: vec![NewWorkoutExercise {
                    training_plan_exercise_id: "32000000-0000-0000-0000-000000000004".to_owned(),
                    position: 3,
                    selected_variant_id: Some("20000000-0000-0000-0000-000000000016".to_owned()),
                    selected_station_id: None,
                    selected_training_plan_exercise_variant_id: Some(
                        "33000000-0000-0000-0000-000000000004".to_owned(),
                    ),
                    load_input_mode: None,
                    set_tracking_mode: None,
                    skipped_at: None,
                    completed_at: None,
                    sets: vec![NewWorkoutSet {
                        set_index: 1,
                        set_side: "BILATERAL".to_owned(),
                        repetition_kind: None,
                        repetition_value: Some(reps),
                        load_display_value: None,
                        load_display_unit: "kg".to_owned(),
                        load_canonical_kg: None,
                        completed_at: Some(format!("2026-03-1{index}T09:10:00Z")),
                    }],
                }],
            })
            .await
            .expect("historical workout should create");
    }

    let created = repository
        .create_active_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-20T09:00:00Z".to_owned()),
            completed_at: None,
            current_exercise_position: Some(1),
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000004".to_owned(),
                position: 3,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000016".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000004".to_owned(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![],
            }],
        })
        .await
        .expect("active workout create should succeed");

    let nordic_curl = created
        .exercises
        .iter()
        .find(|exercise| exercise.position == 3)
        .expect("nordic curl exercise should exist");
    assert_eq!(nordic_curl.suggested_set.repetition_value, Some(11));
    assert_eq!(nordic_curl.suggested_set.load_value, 10.0);
}

// @verifies REQ-0282
#[tokio::test]
async fn null_rep_bounds_keep_legacy_suggestions() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    sqlx::query(
        "INSERT INTO training_plan_exercise_guidance (
             training_plan_id, exercise_id, rep_min, rep_max, user_id
         )
         SELECT tpv.training_plan_id, tpe.exercise_id, NULL, $1, tpe.user_id
         FROM training_plan_exercise_variants peo
         JOIN training_plan_exercises tpe ON tpe.id = peo.training_plan_exercise_id
         JOIN training_plan_versions tpv ON tpv.id = tpe.training_plan_version_id
         WHERE peo.id = $2::uuid
         ON CONFLICT (training_plan_id, exercise_id)
         DO UPDATE SET rep_min = EXCLUDED.rep_min, rep_max = EXCLUDED.rep_max",
    )
    .bind(11_i32)
    .bind("33000000-0000-0000-0000-000000000004")
    .execute(&db.pool)
    .await
    .expect("rep bounds update should succeed");

    let historical_reps = [6, 8, 10, 12, 14];
    for (index, reps) in historical_reps.into_iter().enumerate() {
        repository
            .create_workout(&NewWorkout {
                training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
                gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
                started_at: Some(format!("2026-03-2{index}T09:00:00Z")),
                completed_at: Some(format!("2026-03-2{index}T09:20:00Z")),
                current_exercise_position: None,
                exercises: vec![NewWorkoutExercise {
                    training_plan_exercise_id: "32000000-0000-0000-0000-000000000004".to_owned(),
                    position: 3,
                    selected_variant_id: Some("20000000-0000-0000-0000-000000000016".to_owned()),
                    selected_station_id: None,
                    selected_training_plan_exercise_variant_id: Some(
                        "33000000-0000-0000-0000-000000000004".to_owned(),
                    ),
                    load_input_mode: None,
                    set_tracking_mode: None,
                    skipped_at: None,
                    completed_at: None,
                    sets: vec![NewWorkoutSet {
                        set_index: 1,
                        set_side: "BILATERAL".to_owned(),
                        repetition_kind: None,
                        repetition_value: Some(reps),
                        load_display_value: None,
                        load_display_unit: "kg".to_owned(),
                        load_canonical_kg: None,
                        completed_at: Some(format!("2026-03-2{index}T09:10:00Z")),
                    }],
                }],
            })
            .await
            .expect("historical workout should create");
    }

    let created = repository
        .create_active_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-30T09:00:00Z".to_owned()),
            completed_at: None,
            current_exercise_position: Some(1),
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000004".to_owned(),
                position: 3,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000016".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000004".to_owned(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![],
            }],
        })
        .await
        .expect("active workout create should succeed");

    let nordic_curl = created
        .exercises
        .iter()
        .find(|exercise| exercise.position == 3)
        .expect("nordic curl exercise should exist");
    assert_eq!(nordic_curl.suggested_set.repetition_value, Some(14));
    assert_eq!(nordic_curl.suggested_set.load_value, 10.0);
}

// @verifies REQ-0283
#[tokio::test]
async fn stationless_history_uses_latest_reps_for_nordic_curl_suggestion() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    repository
        .create_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-01T09:00:00Z".to_owned()),
            completed_at: Some("2026-03-01T09:20:00Z".to_owned()),
            current_exercise_position: None,
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000004".to_owned(),
                position: 3,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000016".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000004".to_owned(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![NewWorkoutSet {
                    set_index: 1,
                    set_side: "BILATERAL".to_owned(),
                    repetition_kind: None,
                    repetition_value: Some(11),
                    load_display_value: None,
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: None,
                    completed_at: Some("2026-03-01T09:10:00Z".to_owned()),
                }],
            }],
        })
        .await
        .expect("stationless historical workout should create");

    let created = repository
        .create_active_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-02T09:00:00Z".to_owned()),
            completed_at: None,
            current_exercise_position: Some(1),
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000004".to_owned(),
                position: 3,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000016".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000004".to_owned(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![],
            }],
        })
        .await
        .expect("stationless active workout create should succeed");

    let nordic_curl = created
        .exercises
        .iter()
        .find(|exercise| exercise.position == 3)
        .expect("nordic curl exercise should exist");
    assert_eq!(nordic_curl.completed_sets, [] as [pumpbuddy_backend::domain::CompletedActiveWorkoutSet; 0]);
    assert_eq!(nordic_curl.suggested_set.repetition_value, Some(11));
    assert_eq!(nordic_curl.suggested_set.load_value, 10.0);
}

#[tokio::test]
async fn stationless_last_current_reuses_reps_when_next_set_is_suggested() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    let created = repository
        .create_active_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-03T09:00:00Z".to_owned()),
            completed_at: None,
            current_exercise_position: Some(1),
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000004".to_owned(),
                position: 3,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000016".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000004".to_owned(),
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
                    load_display_value: None,
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: None,
                    completed_at: Some("2026-03-03T09:05:00Z".to_owned()),
                }],
            }],
        })
        .await
        .expect("stationless active workout create should succeed");

    let nordic_curl = created
        .exercises
        .iter()
        .find(|exercise| exercise.position == 3)
        .expect("nordic curl exercise should exist");
    assert_eq!(nordic_curl.completed_sets.len(), 1);
    assert_eq!(nordic_curl.suggested_set.repetition_value, Some(9));
    assert_eq!(nordic_curl.suggested_set.load_value, 10.0);
}

// @verifies REQ-0283
// @verifies REQ-0283
#[tokio::test]
async fn stationless_prior_set_lookup_ignores_other_plan_versions() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    let cross_version = repository
        .create_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-01T09:00:00Z".to_owned()),
            completed_at: Some("2026-03-01T09:20:00Z".to_owned()),
            current_exercise_position: None,
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000004".to_owned(),
                position: 3,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000016".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000004".to_owned(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![NewWorkoutSet {
                    set_index: 1,
                    set_side: "BILATERAL".to_owned(),
                    repetition_kind: None,
                    repetition_value: Some(30),
                    load_display_value: None,
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: None,
                    completed_at: Some("2026-03-01T09:10:00Z".to_owned()),
                }],
            }],
        })
        .await
        .expect("cross-version workout should create");

    sqlx::query(
        "UPDATE workouts
         SET training_plan_version_id = $1::uuid
         WHERE id = $2::uuid",
    )
    .bind("31000000-0000-0000-0000-000000000002")
    .bind(&cross_version.id)
    .execute(&db.pool)
    .await
    .expect("training_plan_version update should succeed");

    repository
        .create_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-02T09:00:00Z".to_owned()),
            completed_at: Some("2026-03-02T09:20:00Z".to_owned()),
            current_exercise_position: None,
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000004".to_owned(),
                position: 3,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000016".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000004".to_owned(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![NewWorkoutSet {
                    set_index: 1,
                    set_side: "BILATERAL".to_owned(),
                    repetition_kind: None,
                    repetition_value: Some(11),
                    load_display_value: None,
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: None,
                    completed_at: Some("2026-03-02T09:10:00Z".to_owned()),
                }],
            }],
        })
        .await
        .expect("same-version workout should create");

    let created = repository
        .create_active_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-03T09:00:00Z".to_owned()),
            completed_at: None,
            current_exercise_position: Some(1),
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000004".to_owned(),
                position: 3,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000016".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000004".to_owned(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![],
            }],
        })
        .await
        .expect("active workout create should succeed");

    let nordic_curl = created
        .exercises
        .iter()
        .find(|exercise| exercise.position == 3)
        .expect("nordic curl exercise should exist");
    assert_eq!(nordic_curl.suggested_set.repetition_value, Some(11));
}

// @verifies REQ-0283
#[tokio::test]
async fn stationless_secs_prior_set_uses_latest_matching_completed_value() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    repository
        .create_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-04T09:00:00Z".to_owned()),
            completed_at: Some("2026-03-04T09:20:00Z".to_owned()),
            current_exercise_position: None,
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000005".to_owned(),
                position: 6,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000004".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000005".to_owned(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![NewWorkoutSet {
                    set_index: 1,
                    set_side: "BILATERAL".to_owned(),
                    repetition_kind: None,
                    repetition_value: Some(75),
                    load_display_value: None,
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: None,
                    completed_at: Some("2026-03-04T09:10:00Z".to_owned()),
                }],
            }],
        })
        .await
        .expect("stationless secs history should create");

    let created = repository
        .create_active_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-05T09:00:00Z".to_owned()),
            completed_at: None,
            current_exercise_position: Some(6),
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000005".to_owned(),
                position: 6,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000004".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000005".to_owned(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![],
            }],
        })
        .await
        .expect("active workout create should succeed");

    let plank = created
        .exercises
        .iter()
        .find(|exercise| exercise.position == 6)
        .expect("plank exercise should exist");
    assert_eq!(plank.suggested_set.repetition_value, Some(75));
}

// @verifies REQ-0283
#[tokio::test]
async fn stationless_secs_second_set_uses_latest_matching_completed_value() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    repository
        .create_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-04T09:00:00Z".to_owned()),
            completed_at: Some("2026-03-04T09:20:00Z".to_owned()),
            current_exercise_position: None,
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000005".to_owned(),
                position: 6,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000004".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000005".to_owned(),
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
                        repetition_value: Some(60),
                        load_display_value: None,
                        load_display_unit: "kg".to_owned(),
                        load_canonical_kg: None,
                        completed_at: Some("2026-03-04T09:10:00Z".to_owned()),
                    },
                    NewWorkoutSet {
                        set_index: 2,
                        set_side: "BILATERAL".to_owned(),
                        repetition_kind: None,
                        repetition_value: Some(50),
                        load_display_value: None,
                        load_display_unit: "kg".to_owned(),
                        load_canonical_kg: None,
                        completed_at: Some("2026-03-04T09:12:00Z".to_owned()),
                    },
                    NewWorkoutSet {
                        set_index: 3,
                        set_side: "BILATERAL".to_owned(),
                        repetition_kind: None,
                        repetition_value: Some(40),
                        load_display_value: None,
                        load_display_unit: "kg".to_owned(),
                        load_canonical_kg: None,
                        completed_at: Some("2026-03-04T09:14:00Z".to_owned()),
                    },
                ],
            }],
        })
        .await
        .expect("stationless secs history should create");

    let created = repository
        .create_active_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-05T09:00:00Z".to_owned()),
            completed_at: None,
            current_exercise_position: Some(6),
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000005".to_owned(),
                position: 6,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000004".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000005".to_owned(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![NewWorkoutSet {
                    set_index: 1,
                    set_side: "BILATERAL".to_owned(),
                    repetition_kind: None,
                    repetition_value: Some(62),
                    load_display_value: None,
                    load_display_unit: "kg".to_owned(),
                    load_canonical_kg: None,
                    completed_at: Some("2026-03-05T09:10:00Z".to_owned()),
                }],
            }],
        })
        .await
        .expect("active workout create should succeed");

    let plank = created
        .exercises
        .iter()
        .find(|exercise| exercise.position == 6)
        .expect("plank exercise should exist");
    assert_eq!(plank.suggested_set.set_index, 2);
    assert_eq!(plank.suggested_set.repetition_value, Some(50));
}

#[tokio::test]
async fn secs_variant_suggestion_omits_repetition_value() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    let created = repository
        .create_active_workout(&NewWorkout {
            training_plan_id: "30000000-0000-0000-0000-000000000001".to_owned(),
            gym_id: Some("50000000-0000-0000-0000-000000000001".to_owned()),
            started_at: Some("2026-03-04T09:00:00Z".to_owned()),
            completed_at: None,
            current_exercise_position: Some(6),
            exercises: vec![NewWorkoutExercise {
                training_plan_exercise_id: "32000000-0000-0000-0000-000000000005".to_owned(),
                position: 6,
                selected_variant_id: Some("20000000-0000-0000-0000-000000000004".to_owned()),
                selected_station_id: None,
                selected_training_plan_exercise_variant_id: Some(
                    "33000000-0000-0000-0000-000000000005".to_owned(),
                ),
                load_input_mode: None,
                set_tracking_mode: None,
                skipped_at: None,
                completed_at: None,
                sets: vec![],
            }],
        })
        .await
        .expect("active workout create should succeed for secs variant");

    let plank = created
        .exercises
        .iter()
        .find(|exercise| exercise.position == 6)
        .expect("plank exercise should exist");
    assert_eq!(plank.completed_sets, [] as [pumpbuddy_backend::domain::CompletedActiveWorkoutSet; 0]);
    assert_eq!(plank.suggested_set.repetition_value, None);
    assert_eq!(plank.suggested_set.load_value, 10.0);
}
