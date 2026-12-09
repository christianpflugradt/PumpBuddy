use super::*;

fn set(set_index: i32, repetitions: i32, load: Option<f64>) -> SetDigest {
    SetDigest {
        set_index,
        side: SetSide::Bilateral,
        repetitions: Some(repetitions),
        load,
        load_unit: "kg".to_owned(),
    }
}

fn side(set_index: i32, side: SetSide, repetitions: i32, load: f64) -> SetDigest {
    SetDigest {
        side,
        ..set(set_index, repetitions, Some(load))
    }
}

fn exercise(name: &str, sets: Vec<SetDigest>) -> ExerciseDigest {
    ExerciseDigest {
        name: name.to_owned(),
        skipped: false,
        timed: false,
        sets,
    }
}

fn workout(gym_name: Option<&str>, exercises: Vec<ExerciseDigest>) -> WorkoutDigest {
    WorkoutDigest {
        gym_name: gym_name.map(str::to_owned),
        exercises,
    }
}

// @verifies REQ-1133
#[test]
fn starts_with_the_gym_and_lists_one_line_per_exercise() {
    let digest = workout(
        Some("Iron Temple"),
        vec![
            exercise(
                "Bench Press",
                vec![set(1, 8, Some(80.0)), set(2, 7, Some(82.5))],
            ),
            exercise("Pull-up", vec![set(1, 10, None)]),
        ],
    );

    assert_eq!(
        describe_workout(&digest, true),
        "Gym: Iron Temple\nBench Press: 80 kg x 8, 82.5 kg x 7\nPull-up: 10 reps"
    );
}

// @verifies REQ-1133
#[test]
fn omits_the_gym_when_switched_off_or_missing() {
    let lines = vec![exercise("Squat", vec![set(1, 5, Some(100.0))])];

    assert_eq!(
        describe_workout(&workout(Some("Iron Temple"), lines.clone()), false),
        "Squat: 100 kg x 5"
    );
    assert_eq!(
        describe_workout(&workout(None, lines.clone()), true),
        "Squat: 100 kg x 5"
    );
    assert_eq!(
        describe_workout(&workout(Some("  "), lines), true),
        "Squat: 100 kg x 5"
    );
}

// @verifies REQ-1133
#[test]
fn omits_skipped_exercises_and_exercises_without_sets() {
    let skipped = ExerciseDigest {
        skipped: true,
        ..exercise("Dips", vec![set(1, 12, None)])
    };
    let digest = workout(
        None,
        vec![
            skipped,
            exercise("Curl", Vec::new()),
            exercise("Row", vec![set(1, 10, Some(60.0))]),
        ],
    );

    assert_eq!(describe_workout(&digest, true), "Row: 60 kg x 10");
}

// @verifies REQ-1133
#[test]
fn keeps_the_unit_each_set_was_recorded_in() {
    let pounds = SetDigest {
        load_unit: "lbs".to_owned(),
        ..set(2, 6, Some(135.0))
    };
    let digest = workout(
        None,
        vec![exercise("Press", vec![set(1, 6, Some(60.0)), pounds])],
    );

    assert_eq!(
        describe_workout(&digest, true),
        "Press: 60 kg x 6, 135 lbs x 6"
    );
}

// @verifies REQ-1133
#[test]
fn writes_timed_sets_in_seconds() {
    let plank = ExerciseDigest {
        timed: true,
        ..exercise("Plank", vec![set(1, 45, None), set(2, 60, Some(10.0))])
    };

    assert_eq!(
        describe_workout(&workout(None, vec![plank]), true),
        "Plank: 45 s, 10 kg x 60 s"
    );
}

// @verifies REQ-1133
#[test]
fn writes_unilateral_sets_per_side_in_set_order() {
    let split_squat = exercise(
        "Split Squat",
        vec![
            side(2, SetSide::Left, 8, 20.0),
            side(1, SetSide::Right, 9, 20.0),
            side(1, SetSide::Left, 10, 20.0),
        ],
    );

    assert_eq!(
        describe_workout(&workout(None, vec![split_squat]), true),
        "Split Squat: L: 20 kg x 10 / R: 20 kg x 9, L: 20 kg x 8 / R: —"
    );
}

// @verifies REQ-1133
#[test]
fn writes_a_dash_for_a_set_without_values() {
    let empty = SetDigest {
        repetitions: None,
        ..set(1, 1, None)
    };

    assert_eq!(
        describe_workout(&workout(None, vec![exercise("Walk", vec![empty])]), true),
        "Walk: —"
    );
}
