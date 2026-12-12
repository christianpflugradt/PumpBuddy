use serde_json::{Value, json};

use super::*;

fn set(
    completed_at_micros: i64,
    set_index: i32,
    side: SetSide,
    value: i32,
    load_kg: Option<f64>,
) -> UploadSetInput {
    UploadSetInput {
        completed_at_micros,
        set_index,
        side,
        value: Some(value),
        load_kg,
    }
}

fn exercise(exercise_type: Option<&str>, sets: Vec<UploadSetInput>) -> UploadExerciseInput {
    UploadExerciseInput {
        exercise_type: exercise_type.map(str::to_owned),
        skipped: false,
        timed: false,
        per_side_load: false,
        sets,
    }
}

fn workout(exercises: Vec<UploadExerciseInput>) -> UploadWorkoutInput {
    UploadWorkoutInput {
        start_time: "2026-12-09T17:30:00Z".to_owned(),
        utc_offset_seconds: 3600,
        elapsed_seconds: 3000,
        exercises,
    }
}

fn file_of(workout: &UploadWorkoutInput) -> Value {
    serde_json::from_str(&build_upload_file(workout).expect("file")).expect("json")
}

// @verifies REQ-1154
#[test]
fn writes_the_header_and_one_set_per_recorded_set() {
    let file = file_of(&workout(vec![exercise(
        Some("BARBELL_BENCH_PRESS"),
        vec![
            set(1, 1, SetSide::Bilateral, 8, Some(60.0)),
            set(2, 2, SetSide::Bilateral, 6, Some(62.5)),
        ],
    )]));

    assert_eq!(
        file,
        json!({
            "version": "1.0",
            "start_time": "2026-12-09T17:30:00Z",
            "utc_offset": 3600,
            "elapsed_time": 3000,
            "creator": { "name": "PumpBuddy" },
            "sets": [
                { "exercise_type": "BARBELL_BENCH_PRESS", "repetitions": 8, "weight": 60.0 },
                { "exercise_type": "BARBELL_BENCH_PRESS", "repetitions": 6, "weight": 62.5 },
            ],
        })
    );
}

// @verifies REQ-1154
#[test]
fn writes_timed_sets_as_duration_and_omits_missing_loads() {
    let mut plank = exercise(
        Some("PLANK"),
        vec![
            set(1, 1, SetSide::Bilateral, 45, None),
            set(2, 2, SetSide::Bilateral, 40, Some(0.0)),
        ],
    );
    plank.timed = true;

    let file = file_of(&workout(vec![plank]));

    assert_eq!(
        file["sets"],
        json!([
            { "exercise_type": "PLANK", "duration": 45 },
            { "exercise_type": "PLANK", "duration": 40 },
        ])
    );
}

// @verifies REQ-1154
#[test]
fn halves_the_weight_of_a_per_side_load() {
    let mut curl = exercise(
        Some("DUMBBELL_CURL"),
        vec![set(1, 1, SetSide::Bilateral, 10, Some(32.0))],
    );
    curl.per_side_load = true;

    let file = file_of(&workout(vec![curl]));

    assert_eq!(file["sets"][0]["weight"], json!(16.0));
}

// @verifies REQ-1154
#[test]
fn writes_each_side_of_a_unilateral_set_as_its_own_set() {
    let file = file_of(&workout(vec![exercise(
        Some("LUNGE"),
        vec![
            set(2, 1, SetSide::Right, 8, Some(10.0)),
            set(1, 1, SetSide::Left, 10, Some(12.0)),
        ],
    )]));

    assert_eq!(
        file["sets"],
        json!([
            { "exercise_type": "LUNGE", "repetitions": 10, "weight": 12.0 },
            { "exercise_type": "LUNGE", "repetitions": 8, "weight": 10.0 },
        ])
    );
}

// @verifies REQ-1154
#[test]
fn orders_sets_by_completion_then_index_then_side() {
    let file = file_of(&workout(vec![
        exercise(
            Some("SQUAT"),
            vec![
                set(30, 2, SetSide::Bilateral, 5, None),
                set(10, 1, SetSide::Bilateral, 5, None),
            ],
        ),
        exercise(
            Some("ROW"),
            vec![
                set(20, 1, SetSide::Right, 7, None),
                set(20, 1, SetSide::Left, 7, None),
            ],
        ),
    ]));

    let types: Vec<&str> = file["sets"]
        .as_array()
        .expect("sets")
        .iter()
        .map(|set| set["exercise_type"].as_str().expect("type"))
        .collect();
    assert_eq!(types, ["SQUAT", "ROW", "ROW", "SQUAT"]);
}

// @verifies REQ-1154
#[test]
fn leaves_out_skipped_exercises_and_exercises_without_sets() {
    let mut skipped = exercise(None, vec![set(1, 1, SetSide::Bilateral, 5, None)]);
    skipped.skipped = true;
    let empty = exercise(None, Vec::new());

    let file = file_of(&workout(vec![skipped, empty]));

    assert_eq!(file["sets"], json!([]));
}

// @verifies REQ-1155
#[test]
fn refuses_a_processed_exercise_without_a_type() {
    let result = build_upload_file(&workout(vec![
        exercise(Some("SQUAT"), vec![set(1, 1, SetSide::Bilateral, 5, None)]),
        exercise(None, vec![set(2, 1, SetSide::Bilateral, 5, None)]),
    ]));

    assert_eq!(result, Err(UnmappedExercises));
}
