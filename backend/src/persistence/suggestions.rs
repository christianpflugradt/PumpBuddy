use super::{
    DomainRepository, ExerciseSession, PersistenceError, SessionHistoryQuery, SessionHistorySet,
};
use sqlx::Row;

pub(super) async fn fetch_station_profile_loads_for_user(
    repository: &DomainRepository,
    selected_station_id: &str,
    user_id: &str,
) -> Result<Vec<f64>, PersistenceError> {
    fetch_station_profile_loads_for_user_and_gym(repository, selected_station_id, user_id, None)
        .await
}

pub(super) async fn fetch_station_profile_loads_for_user_and_gym(
    repository: &DomainRepository,
    selected_station_id: &str,
    user_id: &str,
    gym_id: Option<&str>,
) -> Result<Vec<f64>, PersistenceError> {
    let maybe_row = sqlx::query(
        "SELECT
            lp.definition AS station_profile_definition,
            lp.weight_unit AS station_profile_weight_unit
         FROM equipment_stations es
         JOIN load_profiles lp ON lp.id = es.load_profile_id
         WHERE es.id = $1::uuid
           AND es.user_id = $2::uuid
           AND lp.user_id = $2::uuid
           AND ($3::uuid IS NULL OR es.gym_id = $3::uuid)",
    )
    .bind(selected_station_id)
    .bind(user_id)
    .bind(gym_id)
    .fetch_optional(&repository.pool)
    .await?;

    let Some(row) = maybe_row else {
        return Ok(Vec::new());
    };

    let definition: sqlx::types::JsonValue = row.get("station_profile_definition");
    let weight_unit: String = row.get("station_profile_weight_unit");

    DomainRepository::load_profile_definition_to_kg(&definition, &weight_unit)
}

pub(super) async fn fetch_sessions(
    repository: &DomainRepository,
    query: SessionHistoryQuery<'_>,
    limit: i64,
) -> Result<Vec<ExerciseSession>, PersistenceError> {
    let rows = sqlx::query(
        "WITH training_breaks AS (
            SELECT w.id, w.completed_at,
                   LEAD(COALESCE(w.started_at, w.completed_at), 1, current_workout.started_at)
                       OVER (ORDER BY w.completed_at, w.id) - w.completed_at AS break_after
            FROM workouts w
            JOIN workouts current_workout
              ON current_workout.id = $1::uuid AND current_workout.user_id = w.user_id
            WHERE w.user_id = $2::uuid
              AND w.id <> current_workout.id
              AND w.completed_at <= current_workout.started_at
         ),
         latest_sessions AS (
            SELECT w.id, w.completed_at, we.selected_station_id,
                   MAX(ws.completed_at) AS last_set_at
            FROM workouts w
            JOIN workouts current_workout
              ON current_workout.id = $1::uuid AND current_workout.user_id = w.user_id
            JOIN workout_exercises we ON we.workout_id = w.id AND we.user_id = w.user_id
            JOIN workout_sets ws ON ws.workout_exercise_id = we.id AND ws.user_id = w.user_id
            WHERE w.user_id = $2::uuid
              AND w.id <> current_workout.id
              AND w.completed_at <= current_workout.started_at
              AND we.selected_variant_id = $3::uuid
              AND we.selected_station_id IS NOT DISTINCT FROM $4::uuid
            GROUP BY w.id, w.completed_at, we.selected_station_id
            ORDER BY w.completed_at DESC, w.id DESC, last_set_at DESC, we.selected_station_id
            LIMIT $5
         )
         SELECT s.id AS workout_id,
                (EXTRACT(EPOCH FROM s.completed_at) * 1000000)::bigint AS completed_at_unix_micros,
                (SELECT (EXTRACT(EPOCH FROM MAX(b.break_after)) * 1000000)::bigint
                 FROM training_breaks b
                 WHERE (b.completed_at, b.id) >= (s.completed_at, s.id)
                ) AS longest_break_since_micros,
                ws.set_index, ws.set_side, ws.repetition_value,
                ws.load_canonical_kg::double precision AS load_canonical_kg
         FROM latest_sessions s
         JOIN workout_exercises we ON we.workout_id = s.id AND we.user_id = $2::uuid
             AND we.selected_variant_id = $3::uuid
             AND we.selected_station_id IS NOT DISTINCT FROM s.selected_station_id
         JOIN workout_sets ws ON ws.workout_exercise_id = we.id AND ws.user_id = $2::uuid
         ORDER BY s.completed_at DESC, s.id DESC, ws.completed_at, ws.created_at,
                  we.position, ws.set_index, ws.set_side",
    )
    .bind(query.current_workout_id)
    .bind(query.user_id)
    .bind(query.variant_id)
    .bind(query.station_id)
    .bind(limit)
    .fetch_all(&repository.pool)
    .await?;

    let mut sessions: Vec<ExerciseSession> = Vec::new();
    let mut current_workout_id = None;
    for row in rows {
        let workout_id: sqlx::types::Uuid = row.get("workout_id");
        let set = SessionHistorySet {
            set_index: row.get("set_index"),
            set_side: row.get("set_side"),
            repetition_value: row.get("repetition_value"),
            load_canonical_kg: row.get("load_canonical_kg"),
        };
        if let Some(session) = sessions.last_mut()
            && current_workout_id == Some(workout_id)
        {
            session.sets.push(set);
        } else {
            current_workout_id = Some(workout_id);
            sessions.push(ExerciseSession {
                completed_at_unix_micros: row.get("completed_at_unix_micros"),
                longest_break_since_micros: row.get("longest_break_since_micros"),
                sets: vec![set],
            });
        }
    }
    Ok(sessions)
}
