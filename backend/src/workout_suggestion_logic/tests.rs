use super::{
    FORMULA_BASELINE_LOAD_KG, FREE_MODE_DEFAULT_LOAD_KG, HistoricalProgressionSample,
    LoadStepDirection, SuggestedSetInput, build_suggested_set, clamp_profile_loads_to_max,
    default_suggested_set, derive_last_current, derive_next_set_plan,
    map_suggestion_to_station_profile, profile_start_suggested_set, progression_rep_bounds,
    should_use_historical_suggestion_rules, snap_to_profile_load, step_profile_load,
    suggest_profile_start_load,
};
use crate::domain::{ActiveWorkoutSet, CompletedActiveWorkoutSet};

// @verifies REQ-0018
#[test]
fn step_profile_load_moves_between_adjacent_values_for_non_uniform_steps() {
    let loads = [5.0, 12.5, 20.0, 27.5, 40.0];

    assert_eq!(
        step_profile_load(&loads, 20.0, LoadStepDirection::Increase),
        Some(27.5)
    );
    assert_eq!(
        step_profile_load(&loads, 20.0, LoadStepDirection::Decrease),
        Some(12.5)
    );
    assert_eq!(
        step_profile_load(&loads, 21.2, LoadStepDirection::Increase),
        Some(27.5)
    );
    assert_eq!(
        step_profile_load(&loads, 21.2, LoadStepDirection::Decrease),
        Some(20.0)
    );
}

// @verifies REQ-0019
#[test]
fn step_profile_load_clamps_at_profile_boundaries() {
    let loads = [10.0, 15.0, 20.0];

    assert_eq!(
        step_profile_load(&loads, 2.0, LoadStepDirection::Decrease),
        Some(10.0)
    );
    assert_eq!(
        step_profile_load(&loads, 2.0, LoadStepDirection::Increase),
        Some(10.0)
    );
    assert_eq!(
        step_profile_load(&loads, 99.0, LoadStepDirection::Decrease),
        Some(20.0)
    );
    assert_eq!(
        step_profile_load(&loads, 99.0, LoadStepDirection::Increase),
        Some(20.0)
    );
}

// @verifies REQ-0019
#[test]
fn step_profile_load_honors_both_directions_at_exact_bounds() {
    let loads = [10.0, 15.0, 20.0];

    assert_eq!(
        step_profile_load(&loads, 10.0, LoadStepDirection::Decrease),
        Some(10.0)
    );
    assert_eq!(
        step_profile_load(&loads, 10.0, LoadStepDirection::Increase),
        Some(15.0)
    );
    assert_eq!(
        step_profile_load(&loads, 20.0, LoadStepDirection::Decrease),
        Some(15.0)
    );
    assert_eq!(
        step_profile_load(&loads, 20.0, LoadStepDirection::Increase),
        Some(20.0)
    );
}

// @verifies REQ-0015
#[test]
fn profile_start_suggestion_for_bounded_discrete_uses_near_thirty_percent() {
    let bounded_discrete = [5.0, 12.5, 20.0, 27.5, 40.0];
    let suggested = profile_start_suggested_set(&bounded_discrete, "REPS")
        .expect("bounded discrete profile should produce suggestion");

    assert_eq!(suggested.load_value, 12.5);
    assert_eq!(suggested.repetition_value, Some(10));
}

// @verifies REQ-0016
#[test]
fn profile_start_suggestion_for_formula_uses_twenty_or_next_above_twenty() {
    let with_20 = [10.0, 15.0, FORMULA_BASELINE_LOAD_KG, 25.0];
    let suggested_with_20 = profile_start_suggested_set(&with_20, "REPS")
        .expect("formula profile with 20 should produce suggestion");
    assert_eq!(suggested_with_20.load_value, FORMULA_BASELINE_LOAD_KG);

    let without_20 = [7.5, 12.5, 17.5, 22.5, 27.5];
    let suggested_without_20 = profile_start_suggested_set(&without_20, "REPS")
        .expect("formula profile without 20 should produce suggestion");
    assert_eq!(suggested_without_20.load_value, 22.5);
}

// @verifies REQ-0024
#[test]
fn default_suggested_set_for_secs_omits_repetition_value() {
    let suggested = default_suggested_set("SECS");
    assert_eq!(suggested.repetition_value, None);
}

// @verifies REQ-0020
#[test]
fn snap_to_profile_load_picks_nearest_valid_load_for_intermediate_values() {
    let loads = [5.0, 12.5, 20.0, 27.5, 40.0];

    assert_eq!(snap_to_profile_load(&loads, 21.2), Some(20.0));
    assert_eq!(snap_to_profile_load(&loads, 24.9), Some(27.5));
    assert_eq!(snap_to_profile_load(&loads, 27.5), Some(27.5));
}

// @verifies REQ-0020
#[test]
fn snap_to_profile_load_uses_lower_value_on_exact_tie() {
    let loads = [10.0, 15.0];
    assert_eq!(snap_to_profile_load(&loads, 12.5), Some(10.0));
}

// @verifies REQ-0021
#[test]
fn snap_to_profile_load_returns_profile_member_for_near_equal_input() {
    let loads = [10.0, 12.5, 15.0];
    assert_eq!(snap_to_profile_load(&loads, 10.0 + 5e-10), Some(10.0));
}

// @verifies REQ-0021
#[test]
fn snap_to_profile_load_is_stable_for_float_adjacent_inputs() {
    let loads = [20.0, 22.5, 25.0];
    assert_eq!(snap_to_profile_load(&loads, 20.0), Some(20.0));
    assert_eq!(snap_to_profile_load(&loads, 20.0 + 1e-10), Some(20.0));
}

// @verifies REQ-0025
#[test]
fn map_suggestion_to_station_profile_keeps_total_mode_behavior() {
    let suggestion = ActiveWorkoutSet {
        set_index: 1,
        set_side: "BILATERAL".to_owned(),
        load_value: 31.2,
        repetition_value: Some(8),
    };
    let profile_loads = [10.0, 12.5, 15.0, 20.0, 30.0];

    let mapped =
        map_suggestion_to_station_profile(suggestion, Some("TOTAL"), &profile_loads, false);
    assert_eq!(mapped.load_value, 30.0);
    assert_eq!(mapped.repetition_value, Some(8));
}

// @verifies REQ-0026
#[test]
fn map_suggestion_to_station_profile_converts_per_side_and_returns_canonical_total() {
    let suggestion = ActiveWorkoutSet {
        set_index: 1,
        set_side: "BILATERAL".to_owned(),
        load_value: 31.2,
        repetition_value: Some(8),
    };
    let profile_loads = [10.0, 12.5, 15.0, 20.0, 30.0];

    let mapped =
        map_suggestion_to_station_profile(suggestion, Some("PER_SIDE"), &profile_loads, false);
    assert_eq!(mapped.load_value, 30.0);
    assert_eq!(mapped.repetition_value, Some(8));
}

// @verifies REQ-0027
#[test]
fn map_suggestion_to_station_profile_preserves_per_side_profile_units_for_start_suggestions() {
    let suggestion = ActiveWorkoutSet {
        set_index: 1,
        set_side: "BILATERAL".to_owned(),
        load_value: 12.5,
        repetition_value: Some(10),
    };
    let profile_loads = [2.5, 6.25, 12.5, 17.5];

    let mapped =
        map_suggestion_to_station_profile(suggestion, Some("PER_SIDE"), &profile_loads, true);
    assert_eq!(mapped.load_value, 25.0);
    assert_eq!(mapped.repetition_value, Some(10));
}

// @verifies REQ-0028
#[test]
fn map_suggestion_to_station_profile_falls_back_to_nearest_lower_clamped_load() {
    let suggestion = ActiveWorkoutSet {
        set_index: 1,
        set_side: "BILATERAL".to_owned(),
        load_value: 230.0,
        repetition_value: Some(8),
    };
    let clamped_profile_loads = [185.0, 195.0];

    let mapped =
        map_suggestion_to_station_profile(suggestion, Some("TOTAL"), &clamped_profile_loads, false);
    assert_eq!(mapped.load_value, 195.0);
    assert_eq!(mapped.repetition_value, Some(8));
}

// @verifies REQ-0038
#[test]
fn derive_next_set_plan_preserves_unilateral_side_sequence() {
    let completed = [CompletedActiveWorkoutSet {
        set_index: 2,
        set_side: "LEFT".to_owned(),
        load_value: Some(10.0),
        repetition_value: Some(8),
    }];

    let plan = derive_next_set_plan(Some("UNILATERAL"), &completed);

    assert_eq!(plan.set_index, 2);
    assert_eq!(plan.set_side, "RIGHT");
}

// @verifies REQ-0035
#[test]
fn build_suggested_set_preserves_timed_sets_without_repetition_value() {
    let suggested = build_suggested_set(SuggestedSetInput {
        repetition_kind: "SECS",
        selected_station_id: None,
        load_input_mode: None,
        profile_loads: &[],
        from_rules: Some(ActiveWorkoutSet {
            set_index: 1,
            set_side: "BILATERAL".to_owned(),
            load_value: 10.0,
            repetition_value: Some(30),
        }),
        no_load_option_selection: false,
        no_load_prior_repetition_value: None,
        enough_data_for_load_progression: false,
        rep_min: None,
        rep_max: None,
        previous_session: None,
        started_at_unix_micros: 0,
        set_index: 1,
        set_side: "BILATERAL",
    });

    assert_eq!(suggested.repetition_value, None);
}

// @verifies REQ-0036
#[test]
fn build_suggested_set_preserves_stationless_timed_current_fallback_without_prior_history() {
    let suggested = build_suggested_set(SuggestedSetInput {
        repetition_kind: "SECS",
        selected_station_id: None,
        load_input_mode: None,
        profile_loads: &[],
        from_rules: Some(ActiveWorkoutSet {
            set_index: 1,
            set_side: "BILATERAL".to_owned(),
            load_value: 10.0,
            repetition_value: Some(50),
        }),
        no_load_option_selection: true,
        no_load_prior_repetition_value: None,
        enough_data_for_load_progression: false,
        rep_min: None,
        rep_max: None,
        previous_session: None,
        started_at_unix_micros: 0,
        set_index: 2,
        set_side: "BILATERAL",
    });

    assert_eq!(suggested.set_index, 2);
    assert_eq!(suggested.repetition_value, Some(50));
}

fn set(
    set_index: i32,
    set_side: &str,
    load_value: f64,
    repetition_value: Option<i32>,
) -> ActiveWorkoutSet {
    ActiveWorkoutSet {
        set_index,
        set_side: set_side.to_owned(),
        load_value,
        repetition_value,
    }
}

fn completed(
    set_index: i32,
    set_side: &str,
    load_value: Option<f64>,
    repetition_value: Option<i32>,
) -> CompletedActiveWorkoutSet {
    CompletedActiveWorkoutSet {
        set_index,
        set_side: set_side.to_owned(),
        load_value,
        repetition_value,
    }
}

fn suggestion_input<'a>(
    repetition_kind: &'a str,
    selected_station_id: Option<&'a str>,
    profile_loads: &'a [f64],
) -> SuggestedSetInput<'a> {
    SuggestedSetInput {
        repetition_kind,
        selected_station_id,
        load_input_mode: Some("TOTAL"),
        profile_loads,
        from_rules: None,
        no_load_option_selection: false,
        no_load_prior_repetition_value: None,
        enough_data_for_load_progression: false,
        rep_min: None,
        rep_max: None,
        previous_session: None,
        started_at_unix_micros: 0,
        set_index: 1,
        set_side: "BILATERAL",
    }
}

// @verifies REQ-0017
#[test]
fn profile_start_suggestion_is_absent_without_profile_loads() {
    assert_eq!(suggest_profile_start_load(&[]), None);
    assert_eq!(profile_start_suggested_set(&[], "REPS"), None);
}

// @verifies REQ-0022
#[test]
fn snapping_and_stepping_reject_empty_profiles_and_non_finite_loads() {
    let loads = [10.0, 20.0];

    assert_eq!(snap_to_profile_load(&[], 15.0), None);
    assert_eq!(snap_to_profile_load(&loads, f64::NAN), None);
    assert_eq!(
        step_profile_load(&[], 15.0, LoadStepDirection::Increase),
        None
    );
    assert_eq!(
        step_profile_load(&loads, f64::INFINITY, LoadStepDirection::Decrease),
        None
    );
}

// @verifies REQ-0023
#[test]
fn default_suggested_set_for_reps_is_one_bilateral_set_of_ten_reps_at_ten_kg() {
    assert_eq!(
        default_suggested_set("REPS"),
        set(1, "BILATERAL", 10.0, Some(10))
    );
}

// @verifies REQ-0029
#[test]
fn build_suggested_set_starts_from_the_profile_without_history() {
    let profile_loads = [5.0, 12.5, 20.0, 40.0];

    let from_profile =
        build_suggested_set(suggestion_input("REPS", Some("station"), &profile_loads));
    let without_profile = build_suggested_set(suggestion_input("REPS", Some("station"), &[]));

    assert_eq!(from_profile.load_value, 12.5);
    assert_eq!(from_profile.repetition_value, Some(10));
    assert_eq!(without_profile.load_value, FREE_MODE_DEFAULT_LOAD_KG);
}

fn last_session_suggestion(
    load: f64,
    reps: i32,
    days_ago: i64,
    bounds: (i32, i32),
) -> ActiveWorkoutSet {
    let mut input = suggestion_input("REPS", Some("station"), &[10.0, 15.0, 20.0]);
    input.rep_min = Some(bounds.0);
    input.rep_max = Some(bounds.1);
    input.previous_session = Some(HistoricalProgressionSample {
        reps,
        load_value: Some(load),
        completed_at_unix_micros: 0,
    });
    input.started_at_unix_micros =
        i64::try_from(time::Duration::days(days_ago).whole_microseconds()).unwrap();
    build_suggested_set(input)
}

// @verifies REQ-0061
#[test]
fn upper_bound_at_lowest_load_promotes_and_resets_reps() {
    assert_eq!(
        last_session_suggestion(10.0, 12, 3, (8, 12)),
        set(1, "BILATERAL", 15.0, Some(8))
    );
}

// @verifies REQ-0062
#[test]
fn below_upper_bound_adds_one_rep_with_the_same_load() {
    assert_eq!(
        last_session_suggestion(15.0, 10, 7, (8, 12)),
        set(1, "BILATERAL", 15.0, Some(11))
    );
    assert_eq!(
        last_session_suggestion(15.0, 5, 7, (8, 12)),
        set(1, "BILATERAL", 15.0, Some(6))
    );
}

// @verifies REQ-0063
#[test]
fn highest_profile_load_keeps_the_load_and_caps_reps() {
    assert_eq!(
        last_session_suggestion(20.0, 12, 3, (8, 12)),
        set(1, "BILATERAL", 20.0, Some(12))
    );
    assert_eq!(
        last_session_suggestion(20.0, 14, 3, (8, 12)),
        set(1, "BILATERAL", 20.0, Some(12))
    );
}

// @verifies REQ-0064
#[test]
fn long_gap_preserves_the_last_load_and_reps() {
    assert_eq!(
        last_session_suggestion(15.0, 12, 45, (8, 12)),
        set(1, "BILATERAL", 15.0, Some(12))
    );
    assert_eq!(
        last_session_suggestion(15.0, 7, 45, (8, 12)),
        set(1, "BILATERAL", 15.0, Some(7))
    );
}

// @verifies REQ-0065
#[test]
fn fixed_rep_target_can_progress_by_load() {
    assert_eq!(
        last_session_suggestion(10.0, 5, 3, (5, 5)),
        set(1, "BILATERAL", 15.0, Some(5))
    );
    assert_eq!(
        last_session_suggestion(10.0, 4, 3, (5, 5)),
        set(1, "BILATERAL", 10.0, Some(4))
    );
}

// @verifies REQ-0066
// @verifies REQ-0028
#[test]
fn progression_uses_a_profile_load_at_or_above_the_last_load_when_available() {
    assert_eq!(
        last_session_suggestion(11.0, 10, 3, (8, 12)),
        set(1, "BILATERAL", 15.0, Some(11))
    );
    assert_eq!(
        last_session_suggestion(21.0, 10, 3, (8, 12)),
        set(1, "BILATERAL", 20.0, Some(11))
    );
}

// @verifies REQ-0279
// @verifies REQ-0066
#[test]
fn last_session_progression_stays_within_the_clamped_profile() {
    let loads = clamp_profile_loads_to_max(&[10.0, 15.0, 20.0], 15.0, None);
    let mut input = suggestion_input("REPS", Some("station"), &loads);
    input.rep_min = Some(8);
    input.rep_max = Some(12);
    input.previous_session = Some(HistoricalProgressionSample {
        reps: 12,
        load_value: Some(20.0),
        completed_at_unix_micros: 0,
    });

    assert_eq!(
        build_suggested_set(input),
        set(1, "BILATERAL", 15.0, Some(12))
    );
}

// @verifies REQ-0282
#[test]
fn last_session_progression_applies_only_to_repetition_exercises_with_valid_bounds() {
    assert_eq!(
        progression_rep_bounds("REPS", Some(8), Some(12)),
        Some((8, 12))
    );
    assert_eq!(progression_rep_bounds("SECS", Some(8), Some(12)), None);
    assert_eq!(progression_rep_bounds("REPS", Some(12), Some(8)), None);
    assert_eq!(progression_rep_bounds("REPS", None, Some(12)), None);
}

// @verifies REQ-0037
#[test]
fn build_suggested_set_uses_prior_repetition_value_for_no_load_options() {
    let mut input = suggestion_input("SECS", None, &[]);
    input.from_rules = Some(set(1, "BILATERAL", 10.0, Some(30)));
    input.no_load_prior_repetition_value = Some(45);
    input.set_index = 3;
    input.set_side = "RIGHT";

    let suggested = build_suggested_set(input);

    assert_eq!(suggested.repetition_value, Some(45));
    assert_eq!(suggested.set_index, 3);
    assert_eq!(suggested.set_side, "RIGHT");
}

// @verifies REQ-0039
#[test]
fn derive_next_set_plan_advances_sets_in_order() {
    let plan = |mode: Option<&str>, completed_sets: &[CompletedActiveWorkoutSet]| {
        let plan = derive_next_set_plan(mode, completed_sets);
        (plan.set_index, plan.set_side)
    };

    assert_eq!(
        plan(Some("UNILATERAL"), &[completed(2, "RIGHT", None, None)]),
        (3, "LEFT".to_owned())
    );
    assert_eq!(plan(Some("UNILATERAL"), &[]), (1, "LEFT".to_owned()));
    assert_eq!(
        plan(None, &[completed(2, "BILATERAL", None, None)]),
        (3, "BILATERAL".to_owned())
    );
    assert_eq!(plan(Some("BILATERAL"), &[]), (1, "BILATERAL".to_owned()));
}

// @verifies REQ-0040
#[test]
fn derive_last_current_repeats_the_last_set_with_a_default_load_only_without_station() {
    let with_load = [completed(1, "BILATERAL", Some(30.0), Some(8))];
    let without_load = [completed(2, "BILATERAL", None, Some(8))];

    assert_eq!(
        derive_last_current(&with_load, Some("station"), "REPS"),
        Some(set(1, "BILATERAL", 30.0, Some(8)))
    );
    assert_eq!(
        derive_last_current(&without_load, None, "REPS"),
        Some(set(2, "BILATERAL", FREE_MODE_DEFAULT_LOAD_KG, Some(8)))
    );
    assert_eq!(
        derive_last_current(&without_load, Some("station"), "REPS"),
        None
    );
    assert_eq!(derive_last_current(&[], None, "REPS"), None);
}

// @verifies REQ-0041
#[test]
fn historical_suggestion_rules_apply_only_to_repetition_exercises() {
    assert!(should_use_historical_suggestion_rules("REPS"));
    assert!(!should_use_historical_suggestion_rules("SECS"));
}

// @verifies REQ-0279
#[test]
fn profile_loads_above_the_maximum_load_are_excluded() {
    assert_eq!(
        clamp_profile_loads_to_max(&[10.0, 20.0, 30.0, 40.0], 30.0, None),
        vec![10.0, 20.0, 30.0]
    );
}

// @verifies REQ-0279
// @verifies REQ-0280
#[test]
fn profile_above_the_maximum_load_keeps_only_the_lowest_profile_load() {
    assert_eq!(
        clamp_profile_loads_to_max(&[200.0, 120.0, 400.0], 100.0, None),
        vec![120.0]
    );
}

// @verifies REQ-0279
#[test]
fn per_side_profile_loads_are_compared_as_total_loads() {
    assert_eq!(
        clamp_profile_loads_to_max(&[20.0, 40.0, 50.0, 80.0], 100.0, Some("PER_SIDE")),
        vec![20.0, 40.0, 50.0]
    );
}
