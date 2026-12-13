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
        per_side_load: false,
        sets,
    }
}

fn timed(name: &str, sets: Vec<SetDigest>) -> ExerciseDigest {
    ExerciseDigest {
        timed: true,
        ..exercise(name, sets)
    }
}

fn per_side(name: &str, sets: Vec<SetDigest>) -> ExerciseDigest {
    ExerciseDigest {
        per_side_load: true,
        ..exercise(name, sets)
    }
}

fn describe(exercises: Vec<ExerciseDigest>) -> String {
    describe_workout(&WorkoutDigest { exercises })
}

/// The description without the summary and the footer: the exercise lines only.
fn lines(exercises: Vec<ExerciseDigest>) -> String {
    let description = describe(exercises);
    let (_, rest) = description.split_once("\n\n").expect("summary line");
    let (lines, _) = rest.rsplit_once("\n\n").expect("footer");
    lines.to_owned()
}

// @verifies REQ-1132
#[test]
fn names_the_activity_after_the_plan_and_the_gym() {
    assert_eq!(
        activity_name("Leg Day", Some("Iron Temple"), true),
        "Leg Day @ Iron Temple"
    );
    assert_eq!(
        activity_name("Leg Day", Some("  Iron Temple "), true),
        "Leg Day @ Iron Temple"
    );
}

// @verifies REQ-1132
#[test]
fn names_the_activity_after_the_plan_alone_without_a_usable_gym() {
    assert_eq!(
        activity_name("Leg Day", Some("Iron Temple"), false),
        "Leg Day"
    );
    assert_eq!(activity_name("Leg Day", None, true), "Leg Day");
    assert_eq!(activity_name("Leg Day", Some("  "), true), "Leg Day");
}

// @verifies REQ-1133
#[test]
fn starts_with_a_summary_lists_one_line_per_exercise_and_ends_with_the_footer() {
    let description = describe(vec![
        exercise(
            "Bench Press",
            vec![set(1, 8, Some(80.0)), set(2, 7, Some(82.5))],
        ),
        exercise("Pull-up", vec![set(1, 10, None)]),
    ]);

    assert_eq!(
        description,
        "2 exercises · 3 sets\n\n\
         Bench Press: 80 kg × 8 · 82.5 kg × 7\n\
         Pull-up: 10 reps\n\n\
         Tracked with PumpBuddy\nhttps://github.com/christianpflugradt/PumpBuddy"
    );
}

// @verifies REQ-1133
#[test]
fn uses_the_singular_in_the_summary() {
    assert!(
        describe(vec![exercise("Squat", vec![set(1, 5, Some(100.0))])])
            .starts_with("1 exercise · 1 set\n\n")
    );
}

// @verifies REQ-1133
#[test]
fn counts_a_left_and_a_right_set_of_the_same_index_once() {
    let description = describe(vec![exercise(
        "Split Squat",
        vec![
            side(1, SetSide::Left, 10, 20.0),
            side(1, SetSide::Right, 9, 20.0),
            side(2, SetSide::Left, 8, 20.0),
            side(2, SetSide::Right, 8, 20.0),
        ],
    )]);

    assert!(description.starts_with("1 exercise · 2 sets\n\n"));
}

// @verifies REQ-1133
#[test]
fn omits_and_does_not_count_skipped_exercises_and_exercises_without_sets() {
    let skipped = ExerciseDigest {
        skipped: true,
        ..exercise("Dips", vec![set(1, 12, None)])
    };

    assert_eq!(
        describe(vec![
            skipped,
            exercise("Curl", Vec::new()),
            exercise("Row", vec![set(1, 10, Some(60.0))]),
        ]),
        "1 exercise · 1 set\n\nRow: 60 kg × 10\n\nTracked with PumpBuddy\nhttps://github.com/christianpflugradt/PumpBuddy"
    );
}

// @verifies REQ-1133
#[test]
fn a_workout_without_a_processed_exercise_has_only_the_footer() {
    assert_eq!(
        describe(Vec::new()),
        "Tracked with PumpBuddy\nhttps://github.com/christianpflugradt/PumpBuddy"
    );
    assert_eq!(
        describe(vec![exercise("Curl", Vec::new())]),
        "Tracked with PumpBuddy\nhttps://github.com/christianpflugradt/PumpBuddy"
    );
}

// @verifies REQ-1154
#[test]
fn the_description_of_an_upload_is_only_the_footer() {
    assert_eq!(
        upload_description(),
        "Tracked with PumpBuddy\nhttps://github.com/christianpflugradt/PumpBuddy"
    );
}

// @verifies REQ-1142
#[test]
fn lets_consecutive_sets_with_the_same_load_share_it() {
    assert_eq!(
        lines(vec![exercise(
            "Calf Raise",
            vec![
                set(1, 15, Some(80.0)),
                set(2, 13, Some(80.0)),
                set(3, 13, Some(75.0)),
            ],
        )]),
        "Calf Raise: 80 kg × 15, 13 · 75 kg × 13"
    );
}

// @verifies REQ-1142
#[test]
fn groups_only_consecutive_sets_and_follows_the_set_index() {
    assert_eq!(
        lines(vec![exercise(
            "Press",
            vec![
                set(3, 6, Some(60.0)),
                set(1, 8, Some(60.0)),
                set(2, 7, Some(65.0)),
            ],
        )]),
        "Press: 60 kg × 8 · 65 kg × 7 · 60 kg × 6"
    );
}

// @verifies REQ-1142
#[test]
fn keeps_the_unit_each_set_was_recorded_in() {
    let pounds = SetDigest {
        load_unit: "lbs".to_owned(),
        ..set(2, 6, Some(135.0))
    };

    assert_eq!(
        lines(vec![exercise("Press", vec![set(1, 6, Some(60.0)), pounds])]),
        "Press: 60 kg × 6 · 135 lbs × 6"
    );
}

// @verifies REQ-1142
#[test]
fn rounds_the_load_to_two_decimals_without_trailing_zeros() {
    assert_eq!(
        lines(vec![exercise(
            "Pallof Press",
            vec![set(1, 12, Some(27.215_5)), set(2, 10, Some(22.5))],
        )]),
        "Pallof Press: 27.22 kg × 12 · 22.5 kg × 10"
    );
}

// @verifies REQ-1142
#[test]
fn writes_a_load_entered_per_side_as_the_halved_total() {
    assert_eq!(
        lines(vec![per_side(
            "Hammer Curl",
            vec![
                set(1, 10, Some(25.0)),
                set(2, 9, Some(25.0)),
                set(3, 8, Some(22.5))
            ],
        )]),
        "Hammer Curl: 2×12.5 kg × 10, 9 · 2×11.25 kg × 8"
    );
}

// @verifies REQ-1143
#[test]
fn writes_repetitions_only_sets_as_one_list() {
    assert_eq!(
        lines(vec![exercise(
            "Nordic Curl",
            vec![set(1, 6, None), set(2, 5, None), set(3, 4, None)],
        )]),
        "Nordic Curl: 6 / 5 / 4 reps"
    );
}

// @verifies REQ-1143
#[test]
fn writes_a_group_without_load_after_a_loaded_one_as_repetitions() {
    assert_eq!(
        lines(vec![exercise(
            "Dip",
            vec![set(1, 10, Some(10.0)), set(2, 8, None)],
        )]),
        "Dip: 10 kg × 10 · 8 reps"
    );
}

// @verifies REQ-1143
#[test]
fn writes_timed_sets_from_a_minute_on_as_minutes_and_seconds() {
    assert_eq!(
        lines(vec![timed(
            "Plank",
            vec![
                set(1, 127, None),
                set(2, 117, None),
                set(3, 60, None),
                set(4, 45, None),
            ],
        )]),
        "Plank: 2:07, 1:57, 1:00, 45 s"
    );
}

// @verifies REQ-1143
#[test]
fn writes_timed_sets_with_a_load() {
    assert_eq!(
        lines(vec![timed(
            "Farmer Hold",
            vec![set(1, 45, Some(20.0)), set(2, 70, Some(20.0))],
        )]),
        "Farmer Hold: 20 kg × 45 s, 1:10"
    );
}

// @verifies REQ-1143
#[test]
fn writes_a_dash_for_a_set_without_values_and_the_load_alone_without_repetitions() {
    let empty = SetDigest {
        repetitions: None,
        ..set(1, 1, None)
    };
    let carried = SetDigest {
        repetitions: None,
        ..set(1, 1, Some(40.0))
    };

    assert_eq!(lines(vec![exercise("Walk", vec![empty])]), "Walk: —");
    assert_eq!(
        lines(vec![exercise("Carry", vec![carried])]),
        "Carry: 40 kg"
    );
}

// @verifies REQ-1144
#[test]
fn writes_unilateral_sets_per_side_with_their_own_loads_and_repetitions() {
    assert_eq!(
        lines(vec![exercise(
            "Pallof Press",
            vec![
                side(2, SetSide::Left, 11, 25.0),
                side(1, SetSide::Right, 12, 20.0),
                side(1, SetSide::Left, 12, 25.0),
                side(3, SetSide::Left, 10, 20.0),
                side(2, SetSide::Right, 11, 20.0),
                side(3, SetSide::Right, 9, 20.0),
            ],
        )]),
        "Pallof Press: L 25 kg × 12, 11 · 20 kg × 10 | R 20 kg × 12, 11, 9"
    );
}

// @verifies REQ-1144
#[test]
fn writes_a_missing_side_as_a_dash() {
    assert_eq!(
        lines(vec![exercise(
            "Split Squat",
            vec![
                side(1, SetSide::Left, 12, 25.0),
                side(1, SetSide::Right, 12, 25.0),
                side(2, SetSide::Left, 10, 25.0)
            ],
        )]),
        "Split Squat: L 25 kg × 12, 10 | R 25 kg × 12"
    );
    assert_eq!(
        lines(vec![exercise(
            "Split Squat",
            vec![side(1, SetSide::Left, 12, 25.0)],
        )]),
        "Split Squat: L 25 kg × 12 | R —"
    );
}

// @verifies REQ-1144
#[test]
fn writes_identical_sides_once() {
    assert_eq!(
        lines(vec![exercise(
            "Pallof Press",
            vec![
                side(1, SetSide::Left, 12, 27.5),
                side(1, SetSide::Right, 12, 27.5),
                side(2, SetSide::Left, 11, 27.5),
                side(2, SetSide::Right, 11, 27.5),
                side(3, SetSide::Left, 10, 22.5),
                side(3, SetSide::Right, 10, 22.5),
            ],
        )]),
        "Pallof Press: 27.5 kg × 12, 11 · 22.5 kg × 10 (both sides)"
    );
}

// @verifies REQ-1144
#[test]
fn combines_unilateral_sets_with_a_load_entered_per_side() {
    assert_eq!(
        lines(vec![per_side(
            "Bulgarian Split Squat",
            vec![
                side(1, SetSide::Left, 10, 25.0),
                side(1, SetSide::Right, 9, 25.0),
                side(2, SetSide::Left, 9, 25.0),
                side(2, SetSide::Right, 8, 25.0),
                side(3, SetSide::Left, 8, 25.0),
                side(3, SetSide::Right, 8, 25.0),
            ],
        )]),
        "Bulgarian Split Squat: L 2×12.5 kg × 10, 9, 8 | R 2×12.5 kg × 9, 8, 8"
    );
}

// @verifies REQ-1133
// @verifies REQ-1142
// @verifies REQ-1143
// @verifies REQ-1144
#[test]
fn describes_the_leg_day_of_the_seed() {
    let description = describe(vec![
        exercise(
            "Conventional Barbell Deadlift",
            vec![
                set(1, 3, Some(112.5)),
                set(2, 4, Some(107.5)),
                set(3, 5, Some(102.5)),
            ],
        ),
        per_side(
            "Dumbbell Bulgarian Split Squat",
            vec![
                side(1, SetSide::Left, 10, 25.0),
                side(1, SetSide::Right, 9, 25.0),
                side(2, SetSide::Left, 9, 25.0),
                side(2, SetSide::Right, 8, 25.0),
                side(3, SetSide::Left, 8, 25.0),
                side(3, SetSide::Right, 8, 25.0),
            ],
        ),
        exercise(
            "Nordic Curl",
            vec![set(1, 6, None), set(2, 5, None), set(3, 4, None)],
        ),
        exercise(
            "Standing Machine Calf Raise",
            vec![
                set(1, 15, Some(80.0)),
                set(2, 13, Some(80.0)),
                set(3, 13, Some(75.0)),
            ],
        ),
        exercise(
            "Pallof Press",
            vec![
                side(1, SetSide::Left, 12, 25.0),
                side(1, SetSide::Right, 12, 20.0),
                side(2, SetSide::Left, 11, 25.0),
                side(2, SetSide::Right, 11, 20.0),
                side(3, SetSide::Left, 10, 20.0),
                side(3, SetSide::Right, 9, 20.0),
            ],
        ),
        timed(
            "Plank",
            vec![set(1, 127, None), set(2, 117, None), set(3, 107, None)],
        ),
    ]);

    assert_eq!(
        description,
        "6 exercises · 18 sets\n\n\
         Conventional Barbell Deadlift: 112.5 kg × 3 · 107.5 kg × 4 · 102.5 kg × 5\n\
         Dumbbell Bulgarian Split Squat: L 2×12.5 kg × 10, 9, 8 | R 2×12.5 kg × 9, 8, 8\n\
         Nordic Curl: 6 / 5 / 4 reps\n\
         Standing Machine Calf Raise: 80 kg × 15, 13 · 75 kg × 13\n\
         Pallof Press: L 25 kg × 12, 11 · 20 kg × 10 | R 20 kg × 12, 11, 9\n\
         Plank: 2:07, 1:57, 1:47\n\n\
         Tracked with PumpBuddy\nhttps://github.com/christianpflugradt/PumpBuddy"
    );
}
