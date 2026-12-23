use super::{
    PastSession, ProgressionInput, ProgressionOutcome, ProgressionPlan, RecordedSet, SetTarget,
    extrapolate_target, plan_double_progression, repetition_threshold,
};

fn set(set_index: i32, load_value: f64, reps: i32) -> RecordedSet<'static> {
    side_set(set_index, "BILATERAL", load_value, reps)
}

fn side_set(
    set_index: i32,
    set_side: &'static str,
    load_value: f64,
    reps: i32,
) -> RecordedSet<'static> {
    RecordedSet {
        set_index,
        set_side,
        load_value: Some(load_value),
        reps,
    }
}

fn input<'a>(
    (rep_min, rep_max): (i32, i32),
    profile_loads: &'a [f64],
    last_session: &'a [RecordedSet<'a>],
) -> ProgressionInput<'a> {
    ProgressionInput {
        rep_min,
        rep_max,
        target_sets: None,
        set_drop: crate::domain::SuggestionPreferences::default().set_drop(),
        timed: false,
        profile_loads,
        sessions: vec![past(last_session)],
    }
}

fn past<'a>(sets: &[RecordedSet<'a>]) -> PastSession<'a> {
    PastSession {
        sets: sets.to_vec(),
        declined_raise: false,
    }
}

fn plan(input: &ProgressionInput<'_>) -> ProgressionPlan {
    plan_double_progression(input).unwrap_or_else(|| ProgressionPlan {
        load_value: None,
        targets: Vec::new(),
        outcome: ProgressionOutcome::RaiseRepetitions,
    })
}

fn targets(side: &str, reps: &[i32]) -> Vec<SetTarget> {
    (1..)
        .zip(reps)
        .map(|(set_index, reps)| SetTarget {
            set_index,
            set_side: side.to_owned(),
            reps: *reps,
        })
        .collect()
}

fn bilateral(reps: &[i32]) -> Vec<SetTarget> {
    targets("BILATERAL", reps)
}

// @verifies REQ-1165
#[test]
fn lighter_first_set_does_not_count_and_the_rest_is_renumbered() {
    let session = [set(1, 30.0, 12), set(2, 50.0, 20), set(3, 50.0, 18)];

    let result = plan(&input((10, 20), &[50.0], &session));

    assert_eq!(result.load_value, Some(50.0));
    assert_eq!(result.outcome, ProgressionOutcome::TopOfProfile);
    assert_eq!(result.targets, bilateral(&[20, 18]));
}

// @verifies REQ-1165
#[test]
fn tie_between_two_loads_uses_the_higher_load() {
    let session = [
        set(1, 40.0, 10),
        set(2, 40.0, 10),
        set(3, 50.0, 8),
        set(4, 50.0, 7),
    ];

    let result = plan(&input((6, 10), &[40.0, 50.0, 60.0], &session));

    assert_eq!(result.load_value, Some(50.0));
    assert_eq!(result.targets, bilateral(&[9, 8]));
}

// @verifies REQ-1165
#[test]
fn counted_sets_are_renumbered_per_side() {
    let session = [
        side_set(1, "LEFT", 20.0, 12),
        side_set(1, "RIGHT", 20.0, 12),
        side_set(2, "LEFT", 25.0, 9),
        side_set(2, "RIGHT", 25.0, 8),
        side_set(3, "LEFT", 25.0, 8),
        side_set(3, "RIGHT", 25.0, 7),
    ];

    let result = plan(&input((6, 10), &[20.0, 25.0, 30.0], &session));

    assert_eq!(result.load_value, Some(25.0));
    let mut expected = targets("LEFT", &[10, 9]);
    expected.extend(targets("RIGHT", &[9, 8]));
    assert_eq!(result.targets, expected);
}

// @verifies REQ-1166
#[test]
fn thresholds_drop_relative_to_the_range_maximum() {
    let thresholds = |rep_min, rep_max, sets| {
        (1..=sets)
            .map(|k| {
                repetition_threshold(
                    rep_min,
                    rep_max,
                    crate::domain::SuggestionPreferences::default().set_drop(),
                    k,
                )
            })
            .collect::<Vec<_>>()
    };

    assert_eq!(thresholds(10, 20, 2), [20, 18]);
    assert_eq!(thresholds(6, 10, 3), [10, 9, 8]);
    assert_eq!(thresholds(10, 12, 4), [12, 11, 10, 10]);
    assert_eq!(thresholds(8, 8, 3), [8, 8, 8]);
}

// @verifies REQ-1167
#[test]
fn criterion_is_met_when_each_required_set_reached_its_threshold() {
    let session = [set(1, 50.0, 20), set(2, 50.0, 18)];

    let result = plan(&input((10, 20), &[50.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::TopOfProfile);
}

// @verifies REQ-1167
#[test]
fn criterion_needs_the_target_number_of_sets() {
    let session = [set(1, 50.0, 20), set(2, 50.0, 18)];
    let mut planned = input((10, 20), &[50.0], &session);
    planned.target_sets = Some(3);

    assert_eq!(plan(&planned).outcome, ProgressionOutcome::RaiseRepetitions);
}

// @verifies REQ-1167
#[test]
fn criterion_needs_at_least_two_sets_without_a_target() {
    let session = [set(1, 50.0, 20)];

    let result = plan(&input((10, 20), &[50.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::RaiseRepetitions);
    assert_eq!(result.targets.len(), 2);
}

// @verifies REQ-1167
#[test]
fn sets_beyond_the_required_number_are_not_checked() {
    let session = [set(1, 50.0, 20), set(2, 50.0, 18), set(3, 50.0, 5)];
    let mut planned = input((10, 20), &[50.0], &session);
    planned.target_sets = Some(2);

    let result = plan(&planned);

    assert_eq!(result.outcome, ProgressionOutcome::TopOfProfile);
    assert_eq!(result.targets, bilateral(&[20, 18]));
}

// @verifies REQ-1167
// @verifies REQ-1168
#[test]
fn unilateral_series_needs_both_sides_to_meet_the_criterion() {
    let session = [
        side_set(1, "LEFT", 30.0, 20),
        side_set(1, "RIGHT", 30.0, 20),
        side_set(2, "LEFT", 30.0, 18),
        side_set(2, "RIGHT", 30.0, 15),
    ];

    let result = plan(&input((10, 20), &[30.0, 35.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::RaiseRepetitions);
    assert_eq!(result.load_value, Some(30.0));
    let mut expected = targets("LEFT", &[20, 18]);
    expected.extend(targets("RIGHT", &[20, 16]));
    assert_eq!(result.targets, expected);
}

// @verifies REQ-1167
#[test]
fn unilateral_series_with_one_side_only_does_not_meet_the_criterion() {
    let session = [side_set(1, "LEFT", 30.0, 20), side_set(2, "LEFT", 30.0, 18)];

    let result = plan(&input((10, 20), &[30.0, 35.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::RaiseRepetitions);
}

// @verifies REQ-1168
#[test]
fn below_the_criterion_each_set_gains_one_repetition_up_to_its_threshold() {
    let session = [set(1, 50.0, 20), set(2, 50.0, 12)];

    let result = plan(&input((10, 20), &[45.0, 50.0, 55.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::RaiseRepetitions);
    assert_eq!(result.load_value, Some(50.0));
    assert_eq!(result.targets, bilateral(&[20, 13]));
}

// @verifies REQ-1168
#[test]
fn equal_bounds_keep_every_target_at_the_bound() {
    let session = [set(1, 20.0, 8), set(2, 20.0, 7)];

    let result = plan(&input((8, 8), &[20.0, 22.5], &session));

    assert_eq!(result.outcome, ProgressionOutcome::RaiseRepetitions);
    assert_eq!(result.targets, bilateral(&[8, 8]));
}

// @verifies REQ-1169
#[test]
fn met_criterion_raises_the_load_when_the_estimate_stays_in_the_range() {
    let session = [set(1, 45.0, 20), set(2, 45.0, 18)];

    let result = plan(&input((10, 20), &[40.0, 45.0, 50.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::RaiseLoad);
    assert_eq!(result.load_value, Some(50.0));
    assert_eq!(result.targets, bilateral(&[15, 13]));
}

// @verifies REQ-1169
#[test]
fn raised_load_targets_stay_between_the_minimum_and_the_threshold() {
    let session = [set(1, 100.0, 20), set(2, 100.0, 18)];

    let result = plan(&input((15, 20), &[100.0, 101.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::RaiseLoad);
    assert_eq!(result.load_value, Some(101.0));
    assert_eq!(result.targets, bilateral(&[19, 17]));

    let session = [set(1, 50.0, 30), set(2, 50.0, 18)];
    let result = plan(&input((10, 20), &[50.0, 55.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::RaiseLoad);
    assert_eq!(result.targets, bilateral(&[20, 13]));
}

// @verifies REQ-1170
#[test]
fn met_criterion_holds_the_load_when_the_next_load_is_too_far() {
    let session = [set(1, 20.0, 12), set(2, 20.0, 11)];

    let result = plan(&input((8, 12), &[20.0, 30.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::HoldOnCoarseProfile);
    assert_eq!(result.load_value, Some(20.0));
    assert_eq!(result.targets, bilateral(&[12, 12]));
}

// @verifies REQ-1170
#[test]
fn a_held_load_moves_the_remaining_repetitions_into_the_later_sets() {
    let session = [set(1, 40.0, 10), set(2, 40.0, 9), set(3, 40.0, 8)];

    let result = plan(&input((6, 10), &[40.0, 45.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::HoldOnCoarseProfile);
    assert_eq!(result.targets, bilateral(&[10, 10, 9]));
}

// @verifies REQ-1169
#[test]
fn a_series_at_the_range_maximum_steps_up_despite_a_coarse_profile() {
    let session = [set(1, 40.0, 10), set(2, 40.0, 10), set(3, 40.0, 10)];

    let result = plan(&input((6, 10), &[40.0, 45.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::RaiseLoad);
    assert_eq!(result.load_value, Some(45.0));
    assert_eq!(result.targets, bilateral(&[6, 6, 6]));
}

// @verifies REQ-1171
#[test]
fn met_criterion_at_the_highest_load_targets_the_thresholds() {
    let session = [set(1, 30.0, 14), set(2, 30.0, 11)];

    let result = plan(&input((8, 12), &[20.0, 30.0], &session));

    assert_eq!(result.outcome, ProgressionOutcome::TopOfProfile);
    assert_eq!(result.load_value, Some(30.0));
    assert_eq!(result.targets, bilateral(&[12, 11]));
}

// @verifies REQ-1171
#[test]
fn met_criterion_without_loads_targets_the_thresholds() {
    let session = [
        RecordedSet {
            set_index: 1,
            set_side: "BILATERAL",
            load_value: None,
            reps: 12,
        },
        RecordedSet {
            set_index: 2,
            set_side: "BILATERAL",
            load_value: None,
            reps: 11,
        },
    ];

    let result = plan(&input((8, 12), &[], &session));

    assert_eq!(result.outcome, ProgressionOutcome::TopOfProfile);
    assert_eq!(result.load_value, None);
    assert_eq!(result.targets, bilateral(&[12, 11]));
}

// @verifies REQ-1172
#[test]
fn weakest_set_below_the_minimum_twice_lowers_the_load() {
    let last = [set(1, 25.0, 9), set(2, 25.0, 7)];
    let previous = [set(1, 25.0, 8), set(2, 25.0, 6)];
    let mut planned = input((8, 12), &[20.0, 25.0, 30.0], &last);
    planned.sessions.push(past(&previous));

    let result = plan(&planned);

    assert_eq!(result.outcome, ProgressionOutcome::LowerLoad);
    assert_eq!(result.load_value, Some(20.0));
    assert_eq!(result.targets, bilateral(&[12, 11]));
}

// @verifies REQ-1172
#[test]
fn lowering_needs_both_sessions_below_the_minimum_at_the_same_load() {
    let last = [set(1, 25.0, 9), set(2, 25.0, 7)];
    let profile = [20.0, 25.0, 30.0];
    let outcome = |previous: &[RecordedSet<'_>], profile: &[f64]| {
        let mut planned = input((8, 12), profile, &last);
        planned.sessions.push(past(previous));
        plan(&planned).outcome
    };

    assert_eq!(
        outcome(&[set(1, 25.0, 9), set(2, 25.0, 8)], &profile),
        ProgressionOutcome::RaiseRepetitions
    );
    assert_eq!(
        outcome(&[set(1, 30.0, 8), set(2, 30.0, 6)], &profile),
        ProgressionOutcome::RaiseRepetitions
    );
    assert_eq!(
        outcome(&[set(1, 25.0, 8), set(2, 25.0, 6)], &[25.0, 30.0]),
        ProgressionOutcome::RaiseRepetitions
    );
    assert_eq!(
        plan(&input((8, 12), &profile, &last)).outcome,
        ProgressionOutcome::RaiseRepetitions
    );
}

// @verifies REQ-1173
#[test]
fn sets_beyond_the_last_session_follow_the_set_drop() {
    let session = [set(1, 50.0, 15), set(2, 50.0, 12)];
    let mut planned = input((10, 20), &[50.0, 55.0], &session);
    planned.target_sets = Some(3);

    let result = plan(&planned);

    assert_eq!(result.outcome, ProgressionOutcome::RaiseRepetitions);
    assert_eq!(result.targets, bilateral(&[16, 13, 12]));
}

// @verifies REQ-1173
#[test]
fn extrapolated_targets_are_at_least_one() {
    assert_eq!(
        extrapolate_target(
            18,
            3,
            crate::domain::SuggestionPreferences::default().set_drop()
        ),
        16
    );
    assert_eq!(extrapolate_target(1, 3, 0.5), 1);
    assert_eq!(extrapolate_target(5, 4, 0.5), 1);
}

// @verifies REQ-1205
#[test]
fn timed_targets_rise_by_five_seconds_up_to_the_threshold() {
    let session = [set(1, 20.0, 50), set(2, 20.0, 40)];
    let mut planned = input((30, 60), &[20.0, 25.0], &session);
    planned.timed = true;

    let result = plan(&planned);

    assert_eq!(result.outcome, ProgressionOutcome::RaiseRepetitions);
    assert_eq!(result.load_value, Some(20.0));
    assert_eq!(result.targets, bilateral(&[55, 45]));
}

// @verifies REQ-1205
#[test]
fn timed_load_step_up_scales_the_seconds_with_the_load() {
    let session = [set(1, 20.0, 60), set(2, 20.0, 54)];
    let mut planned = input((30, 60), &[20.0, 25.0], &session);
    planned.timed = true;

    let result = plan(&planned);

    assert_eq!(result.outcome, ProgressionOutcome::RaiseLoad);
    assert_eq!(result.load_value, Some(25.0));
    assert_eq!(result.targets, bilateral(&[48, 43]));
}

#[test]
fn empty_last_session_gives_no_plan() {
    assert_eq!(
        plan_double_progression(&input((10, 20), &[50.0], &[])),
        None
    );
}
