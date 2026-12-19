use super::*;
use pumpbuddy_backend::persistence::{SessionHistoryQuery, SessionHistorySet};

const VARIANT: &str = "20000000-0000-0000-0000-00000000000e";
const OTHER_VARIANT: &str = "20000000-0000-0000-0000-00000000000f";
const STATION: &str = "50000000-0000-0000-0000-000000000001";
const OTHER_STATION: &str = "50000000-0000-0000-0000-000000000002";

fn session_workout(day: u8, variant: &str, station: Option<&str>) -> NewWorkout {
    let mut workout = active_workout_fixture();
    workout.started_at = Some(format!("2026-02-{day:02}T09:00:00Z"));
    workout.completed_at = Some(format!("2026-02-{day:02}T09:20:00Z"));
    let exercise = &mut workout.exercises[0];
    exercise.selected_variant_id = Some(variant.to_owned());
    exercise.selected_station_id = station.map(str::to_owned);
    exercise.selected_training_plan_exercise_variant_id = None;
    exercise.sets[0].completed_at = Some(format!("2026-02-{day:02}T09:05:00Z"));
    exercise.sets[0].repetition_value = Some(i32::from(day));
    workout
}

// @verifies REQ-1174
#[tokio::test]
async fn session_history_returns_the_two_latest_matching_workouts_and_all_their_sets() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    for (day, variant, station) in [
        (1, VARIANT, Some(STATION)),
        (2, VARIANT, Some(STATION)),
        (4, VARIANT, Some(OTHER_STATION)),
        (5, VARIANT, None),
        (6, OTHER_VARIANT, Some(STATION)),
        (9, VARIANT, Some(STATION)),
    ] {
        repository
            .create_workout(&session_workout(day, variant, station))
            .await
            .expect("history fixture should persist");
    }

    let mut latest = session_workout(3, VARIANT, Some(STATION));
    let sets = &mut latest.exercises[0].sets;
    sets[0].set_side = "RIGHT".into();
    let mut earlier_set = sets[0].clone();
    earlier_set.set_index = 2;
    earlier_set.set_side = "LEFT".into();
    earlier_set.completed_at = Some("2026-02-03T09:04:00Z".into());
    earlier_set.repetition_value = None;
    earlier_set.load_canonical_kg = None;
    sets.push(earlier_set);
    repository.create_workout(&latest).await.unwrap();

    let mut empty = session_workout(7, VARIANT, Some(STATION));
    empty.exercises[0].sets.clear();
    repository.create_workout(&empty).await.unwrap();

    let mut current = session_workout(8, VARIANT, Some(STATION));
    current.completed_at = None;
    let current_id = repository.create_workout(&current).await.unwrap().id;
    let query = SessionHistoryQuery {
        user_id: DEV_USER_ID,
        current_workout_id: &current_id,
        variant_id: VARIANT,
        station_id: Some(STATION),
    };
    let history = repository.fetch_session_history(query).await.unwrap();
    assert_eq!(history.len(), 2);
    let expected_completion: i64 =
        sqlx::query_scalar("SELECT (EXTRACT(EPOCH FROM $1::timestamptz) * 1000000)::bigint")
            .bind(latest.completed_at.as_deref())
            .fetch_one(&db.pool)
            .await
            .unwrap();
    assert_eq!(history[0].completed_at_unix_micros, expected_completion);
    assert_eq!(
        history[0].sets,
        [
            SessionHistorySet {
                set_index: 2,
                set_side: "LEFT".into(),
                repetition_value: None,
                load_canonical_kg: None,
            },
            SessionHistorySet {
                set_index: 1,
                set_side: "RIGHT".into(),
                repetition_value: Some(3),
                load_canonical_kg: Some(20.0),
            },
        ]
    );
    assert_eq!(history[1].sets.len(), 1);
    assert_eq!(history[1].sets[0].repetition_value, Some(2));

    let stationless = repository
        .fetch_session_history(SessionHistoryQuery {
            station_id: None,
            ..query
        })
        .await
        .unwrap();
    assert_eq!(stationless.len(), 1);
    assert_eq!(stationless[0].sets[0].repetition_value, Some(5));

    sqlx::query("UPDATE workouts SET completed_at = started_at WHERE id = $1::uuid")
        .bind(&current_id)
        .execute(&db.pool)
        .await
        .unwrap();
    assert_eq!(
        repository.fetch_session_history(query).await.unwrap(),
        history
    );

    assert_eq!(
        repository
            .fetch_session_history(SessionHistoryQuery {
                user_id: USER_B_ID,
                ..query
            })
            .await
            .unwrap(),
        []
    );
}

// @verifies REQ-1175
#[tokio::test]
async fn session_history_finds_the_latest_session_at_another_named_station() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    clear_user_workout_history(&db.pool, DEV_USER_ID).await;

    let mut current = session_workout(8, VARIANT, Some(OTHER_STATION));
    current.completed_at = None;
    let current_id = repository.create_workout(&current).await.unwrap().id;
    let query = SessionHistoryQuery {
        user_id: DEV_USER_ID,
        current_workout_id: &current_id,
        variant_id: VARIANT,
        station_id: Some(STATION),
    };
    for (day, variant, station) in [
        (4, VARIANT, Some(STATION)),
        (5, OTHER_VARIANT, Some(OTHER_STATION)),
        (6, VARIANT, None),
        (9, VARIANT, Some(OTHER_STATION)),
    ] {
        repository
            .create_workout(&session_workout(day, variant, station))
            .await
            .unwrap();
    }
    assert_eq!(
        repository
            .fetch_latest_session_at_other_station(query)
            .await
            .unwrap(),
        None
    );

    for day in [2, 3] {
        repository
            .create_workout(&session_workout(day, VARIANT, Some(OTHER_STATION)))
            .await
            .unwrap();
    }
    let other = repository
        .fetch_latest_session_at_other_station(query)
        .await
        .unwrap()
        .expect("a completed session at the other station");
    assert_eq!(other.station_name, "Dumbbell Rack");
    assert_eq!(other.session.sets[0].repetition_value, Some(3));

    let other = repository
        .fetch_latest_session_at_other_station(SessionHistoryQuery {
            station_id: None,
            ..query
        })
        .await
        .unwrap()
        .expect("a completed session at a named station");
    assert_eq!(other.station_name, "Barbell Rack");
    assert_eq!(other.session.sets[0].repetition_value, Some(4));

    assert_eq!(
        repository
            .fetch_latest_session_at_other_station(SessionHistoryQuery {
                user_id: USER_B_ID,
                ..query
            })
            .await
            .unwrap(),
        None
    );
}
