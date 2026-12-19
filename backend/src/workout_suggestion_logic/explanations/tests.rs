use super::{PreviousSet, adapted, other_station, progression, repeat, step_down};
use crate::domain::OtherStationHint;
use crate::workout_suggestion_logic::double_progression::{
    ProgressionOutcome, ProgressionPlan, ThresholdCheck,
};

fn check(set_index: i32, reps: Option<i32>, threshold: i32) -> ThresholdCheck {
    ThresholdCheck {
        set_index,
        set_side: "BILATERAL".to_owned(),
        reps,
        threshold,
    }
}

fn plan(
    outcome: ProgressionOutcome,
    last_load: Option<f64>,
    load_value: Option<f64>,
) -> ProgressionPlan {
    ProgressionPlan {
        load_value,
        targets: Vec::new(),
        outcome,
        step_down: None,
        last_load,
        checks: vec![
            check(1, Some(12), 12),
            check(2, Some(9), 9),
            check(3, Some(7), 8),
        ],
    }
}

// @verifies REQ-1185
#[test]
fn raised_repetitions_name_every_set_against_its_threshold() {
    let raise_repetitions = plan(ProgressionOutcome::RaiseRepetitions, Some(50.0), Some(50.0));
    let mut missing_set = raise_repetitions.clone();
    missing_set.checks = vec![check(1, Some(12), 12), check(2, None, 11)];
    missing_set.last_load = None;

    assert_eq!(
        progression(&raise_repetitions, 8),
        "Set 1: 12 of at least 12, set 2: 9 of at least 9, set 3: 7 of at least 8. Keep 50 kg."
    );
    assert_eq!(
        progression(&missing_set, 8),
        "Set 1: 12 of at least 12, set 2: missing, at least 11. Add reps."
    );
}

// @verifies REQ-1185
#[test]
fn a_unilateral_check_names_the_side() {
    let mut unilateral = plan(ProgressionOutcome::RaiseRepetitions, Some(20.0), Some(20.0));
    unilateral.checks = vec![
        ThresholdCheck {
            set_index: 1,
            set_side: "LEFT".to_owned(),
            reps: Some(10),
            threshold: 12,
        },
        ThresholdCheck {
            set_index: 1,
            set_side: "RIGHT".to_owned(),
            reps: Some(12),
            threshold: 12,
        },
    ];

    assert_eq!(
        progression(&unilateral, 8),
        "Left set 1: 10 of at least 12, right set 1: 12 of at least 12. Keep 20 kg."
    );
}

// @verifies REQ-1185
#[test]
fn a_step_up_names_both_loads() {
    assert_eq!(
        progression(
            &plan(ProgressionOutcome::RaiseLoad, Some(50.0), Some(52.5)),
            8
        ),
        "All sets reached their thresholds. Load goes from 50 to 52.5 kg."
    );
}

// @verifies REQ-1185
#[test]
fn a_held_load_on_a_coarse_profile_names_the_range_minimum() {
    assert_eq!(
        progression(
            &plan(
                ProgressionOutcome::HoldOnCoarseProfile,
                Some(10.0),
                Some(10.0)
            ),
            8
        ),
        "Next load would drop below 8 reps. Keep 10 kg and add reps."
    );
}

// @verifies REQ-1185
#[test]
fn the_top_of_the_profile_names_the_load() {
    assert_eq!(
        progression(
            &plan(ProgressionOutcome::TopOfProfile, Some(55.0), Some(55.0)),
            8
        ),
        "All sets reached their thresholds and 55 kg is the top of the profile."
    );
}

// @verifies REQ-1185
#[test]
fn the_repeat_level_says_so() {
    assert_eq!(repeat(), "Repeats your last session.");
}

// @verifies REQ-1185
#[test]
fn an_adapted_target_names_the_previous_set_and_the_drop() {
    let previous = PreviousSet {
        set_index: 1,
        set_side: "BILATERAL",
        repetitions: 9,
        load_value: Some(37.5),
    };

    assert_eq!(
        adapted(&previous, Some((11, 12))),
        "Set 1: 9 reps at 37.5 kg. Target follows your last session's drop from 12 to 11 reps."
    );
    assert_eq!(
        adapted(&previous, None),
        "Set 1: 9 reps at 37.5 kg. Target follows the default drop between sets."
    );
}

// @verifies REQ-1186
#[test]
fn the_step_down_names_the_range_minimum_and_both_loads() {
    assert_eq!(
        step_down(Some(50.0), 47.5, 8),
        "Two sessions stayed below 8 reps at 50 kg. 47.5 kg is the lighter option."
    );
}

// @verifies REQ-1187
#[test]
fn the_hint_names_the_other_station_in_the_entry_unit() {
    let hint = OtherStationHint {
        station_name: "Dumbbell rack".to_owned(),
        load_value: Some(30.0),
        repetition_value: Some(12),
        completed_at: "2026-03-10T09:30:00Z".to_owned(),
    };

    assert_eq!(
        other_station(&hint, Some("PER_SIDE")),
        "No history at this station. Last time at Dumbbell rack: 12 reps at 15 kg."
    );
}
