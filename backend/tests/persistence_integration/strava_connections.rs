use super::*;

fn strava_record(user_id: &str) -> pumpbuddy_backend::persistence::StravaConnectionRecord {
    pumpbuddy_backend::persistence::StravaConnectionRecord {
        user_id: user_id.to_owned(),
        client_id: "12345".to_owned(),
        client_secret_enc: vec![1, 2, 3],
        access_token_enc: None,
        refresh_token_enc: None,
        access_token_expires_at_unix: None,
        athlete_id: None,
        athlete_name: None,
        auto_share: false,
        include_gym_name: true,
        share_exercises: false,
    }
}

// @verifies REQ-1122
#[tokio::test]
async fn strava_connection_is_one_row_per_user_with_defaults_and_cascades_with_the_user() {
    use pumpbuddy_backend::persistence::StravaRepository;

    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    let user_id: String = sqlx::query_scalar(
        "INSERT INTO users (display_name) VALUES ('Strava Cascade') RETURNING id::text",
    )
    .fetch_one(&db.pool)
    .await
    .expect("user should insert");
    let user_id = user_id.as_str();

    assert_eq!(
        repository
            .fetch_strava_connection(user_id)
            .await
            .expect("fetch"),
        None
    );

    repository
        .save_strava_connection(&strava_record(user_id))
        .await
        .expect("insert");
    let mut changed = strava_record(user_id);
    changed.client_id = "67890".to_owned();
    changed.auto_share = true;
    repository
        .save_strava_connection(&changed)
        .await
        .expect("upsert");

    let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM strava_connections")
        .fetch_one(&db.pool)
        .await
        .expect("count");
    assert_eq!(rows, 1);
    assert_eq!(
        repository
            .fetch_strava_connection(user_id)
            .await
            .expect("fetch"),
        Some(changed)
    );

    sqlx::query("DELETE FROM users WHERE id = $1::uuid")
        .bind(user_id)
        .execute(&db.pool)
        .await
        .expect("user delete should cascade");
    let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM strava_connections")
        .fetch_one(&db.pool)
        .await
        .expect("count");
    assert_eq!(rows, 0);
}

// @verifies REQ-1124
#[tokio::test]
async fn strava_authorization_state_is_single_use_and_expires() {
    use pumpbuddy_backend::persistence::StravaRepository;

    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());

    assert!(
        !repository
            .store_strava_authorization_state(DEV_USER_ID, "hash-0", 600)
            .await
            .expect("no row yet")
    );
    repository
        .save_strava_connection(&strava_record(DEV_USER_ID))
        .await
        .expect("insert");

    assert!(
        repository
            .store_strava_authorization_state(DEV_USER_ID, "hash-1", 600)
            .await
            .expect("store")
    );
    let consumed = repository
        .consume_strava_authorization_state("hash-1")
        .await
        .expect("consume")
        .expect("valid state");
    assert_eq!(consumed.user_id, DEV_USER_ID);
    assert_eq!(
        repository
            .consume_strava_authorization_state("hash-1")
            .await
            .expect("reuse"),
        None
    );

    repository
        .store_strava_authorization_state(DEV_USER_ID, "hash-2", -1)
        .await
        .expect("store expired");
    assert_eq!(
        repository
            .consume_strava_authorization_state("hash-2")
            .await
            .expect("expired"),
        None
    );

    repository
        .store_strava_authorization_state(DEV_USER_ID, "hash-3", 600)
        .await
        .expect("store");
    repository
        .save_strava_connection(&strava_record(DEV_USER_ID))
        .await
        .expect("a credentials save drops the pending state");
    assert_eq!(
        repository
            .consume_strava_authorization_state("hash-3")
            .await
            .expect("dropped"),
        None
    );
}

// @verifies REQ-1127
#[tokio::test]
async fn strava_tokens_are_stored_refreshed_with_the_athlete_kept_and_cleared() {
    use pumpbuddy_backend::persistence::{StravaRepository, StravaTokenUpdate};

    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    repository
        .save_strava_connection(&strava_record(DEV_USER_ID))
        .await
        .expect("insert");

    repository
        .store_strava_tokens(
            DEV_USER_ID,
            &StravaTokenUpdate {
                access_token_enc: vec![4],
                refresh_token_enc: vec![5],
                access_token_expires_at_unix: 2_000_000_000,
                athlete: Some((42, "Ada Lovelace".to_owned())),
            },
        )
        .await
        .expect("connect");
    repository
        .store_strava_tokens(
            DEV_USER_ID,
            &StravaTokenUpdate {
                access_token_enc: vec![6],
                refresh_token_enc: vec![7],
                access_token_expires_at_unix: 2_000_021_600,
                athlete: None,
            },
        )
        .await
        .expect("refresh");

    let record = repository
        .fetch_strava_connection(DEV_USER_ID)
        .await
        .expect("fetch")
        .expect("record");
    assert_eq!(record.access_token_enc, Some(vec![6]));
    assert_eq!(record.refresh_token_enc, Some(vec![7]));
    assert_eq!(record.access_token_expires_at_unix, Some(2_000_021_600));
    assert_eq!(record.athlete_id, Some(42));
    assert_eq!(record.athlete_name.as_deref(), Some("Ada Lovelace"));

    repository
        .clear_strava_tokens(DEV_USER_ID)
        .await
        .expect("clear");
    let record = repository
        .fetch_strava_connection(DEV_USER_ID)
        .await
        .expect("fetch")
        .expect("record");
    assert_eq!(record.refresh_token_enc, None);
    assert_eq!(record.athlete_name, None);
    assert_eq!(record.client_id, "12345");

    repository
        .delete_strava_connection(DEV_USER_ID)
        .await
        .expect("delete");
    assert_eq!(
        repository
            .fetch_strava_connection(DEV_USER_ID)
            .await
            .expect("fetch"),
        None
    );
}

// @verifies REQ-1148
#[tokio::test]
async fn a_manual_mapping_is_one_row_per_target_and_disappears_with_its_exercise() {
    use pumpbuddy_backend::persistence::StravaExerciseMappingRepository;

    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    let user_id: String = sqlx::query_scalar(
        "INSERT INTO users (display_name) VALUES ('Mapping Cascade') RETURNING id::text",
    )
    .fetch_one(&db.pool)
    .await
    .expect("user should insert");
    let user_id = user_id.as_str();
    let exercise_id: String = sqlx::query_scalar(
        "INSERT INTO exercises (user_id, name) VALUES ($1::uuid, 'Row') RETURNING id::text",
    )
    .bind(user_id)
    .fetch_one(&db.pool)
    .await
    .expect("exercise should insert");
    let variant_id: String = sqlx::query_scalar(
        "INSERT INTO exercise_variants (exercise_id, user_id, name)
         VALUES ($1::uuid, $2::uuid, 'Cable Row') RETURNING id::text",
    )
    .bind(&exercise_id)
    .bind(user_id)
    .fetch_one(&db.pool)
    .await
    .expect("variant should insert");

    assert!(
        repository
            .set_strava_exercise_mapping(user_id, &exercise_id, "ROW_GENERIC")
            .await
            .expect("set exercise")
    );
    assert!(
        repository
            .set_strava_exercise_mapping(user_id, &exercise_id, "DUMBBELL_ROW")
            .await
            .expect("replace exercise")
    );
    assert!(
        repository
            .set_strava_variant_mapping(user_id, &variant_id, "SEATED_CABLE_ROW")
            .await
            .expect("set variant")
    );
    let listed = repository
        .list_strava_exercise_mappings(user_id)
        .await
        .expect("list");
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].manual_type.as_deref(), Some("DUMBBELL_ROW"));
    assert_eq!(
        listed[0].variants[0].manual_type.as_deref(),
        Some("SEATED_CABLE_ROW")
    );
    let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM strava_exercise_mappings")
        .fetch_one(&db.pool)
        .await
        .expect("count");
    assert_eq!(rows, 2);

    let both_targets = sqlx::query(
        "INSERT INTO strava_exercise_mappings (user_id, exercise_id, exercise_variant_id, exercise_type)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'ROW_GENERIC')",
    )
    .bind(user_id)
    .bind(&exercise_id)
    .bind(&variant_id)
    .execute(&db.pool)
    .await;
    assert!(both_targets.is_err());

    sqlx::query("DELETE FROM exercises WHERE id = $1::uuid")
        .bind(&exercise_id)
        .execute(&db.pool)
        .await
        .expect("exercise should delete");
    let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM strava_exercise_mappings")
        .fetch_one(&db.pool)
        .await
        .expect("count");
    assert_eq!(rows, 0);
}
