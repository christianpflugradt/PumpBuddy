use super::*;

const SHARE_WORKOUT_ID: &str = "41000000-0000-0000-0000-000000009930";

async fn insert_share_workout(pool: &sqlx::PgPool, started_at: Option<&str>, completed: bool) {
    sqlx::query(
        "INSERT INTO workouts (id, training_plan_version_id, gym_id, user_id, started_at, completed_at)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz,
                 CASE WHEN $6 THEN '2026-02-02T09:30:00Z'::timestamptz END)",
    )
    .bind(SHARE_WORKOUT_ID)
    .bind("31000000-0000-0000-0000-000000000001")
    .bind("50000000-0000-0000-0000-000000000001")
    .bind(DEV_USER_ID)
    .bind(started_at)
    .bind(completed)
    .execute(pool)
    .await
    .expect("workout should insert");
}

// @verifies REQ-1135
#[tokio::test]
async fn strava_share_claim_is_atomic_and_idempotent_per_workout() {
    use pumpbuddy_backend::persistence::{
        StravaShareClaim, StravaShareRepository, StravaShareStatus,
    };

    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    insert_share_workout(&db.pool, Some("2026-02-02T09:00:00Z"), true).await;
    let repository = DomainRepository::new(db.pool.clone());

    let attempts = (0..8).map(|_| {
        let repository = repository.clone();
        tokio::spawn(async move {
            repository
                .claim_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID, 300)
                .await
                .expect("claim")
        })
    });
    let mut claimed = 0;
    for attempt in attempts {
        if attempt.await.expect("task") == StravaShareClaim::Claimed {
            claimed += 1;
        }
    }
    assert_eq!(claimed, 1, "exactly one concurrent caller owns the share");
    let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM strava_shares")
        .fetch_one(&db.pool)
        .await
        .expect("count");
    assert_eq!(rows, 1);

    repository
        .mark_strava_share_shared(SHARE_WORKOUT_ID, 9_876_543_210)
        .await
        .expect("shared");
    let StravaShareClaim::Existing(existing) = repository
        .claim_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID, 300)
        .await
        .expect("claim")
    else {
        panic!("a shared workout must not be claimed again");
    };
    assert_eq!(existing.status, StravaShareStatus::Shared);
    assert_eq!(existing.strava_activity_id, Some(9_876_543_210));
}

// @verifies REQ-1135
#[tokio::test]
async fn strava_share_failed_and_stale_pending_rows_can_be_claimed_again() {
    use pumpbuddy_backend::persistence::{
        StravaShareClaim, StravaShareRepository, StravaShareStatus,
    };

    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    insert_share_workout(&db.pool, Some("2026-02-02T09:00:00Z"), true).await;
    let repository = DomainRepository::new(db.pool.clone());

    repository
        .claim_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID, 300)
        .await
        .expect("claim");
    repository
        .mark_strava_share_failed(SHARE_WORKOUT_ID, "RATE_LIMITED")
        .await
        .expect("failed");
    let failed = repository
        .fetch_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID)
        .await
        .expect("fetch")
        .expect("row");
    assert_eq!(failed.status, StravaShareStatus::Failed);
    assert_eq!(failed.error_code.as_deref(), Some("RATE_LIMITED"));

    assert_eq!(
        repository
            .claim_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID, 300)
            .await
            .expect("claim"),
        StravaShareClaim::Claimed
    );
    let retried = repository
        .fetch_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID)
        .await
        .expect("fetch")
        .expect("row");
    assert_eq!(retried.status, StravaShareStatus::Pending);
    assert_eq!(retried.error_code, None);

    assert!(matches!(
        repository
            .claim_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID, 300)
            .await
            .expect("claim"),
        StravaShareClaim::Existing(_)
    ));
    sqlx::query("UPDATE strava_shares SET attempted_at = NOW() - INTERVAL '10 minutes'")
        .execute(&db.pool)
        .await
        .expect("age the attempt");
    assert_eq!(
        repository
            .claim_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID, 300)
            .await
            .expect("claim"),
        StravaShareClaim::Claimed
    );
}

// @verifies REQ-1135
#[tokio::test]
async fn strava_share_belongs_to_its_workout_and_goes_with_it() {
    use pumpbuddy_backend::persistence::StravaShareRepository;

    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    insert_share_workout(&db.pool, Some("2026-02-02T09:00:00Z"), true).await;
    let repository = DomainRepository::new(db.pool.clone());

    assert!(
        repository
            .claim_strava_share(SHARE_WORKOUT_ID, USER_B_ID, 300)
            .await
            .is_err(),
        "another user's workout cannot be claimed"
    );
    repository
        .claim_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID, 300)
        .await
        .expect("claim");
    assert!(
        sqlx::query("UPDATE strava_shares SET status = 'BOGUS'")
            .execute(&db.pool)
            .await
            .is_err(),
        "the status is constrained"
    );

    sqlx::query("DELETE FROM workouts WHERE id = $1::uuid")
        .bind(SHARE_WORKOUT_ID)
        .execute(&db.pool)
        .await
        .expect("workout delete");
    let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM strava_shares")
        .fetch_one(&db.pool)
        .await
        .expect("count");
    assert_eq!(rows, 0);
}

// @verifies REQ-1132
#[tokio::test]
async fn strava_share_source_applies_the_utc_offset_and_reports_missing_start() {
    use pumpbuddy_backend::persistence::StravaShareRepository;

    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    insert_share_workout(&db.pool, Some("2026-02-02T09:00:00Z"), true).await;
    let repository = DomainRepository::new(db.pool.clone());

    let source = repository
        .fetch_strava_share_source(SHARE_WORKOUT_ID, DEV_USER_ID, 120)
        .await
        .expect("source")
        .expect("workout");
    assert!(source.completed);
    assert_eq!(
        source.start_date_local.as_deref(),
        Some("2026-02-02T11:00:00Z")
    );
    assert_eq!(source.elapsed_seconds, Some(1_800));
    let behind = repository
        .fetch_strava_share_source(SHARE_WORKOUT_ID, DEV_USER_ID, -330)
        .await
        .expect("source")
        .expect("workout");
    assert_eq!(
        behind.start_date_local.as_deref(),
        Some("2026-02-02T03:30:00Z")
    );
    assert!(
        repository
            .fetch_strava_share_source(SHARE_WORKOUT_ID, USER_B_ID, 0)
            .await
            .expect("source")
            .is_none()
    );

    sqlx::query("UPDATE workouts SET started_at = NULL")
        .execute(&db.pool)
        .await
        .expect("clear start");
    let unstarted = repository
        .fetch_strava_share_source(SHARE_WORKOUT_ID, DEV_USER_ID, 0)
        .await
        .expect("source")
        .expect("workout");
    assert_eq!(unstarted.start_date_local, None);
    assert_eq!(unstarted.elapsed_seconds, None);
}

// @verifies REQ-1142
#[tokio::test]
async fn strava_share_source_reports_whether_the_load_is_entered_per_side() {
    use pumpbuddy_backend::persistence::StravaShareRepository;

    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    insert_share_workout(&db.pool, Some("2026-02-02T09:00:00Z"), true).await;
    for (id, position, plan_exercise, variant) in [
        (
            "42000000-0000-0000-0000-000000009931",
            1,
            "32000000-0000-0000-0000-000000000001",
            "20000000-0000-0000-0000-000000000001",
        ),
        (
            "42000000-0000-0000-0000-000000009932",
            2,
            "32000000-0000-0000-0000-000000000002",
            "20000000-0000-0000-0000-000000000002",
        ),
    ] {
        sqlx::query(
            "INSERT INTO workout_exercises
                 (id, workout_id, training_plan_exercise_id, user_id, position, selected_variant_id)
             VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::uuid)",
        )
        .bind(id)
        .bind(SHARE_WORKOUT_ID)
        .bind(plan_exercise)
        .bind(DEV_USER_ID)
        .bind(position)
        .bind(variant)
        .execute(&db.pool)
        .await
        .expect("workout exercise should insert");
    }
    let repository = DomainRepository::new(db.pool.clone());

    let source = repository
        .fetch_strava_share_source(SHARE_WORKOUT_ID, DEV_USER_ID, 0)
        .await
        .expect("source")
        .expect("workout");

    let per_side: Vec<(&str, bool)> = source
        .exercises
        .iter()
        .map(|exercise| (exercise.name.as_str(), exercise.per_side_load))
        .collect();
    assert_eq!(
        per_side,
        vec![("Deadlift", false), ("Bulgarian Split Squat", true),]
    );
}

// @verifies REQ-1156
#[tokio::test]
async fn strava_share_keeps_its_upload_until_a_retry_claims_it_again() {
    use pumpbuddy_backend::persistence::{
        StravaShareClaim, StravaShareRepository, StravaShareStatus,
    };

    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    insert_share_workout(&db.pool, Some("2026-02-02T09:00:00Z"), true).await;
    let repository = DomainRepository::new(db.pool.clone());
    repository
        .claim_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID, 300)
        .await
        .expect("claim");
    repository
        .mark_strava_share_uploading(SHARE_WORKOUT_ID, 1_234_567)
        .await
        .expect("uploading");

    let StravaShareClaim::Existing(pending) = repository
        .claim_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID, 300)
        .await
        .expect("claim")
    else {
        panic!("a pending share must not be claimed again");
    };
    assert_eq!(pending.status, StravaShareStatus::Pending);
    assert_eq!(pending.upload_id, Some(1_234_567));

    repository
        .mark_strava_share_failed(SHARE_WORKOUT_ID, "UNAVAILABLE")
        .await
        .expect("failed");
    assert_eq!(
        repository
            .claim_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID, 300)
            .await
            .expect("claim"),
        StravaShareClaim::Claimed
    );
    let reclaimed = repository
        .fetch_strava_share(SHARE_WORKOUT_ID, DEV_USER_ID)
        .await
        .expect("fetch")
        .expect("row");
    assert_eq!(
        reclaimed.upload_id, None,
        "a new attempt starts without an upload"
    );
}

// @verifies REQ-1154
#[tokio::test]
async fn strava_share_source_carries_the_inputs_of_the_upload() {
    use pumpbuddy_backend::persistence::StravaShareRepository;

    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    insert_share_workout(&db.pool, Some("2026-02-02T09:00:00Z"), true).await;
    sqlx::query(
        "INSERT INTO workout_exercises (id, workout_id, training_plan_exercise_id, user_id, position, selected_variant_id)
         VALUES ('42000000-0000-0000-0000-000000009930', $1::uuid, '32000000-0000-0000-0000-000000000001', $2::uuid, 1,
                 '20000000-0000-0000-0000-000000000001')",
    )
    .bind(SHARE_WORKOUT_ID)
    .bind(DEV_USER_ID)
    .execute(&db.pool)
    .await
    .expect("exercise");
    sqlx::query(
        "INSERT INTO workout_sets (workout_exercise_id, user_id, set_index, set_side, repetition_value,
                                   load_display_value, load_display_unit, load_canonical_kg, completed_at)
         VALUES ('42000000-0000-0000-0000-000000009930', $1::uuid, 1, 'BILATERAL', 5, 220.46, 'lbs', 100.000,
                 '2026-02-02T09:10:00Z')",
    )
    .bind(DEV_USER_ID)
    .execute(&db.pool)
    .await
    .expect("set");
    sqlx::query(
        "INSERT INTO strava_exercise_mappings (user_id, exercise_variant_id, exercise_type)
         VALUES ($1::uuid, '20000000-0000-0000-0000-000000000001', 'BARBELL_DEADLIFT')",
    )
    .bind(DEV_USER_ID)
    .execute(&db.pool)
    .await
    .expect("mapping");

    let source = DomainRepository::new(db.pool.clone())
        .fetch_strava_share_source(SHARE_WORKOUT_ID, DEV_USER_ID, 120)
        .await
        .expect("source")
        .expect("workout");

    assert_eq!(
        source.start_time_utc.as_deref(),
        Some("2026-02-02T09:00:00Z")
    );
    let exercise = &source.exercises[0];
    assert_eq!(exercise.exercise_manual_type, None);
    assert_eq!(
        exercise.variant_name.as_deref(),
        Some("Conventional Barbell Deadlift")
    );
    assert_eq!(
        exercise.variant_manual_type.as_deref(),
        Some("BARBELL_DEADLIFT")
    );
    assert_eq!(exercise.sets[0].load_canonical_kg, Some(100.0));
    assert_eq!(exercise.sets[0].completed_at_micros, 1_770_023_400_000_000);
}
