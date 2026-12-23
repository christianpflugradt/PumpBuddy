use super::*;

const LEVEL_PLAN_ID: &str = "30000000-0000-0000-0000-000000000001";
const LEVEL_GYM_ID: &str = "50000000-0000-0000-0000-000000000001";
pub(super) const BARBELL_RACK_ID: &str = "50000000-0000-0000-0000-000000000001";
const DUMBBELL_RACK_ID: &str = "50000000-0000-0000-0000-000000000002";

#[derive(Clone, Copy)]
pub(super) struct LevelExercise {
    training_plan_id: &'static str,
    training_plan_exercise_id: &'static str,
    option_id: &'static str,
    variant_id: &'static str,
    position: i32,
}

pub(super) const BENCH: LevelExercise = LevelExercise {
    training_plan_id: "30000000-0000-0000-0000-000000000002",
    training_plan_exercise_id: "32000000-0000-0000-0000-000000000007",
    option_id: "33000000-0000-0000-0000-000000000008",
    variant_id: "20000000-0000-0000-0000-00000000000e",
    position: 1,
};
const NORDIC_CURL: LevelExercise = LevelExercise {
    training_plan_id: LEVEL_PLAN_ID,
    training_plan_exercise_id: "32000000-0000-0000-0000-000000000004",
    option_id: "33000000-0000-0000-0000-000000000004",
    variant_id: "20000000-0000-0000-0000-000000000016",
    position: 3,
};
const PLANK: LevelExercise = LevelExercise {
    training_plan_id: LEVEL_PLAN_ID,
    training_plan_exercise_id: "32000000-0000-0000-0000-000000000005",
    option_id: "33000000-0000-0000-0000-000000000005",
    variant_id: "20000000-0000-0000-0000-000000000004",
    position: 6,
};

fn level_set(set_index: i32, load: Option<f64>, reps: i32, completed_at: &str) -> NewWorkoutSet {
    NewWorkoutSet {
        set_index,
        set_side: "BILATERAL".to_owned(),
        repetition_kind: None,
        repetition_value: Some(reps),
        load_display_value: load,
        load_display_unit: "kg".to_owned(),
        load_canonical_kg: load,
        completed_at: Some(completed_at.to_owned()),
        suggestion: None,
    }
}

fn level_workout(
    exercise: LevelExercise,
    station_id: Option<&str>,
    started_at: &str,
    completed_at: Option<&str>,
    sets: Vec<NewWorkoutSet>,
) -> NewWorkout {
    NewWorkout {
        training_plan_id: exercise.training_plan_id.to_owned(),
        gym_id: Some(LEVEL_GYM_ID.to_owned()),
        started_at: Some(started_at.to_owned()),
        completed_at: completed_at.map(str::to_owned),
        current_exercise_position: completed_at.is_none().then_some(exercise.position),
        exercises: vec![NewWorkoutExercise {
            training_plan_exercise_id: exercise.training_plan_exercise_id.to_owned(),
            position: exercise.position,
            selected_variant_id: Some(exercise.variant_id.to_owned()),
            selected_station_id: station_id.map(str::to_owned),
            selected_training_plan_exercise_variant_id: Some(exercise.option_id.to_owned()),
            load_input_mode: None,
            set_tracking_mode: None,
            skipped_at: None,
            completed_at: None,
            sets,
        }],
    }
}

pub(super) async fn record_level_session(
    repository: &DomainRepository,
    exercise: LevelExercise,
    station_id: Option<&str>,
    day: &str,
    sets: &[(Option<f64>, i32)],
) {
    let set_time = format!("{day}T09:10:00Z");
    let sets = (1..)
        .zip(sets)
        .map(|(set_index, (load, reps))| level_set(set_index, *load, *reps, &set_time))
        .collect();
    repository
        .create_workout(&level_workout(
            exercise,
            station_id,
            &format!("{day}T09:00:00Z"),
            Some(&format!("{day}T09:30:00Z")),
            sets,
        ))
        .await
        .expect("history workout should create");
}

async fn set_level_rep_range(pool: &sqlx::PgPool, option_id: &str, rep_min: i32, rep_max: i32) {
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
    .bind(rep_min)
    .bind(rep_max)
    .bind(option_id)
    .execute(pool)
    .await
    .expect("rep bounds update should succeed");
}

async fn suggest_after_sets(
    repository: &DomainRepository,
    exercise: LevelExercise,
    station_id: Option<&str>,
    started_at: &str,
    sets: Vec<NewWorkoutSet>,
) -> pumpbuddy_backend::domain::ActiveWorkoutSet {
    let created = repository
        .create_active_workout(&level_workout(exercise, station_id, started_at, None, sets))
        .await
        .expect("active workout should create");
    let suggestion = created
        .exercises
        .iter()
        .find(|candidate| candidate.position == exercise.position)
        .expect("exercise should exist")
        .suggested_set
        .clone();
    repository
        .cancel_active_workout(&created.id)
        .await
        .expect("active workout should cancel");
    suggestion
}

async fn suggest_level_sets(
    repository: &DomainRepository,
    exercise: LevelExercise,
    station_id: Option<&str>,
    started_at: &str,
    completed_sets: usize,
) -> Vec<(Option<f64>, Option<i32>)> {
    let mut suggestions: Vec<(Option<f64>, Option<i32>)> = Vec::new();
    for done in 0..=completed_sets {
        let sets = (1..)
            .zip(&suggestions)
            .map(|(set_index, (load, reps))| {
                level_set(set_index, *load, reps.unwrap_or(5), started_at)
            })
            .collect();
        let suggestion =
            suggest_after_sets(repository, exercise, station_id, started_at, sets).await;
        assert_eq!(suggestion.set_index, i32::try_from(done).unwrap() + 1);
        suggestions.push((suggestion.load_value, suggestion.repetition_value));
    }
    suggestions
}

async fn suggest_bench_sets(
    repository: &DomainRepository,
    started_at: &str,
    completed_sets: usize,
) -> Vec<(Option<f64>, Option<i32>)> {
    suggest_level_sets(
        repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        started_at,
        completed_sets,
    )
    .await
}

// @verifies REQ-1176
#[tokio::test]
async fn history_at_another_station_of_the_same_variant_is_ignored() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;
    record_level_session(
        &repository,
        BENCH,
        Some(DUMBBELL_RACK_ID),
        "2026-03-10",
        &[(Some(30.0), 9)],
    )
    .await;

    let suggestion = suggest_after_sets(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        "2026-03-12T09:00:00Z",
        Vec::new(),
    )
    .await;

    assert_eq!(
        (suggestion.load_value, suggestion.repetition_value),
        (Some(20.0), Some(10))
    );
    assert_eq!(
        suggestion.basis,
        pumpbuddy_backend::domain::SuggestionBasis::None
    );
}

// @verifies REQ-1177
// @verifies REQ-0280
#[tokio::test]
async fn first_use_suggests_the_profile_start_load_with_ten_repetitions() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    let suggestions = suggest_bench_sets(&repository, "2026-03-12T09:00:00Z", 1).await;

    assert_eq!(
        suggestions,
        [(Some(20.0), Some(10)), (Some(20.0), Some(10))]
    );
}

// @verifies REQ-1177
#[tokio::test]
async fn first_use_of_a_timed_stationless_option_suggests_neither_load_nor_seconds() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    let suggestions = suggest_level_sets(&repository, PLANK, None, "2026-03-12T09:00:00Z", 0).await;

    assert_eq!(suggestions, [(None, None)]);
}

async fn record_free_mode_workout(repository: &DomainRepository, day: &str) {
    let mut workout = level_workout(
        NORDIC_CURL,
        None,
        &format!("{day}T09:00:00Z"),
        Some(&format!("{day}T09:30:00Z")),
        Vec::new(),
    );
    workout.gym_id = None;
    repository
        .create_workout(&workout)
        .await
        .expect("free mode workout should create");
}

async fn suggest_first_set(
    repository: &DomainRepository,
    station_id: &str,
    started_at: &str,
) -> (Option<f64>, Option<i32>) {
    suggest_level_sets(repository, BENCH, Some(station_id), started_at, 0).await[0]
}

// @verifies REQ-1208
// @verifies REQ-1178
// @verifies REQ-1174
#[tokio::test]
async fn workouts_without_the_exercise_keep_its_load_from_turning_into_a_break() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;
    record_level_session(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        "2026-01-05",
        &[(Some(40.0), 9)],
    )
    .await;
    record_free_mode_workout(&repository, "2026-01-25").await;
    record_free_mode_workout(&repository, "2026-02-15").await;

    assert_eq!(
        suggest_first_set(&repository, BARBELL_RACK_ID, "2026-03-12T09:00:00Z").await,
        (Some(40.0), Some(9))
    );
}

// @verifies REQ-1208
// @verifies REQ-1174
#[tokio::test]
async fn a_training_break_lowers_every_exercise_until_it_is_done_again() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;
    set_level_rep_range(&db.pool, BENCH.option_id, 6, 12).await;
    for (station, day, load, reps) in [
        (BARBELL_RACK_ID, "2026-01-05", 40.0, 9),
        (DUMBBELL_RACK_ID, "2026-01-06", 30.0, 8),
    ] {
        let sets = [(Some(load), reps)];
        record_level_session(&repository, BENCH, Some(station), day, &sets).await;
    }

    assert_eq!(
        suggest_first_set(&repository, BARBELL_RACK_ID, "2026-03-12T09:00:00Z").await,
        (Some(37.5), Some(9))
    );
    record_level_session(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        "2026-03-12",
        &[(Some(37.5), 9)],
    )
    .await;

    assert_eq!(
        suggest_first_set(&repository, DUMBBELL_RACK_ID, "2026-03-14T09:00:00Z").await,
        (Some(27.5), Some(8))
    );
    assert_eq!(
        suggest_first_set(&repository, BARBELL_RACK_ID, "2026-03-14T09:00:00Z").await,
        (Some(37.5), Some(10))
    );
}

async fn stored_suggestion(
    pool: &sqlx::PgPool,
    workout_id: &str,
) -> (Option<f64>, Option<i32>, Option<String>, Option<String>) {
    sqlx::query_as(
        "SELECT ws.suggested_load_canonical_kg::double precision, ws.suggested_repetition_value,
                ws.suggestion_basis, ws.suggestion_progression_action
         FROM workout_sets ws
         JOIN workout_exercises we ON we.id = ws.workout_exercise_id
         WHERE we.workout_id = $1::uuid",
    )
    .bind(workout_id)
    .fetch_one(pool)
    .await
    .expect("recorded set should be readable")
}

// @verifies REQ-1209
#[tokio::test]
async fn a_later_change_of_a_recorded_set_keeps_its_suggestion() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;
    let started_at = "2026-03-12T09:00:00Z";
    let mut recorded = level_set(1, Some(40.0), 9, started_at);
    recorded.suggestion = Some(ActiveWorkoutSet {
        set_index: 1,
        set_side: "BILATERAL".to_owned(),
        load_value: Some(42.5),
        repetition_value: Some(8),
        basis: SuggestionBasis::Adapted,
        progression_outcome: Some(ProgressionOutcome::RaiseLoad),
    });
    let mut workout = level_workout(
        BENCH,
        Some(BARBELL_RACK_ID),
        started_at,
        None,
        vec![recorded],
    );
    let created = repository
        .create_active_workout(&workout)
        .await
        .expect("active workout should create");

    workout.exercises[0].sets = vec![level_set(1, Some(37.5), 12, started_at)];
    repository
        .update_active_workout(&created.id, &workout)
        .await
        .expect("active workout should update");

    assert_eq!(
        stored_suggestion(&db.pool, &created.id).await,
        (
            Some(42.5),
            Some(8),
            Some("ADAPTED".to_owned()),
            Some("RAISE_LOAD".to_owned())
        )
    );
}

async fn record_declined_raise(repository: &DomainRepository, day: &str) {
    let completed_at = format!("{day}T09:30:00Z");
    let sets = (1..=3)
        .map(|set_index| level_set(set_index, Some(40.0), 12, &completed_at))
        .collect();
    let mut workout = level_workout(
        BENCH,
        Some(BARBELL_RACK_ID),
        &format!("{day}T09:00:00Z"),
        Some(&completed_at),
        sets,
    );
    workout.exercises[0].sets[0].suggestion = Some(ActiveWorkoutSet {
        set_index: 1,
        set_side: "BILATERAL".to_owned(),
        load_value: Some(42.5),
        repetition_value: Some(9),
        basis: SuggestionBasis::Progression,
        progression_outcome: Some(ProgressionOutcome::RaiseLoad),
    });
    repository
        .create_workout(&workout)
        .await
        .expect("declined workout should create");
}

// @verifies REQ-1210
// @verifies REQ-1174
#[tokio::test]
async fn a_declined_raise_is_suggested_again_after_two_sessions_at_the_criterion() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;
    set_level_rep_range(&db.pool, BENCH.option_id, 8, 12).await;
    let sets = [(Some(40.0), 12), (Some(40.0), 12), (Some(40.0), 12)];
    record_level_session(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        "2026-03-03",
        &sets,
    )
    .await;
    record_declined_raise(&repository, "2026-03-07").await;

    assert_eq!(
        suggest_first_set(&repository, BARBELL_RACK_ID, "2026-03-09T09:00:00Z").await,
        (Some(40.0), Some(12))
    );
    record_level_session(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        "2026-03-10",
        &sets,
    )
    .await;
    assert_eq!(
        suggest_first_set(&repository, BARBELL_RACK_ID, "2026-03-12T09:00:00Z")
            .await
            .0,
        Some(42.5)
    );
}

// @verifies REQ-1178
#[tokio::test]
async fn one_earlier_session_is_repeated_set_by_set() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;
    set_level_rep_range(&db.pool, BENCH.option_id, 6, 12).await;
    record_level_session(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        "2026-03-10",
        &[(Some(40.0), 12), (Some(40.0), 10), (Some(37.5), 9)],
    )
    .await;

    let suggestions = suggest_bench_sets(&repository, "2026-03-12T09:00:00Z", 3).await;

    assert_eq!(
        suggestions,
        [
            (Some(40.0), Some(12)),
            (Some(40.0), Some(10)),
            (Some(40.0), Some(9)),
            (Some(40.0), Some(8)),
        ]
    );
}

// @verifies REQ-1178
// @verifies REQ-1179
// @verifies REQ-1193
// @verifies REQ-1194
// @verifies REQ-1200
// @verifies REQ-1208
#[tokio::test]
async fn progression_uses_default_and_stored_suggestion_preferences() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;
    set_level_rep_range(&db.pool, BENCH.option_id, 6, 12).await;
    record_level_session(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        "2026-03-07",
        &[(Some(40.0), 11), (Some(40.0), 10), (Some(40.0), 10)],
    )
    .await;
    record_level_session(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        "2026-03-10",
        &[(Some(40.0), 12), (Some(40.0), 11), (Some(40.0), 10)],
    )
    .await;

    let progression = suggest_bench_sets(&repository, "2026-04-07T09:30:00Z", 0).await;
    let after_gap = suggest_bench_sets(&repository, "2026-04-07T09:30:01Z", 0).await;

    assert_eq!(progression, [(Some(42.5), Some(9))]);
    assert_eq!(after_gap, [(Some(37.5), Some(12))]);

    for (gap, expected_basis, expected_load) in [
        (
            "28",
            pumpbuddy_backend::domain::SuggestionBasis::Progression,
            40.0,
        ),
        (
            "27",
            pumpbuddy_backend::domain::SuggestionBasis::Repeat,
            37.5,
        ),
    ] {
        sqlx::query(
            "INSERT INTO user_preferences (user_id, preference_key, preference_value)
             VALUES ($1::uuid, 'set_drop_percent', '0'), ($1::uuid, 'progression_gap_days', $2)
             ON CONFLICT (user_id, preference_key)
             DO UPDATE SET preference_value = EXCLUDED.preference_value",
        )
        .bind(DEV_USER_ID)
        .bind(gap)
        .execute(&db.pool)
        .await
        .expect("suggestion preferences should persist");

        let suggestion = suggest_after_sets(
            &repository,
            BENCH,
            Some(BARBELL_RACK_ID),
            "2026-04-07T09:30:00Z",
            Vec::new(),
        )
        .await;
        assert_eq!(suggestion.basis, expected_basis);
        assert_eq!(suggestion.load_value, Some(expected_load));
        assert_eq!(suggestion.repetition_value, Some(12));
    }

    sqlx::query(
        "UPDATE training_plan_exercise_guidance
         SET set_drop_percent = 10
         WHERE training_plan_id = $1::uuid
           AND exercise_id = (SELECT exercise_id FROM training_plan_exercises WHERE id = $2::uuid)",
    )
    .bind(BENCH.training_plan_id)
    .bind(BENCH.training_plan_exercise_id)
    .execute(&db.pool)
    .await
    .expect("exercise set drop should persist");
    let overridden = suggest_bench_sets(&repository, "2026-04-06T09:30:00Z", 0).await;
    assert_eq!(overridden, [(Some(42.5), Some(9))]);
}

// @verifies REQ-1179
#[tokio::test]
async fn a_stationless_option_progresses_repetitions_without_a_load() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;
    set_level_rep_range(&db.pool, NORDIC_CURL.option_id, 8, 12).await;
    for day in ["2026-03-07", "2026-03-10"] {
        record_level_session(&repository, NORDIC_CURL, None, day, &[(None, 9), (None, 8)]).await;
    }

    let suggestions =
        suggest_level_sets(&repository, NORDIC_CURL, None, "2026-03-12T09:00:00Z", 1).await;

    assert_eq!(suggestions, [(None, Some(10)), (None, Some(9))]);
}

// @verifies REQ-1205
#[tokio::test]
async fn a_timed_exercise_progresses_by_five_seconds() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;
    set_level_rep_range(&db.pool, PLANK.option_id, 30, 90).await;
    record_level_session(
        &repository,
        PLANK,
        None,
        "2026-03-07",
        &[(None, 60), (None, 50)],
    )
    .await;
    record_level_session(
        &repository,
        PLANK,
        None,
        "2026-03-10",
        &[(None, 75), (None, 60)],
    )
    .await;

    let suggestions = suggest_level_sets(&repository, PLANK, None, "2026-03-12T09:00:00Z", 1).await;

    assert_eq!(suggestions, [(None, Some(80)), (None, Some(65))]);
}

// @verifies REQ-1180
// @verifies REQ-1181
// @verifies REQ-1182
#[tokio::test]
async fn the_suggestion_follows_a_deviating_set_of_the_running_workout() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;
    set_level_rep_range(&db.pool, BENCH.option_id, 6, 12).await;
    record_level_session(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        "2026-03-10",
        &[(Some(40.0), 12), (Some(40.0), 11), (Some(40.0), 10)],
    )
    .await;
    let started_at = "2026-03-12T09:00:00Z";

    let as_planned = suggest_after_sets(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        started_at,
        vec![level_set(1, Some(40.0), 12, started_at)],
    )
    .await;
    let after_deviation = suggest_after_sets(
        &repository,
        BENCH,
        Some(BARBELL_RACK_ID),
        started_at,
        vec![level_set(1, Some(37.5), 9, started_at)],
    )
    .await;

    assert_eq!(
        (as_planned.load_value, as_planned.repetition_value),
        (Some(40.0), Some(11))
    );
    assert_eq!(
        (after_deviation.load_value, after_deviation.repetition_value),
        (Some(37.5), Some(8))
    );
}
