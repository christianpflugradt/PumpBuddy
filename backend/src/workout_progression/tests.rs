use std::collections::HashMap;

use super::{
    ProgressionEntryPoint, compute_workout_progress, enough_data_for_load_progression,
    enough_data_for_progression, has_required_coverage,
};

// @verifies REQ-0013
#[test]
fn enough_data_for_progression_is_true_for_reps_entry_point() {
    assert!(enough_data_for_progression(ProgressionEntryPoint::Reps));
}

// @verifies REQ-0014
#[test]
fn enough_data_for_progression_is_false_for_load_entry_point() {
    assert!(!enough_data_for_progression(ProgressionEntryPoint::Load));
}

// @verifies REQ-0011
#[test]
fn coverage_gate_requires_at_least_eighty_percent_for_each_set_index() {
    let mut coverage = HashMap::new();
    coverage.insert(1, 8);
    coverage.insert(2, 7);

    assert!(!has_required_coverage(10, 2, &coverage));

    coverage.insert(2, 8);
    assert!(has_required_coverage(10, 2, &coverage));
}

// @verifies REQ-0014
#[test]
fn dedicated_load_progression_entrypoint_returns_false() {
    assert!(!enough_data_for_load_progression());
}

// @verifies REQ-0007
#[test]
fn workout_progress_clamps_ratios_and_averages_only_covered_exercises() {
    let exercise_scores = HashMap::from([
        ("a".to_owned(), Some(200)),
        ("b".to_owned(), Some(50)),
        ("c".to_owned(), Some(100)),
        ("d".to_owned(), Some(75)),
    ]);
    let baselines = HashMap::from([
        ("a".to_owned(), 100),
        ("b".to_owned(), 100),
        ("c".to_owned(), 100),
    ]);

    let progress = compute_workout_progress(&exercise_scores, &baselines)
        .expect("strict-majority covered workout should produce progress");

    let expected = (1.20 + 0.70 + 1.00) / 3.0;
    assert!((progress - expected).abs() < 1e-9);
}

// @verifies REQ-0008
#[test]
fn workout_progress_requires_strict_majority_for_even_exercise_counts() {
    let exercise_scores = HashMap::from([
        ("a".to_owned(), Some(100)),
        ("b".to_owned(), Some(100)),
        ("c".to_owned(), Some(100)),
        ("d".to_owned(), Some(100)),
    ]);
    let baselines = HashMap::from([("a".to_owned(), 100), ("b".to_owned(), 100)]);

    assert!(
        compute_workout_progress(&exercise_scores, &baselines).is_none(),
        "2/4 covered must fail strict-majority coverage"
    );
}

// @verifies REQ-0008
#[test]
fn workout_progress_requires_strict_majority_for_odd_exercise_counts() {
    let exercise_scores = HashMap::from([
        ("a".to_owned(), Some(100)),
        ("b".to_owned(), Some(100)),
        ("c".to_owned(), Some(100)),
        ("d".to_owned(), Some(100)),
        ("e".to_owned(), Some(100)),
    ]);

    let two_of_five_baselines = HashMap::from([("a".to_owned(), 100), ("b".to_owned(), 100)]);
    assert!(
        compute_workout_progress(&exercise_scores, &two_of_five_baselines).is_none(),
        "2/5 covered must fail strict-majority coverage"
    );

    let three_of_five_baselines = HashMap::from([
        ("a".to_owned(), 100),
        ("b".to_owned(), 100),
        ("c".to_owned(), 100),
    ]);
    assert!(
        compute_workout_progress(&exercise_scores, &three_of_five_baselines).is_some(),
        "3/5 covered must pass strict-majority coverage"
    );
}

// @verifies REQ-0009
#[test]
fn workout_progress_excludes_missing_baselines_from_average_but_counts_toward_gate() {
    let exercise_scores = HashMap::from([
        ("a".to_owned(), Some(120)),
        ("b".to_owned(), Some(80)),
        ("c".to_owned(), Some(100)),
        ("d".to_owned(), Some(60)),
        ("e".to_owned(), Some(200)),
    ]);
    let baselines = HashMap::from([
        ("a".to_owned(), 100),
        ("b".to_owned(), 100),
        ("c".to_owned(), 100),
    ]);

    let progress = compute_workout_progress(&exercise_scores, &baselines)
        .expect("3/5 covered should produce progress");

    let expected = (1.20 + 0.80 + 1.00) / 3.0;
    assert!((progress - expected).abs() < 1e-9);
}

// @verifies REQ-0010
#[test]
fn workout_progress_returns_unrounded_raw_numeric_value() {
    let exercise_scores = HashMap::from([
        ("a".to_owned(), Some(100)),
        ("b".to_owned(), Some(70)),
        ("c".to_owned(), Some(90)),
    ]);
    let baselines = HashMap::from([
        ("a".to_owned(), 100),
        ("b".to_owned(), 90),
        ("c".to_owned(), 100),
    ]);

    let progress = compute_workout_progress(&exercise_scores, &baselines)
        .expect("3/3 covered should produce progress");

    let expected = (1.00 + (70.0 / 90.0) + 0.90) / 3.0;
    assert!((progress - expected).abs() < 1e-9);
    assert_ne!(
        progress, 0.89,
        "backend must return raw value without display rounding"
    );
}

// @verifies REQ-0007
#[test]
fn workout_progress_respects_exact_clamp_boundaries() {
    let exercise_scores = HashMap::from([
        ("a".to_owned(), Some(70)),
        ("b".to_owned(), Some(120)),
        ("c".to_owned(), Some(100)),
    ]);
    let baselines = HashMap::from([
        ("a".to_owned(), 100),
        ("b".to_owned(), 100),
        ("c".to_owned(), 100),
    ]);

    let progress = compute_workout_progress(&exercise_scores, &baselines)
        .expect("3/3 covered should produce progress");
    let expected = (0.70 + 1.20 + 1.00) / 3.0;
    assert!((progress - expected).abs() < 1e-9);
}

// @verifies REQ-0008
#[test]
fn workout_progress_is_absent_without_exercises() {
    let baselines = HashMap::from([("a".to_owned(), 100)]);

    assert_eq!(compute_workout_progress(&HashMap::new(), &baselines), None);
}

// @verifies REQ-0012
#[test]
fn coverage_gate_is_never_met_without_matched_workouts_or_set_positions() {
    let coverage = HashMap::from([(1, 10), (2, 10)]);

    assert!(!has_required_coverage(0, 2, &coverage));
    assert!(!has_required_coverage(-1, 2, &coverage));
    assert!(!has_required_coverage(10, 0, &coverage));
}
