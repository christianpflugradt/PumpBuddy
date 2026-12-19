use super::{
    FORMULA_BASELINE_LOAD_KG, FREE_MODE_DEFAULT_LOAD_KG, LoadStepDirection, NextSetPlan,
    clamp_profile_loads_to_max, derive_next_set_plan, free_mode_suggested_set,
    snap_canonical_load_to_profile, snap_to_profile_load, step_profile_load,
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
    assert_eq!(suggest_profile_start_load(&bounded_discrete), Some(12.5));
}

// @verifies REQ-0016
#[test]
fn profile_start_suggestion_for_formula_uses_twenty_or_next_above_twenty() {
    let with_20 = [10.0, 15.0, FORMULA_BASELINE_LOAD_KG, 25.0];
    assert_eq!(
        suggest_profile_start_load(&with_20),
        Some(FORMULA_BASELINE_LOAD_KG)
    );

    let without_20 = [7.5, 12.5, 17.5, 22.5, 27.5];
    assert_eq!(suggest_profile_start_load(&without_20), Some(22.5));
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
fn total_load_station_snaps_without_unit_conversion() {
    let profile_loads = [10.0, 12.5, 15.0, 20.0, 30.0];

    assert_eq!(
        snap_canonical_load_to_profile(31.2, Some("TOTAL"), &profile_loads),
        Some(30.0)
    );
}

// @verifies REQ-0026
#[test]
fn per_side_station_halves_before_snapping_and_returns_the_canonical_total() {
    let profile_loads = [10.0, 12.5, 15.0, 20.0, 30.0];

    assert_eq!(
        snap_canonical_load_to_profile(31.2, Some("PER_SIDE"), &profile_loads),
        Some(30.0)
    );
}

// @verifies REQ-0028
#[test]
fn load_above_the_profile_maps_to_the_highest_profile_load() {
    let clamped_profile_loads = [185.0, 195.0];

    assert_eq!(
        snap_canonical_load_to_profile(230.0, Some("TOTAL"), &clamped_profile_loads),
        Some(195.0)
    );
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

// @verifies REQ-0017
#[test]
fn profile_start_suggestion_is_absent_without_profile_loads() {
    assert_eq!(suggest_profile_start_load(&[]), None);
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

fn next_set(set_index: i32, set_side: &str) -> NextSetPlan {
    NextSetPlan {
        set_index,
        set_side: set_side.to_owned(),
    }
}

// @verifies REQ-0277
#[test]
fn free_mode_repeats_the_last_set_of_the_current_workout() {
    let completed_sets = [completed(1, "BILATERAL", Some(30.0), Some(8))];

    assert_eq!(
        free_mode_suggested_set(&completed_sets, "REPS", next_set(2, "BILATERAL")),
        ActiveWorkoutSet {
            set_index: 2,
            set_side: "BILATERAL".to_owned(),
            load_value: Some(30.0),
            repetition_value: Some(8),
            basis: crate::domain::SuggestionBasis::None,
            explanation: None,
            alternative: None,
            other_station_hint: None,
        }
    );
}

// @verifies REQ-0277
#[test]
fn free_mode_without_a_set_uses_the_default_load() {
    let suggested = free_mode_suggested_set(&[], "REPS", next_set(1, "BILATERAL"));
    let without_load = free_mode_suggested_set(
        &[completed(1, "BILATERAL", None, Some(8))],
        "REPS",
        next_set(2, "BILATERAL"),
    );

    assert_eq!(suggested.load_value, Some(FREE_MODE_DEFAULT_LOAD_KG));
    assert_eq!(without_load.load_value, Some(FREE_MODE_DEFAULT_LOAD_KG));
}
