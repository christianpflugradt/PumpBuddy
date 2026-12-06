use super::{ExercisePerformanceSample, StrengthSampleSetRow};
use super::{
    FirstSetSummary, build_workout_exercises_performance_groups, compute_performance_score,
    first_set_display,
};
use crate::domain::{
    NewWorkoutSet, WorkoutExercisesPerformanceGroup, WorkoutExercisesPerformanceRow,
};
use std::collections::HashMap;

fn set(load_canonical_kg: Option<f64>, repetition_value: Option<i32>) -> NewWorkoutSet {
    NewWorkoutSet {
        set_index: 1,
        set_side: "BILATERAL".to_owned(),
        repetition_kind: None,
        repetition_value,
        load_display_value: load_canonical_kg,
        load_display_unit: "kg".to_owned(),
        load_canonical_kg,
        completed_at: None,
    }
}

// @verifies REQ-0001
#[test]
fn performance_score_uses_weighted_load_when_available() {
    let sets = [set(Some(12.5), Some(8)), set(Some(15.0), Some(6))];

    assert_eq!(compute_performance_score(&sets, "REPS"), Some(190));
}

// @verifies REQ-0002
#[test]
fn performance_score_falls_back_to_total_repetition_value() {
    let sets = [set(None, Some(8)), set(None, Some(6))];

    assert_eq!(compute_performance_score(&sets, "REPS"), Some(14));
}

// @verifies REQ-0003
#[test]
fn performance_score_returns_none_without_usable_set_data() {
    let sets = [set(Some(10.0), None), set(None, None)];

    assert_eq!(compute_performance_score(&sets, "REPS"), None);
}

// @verifies REQ-0043, REQ-0044
#[test]
fn first_set_display_preserves_repetition_kind_and_compact_load_formatting() {
    let summary = FirstSetSummary {
        load_kg: Some(12.5),
        repetition_value: Some(30),
    };

    assert_eq!(
        first_set_display(Some(&summary), "SECS"),
        "12.5 kg x 30 secs"
    );
    assert_eq!(first_set_display(None, "REPS"), "No set data");
}

// @verifies REQ-0047, REQ-0043
#[test]
fn performance_groups_build_gray_projection_when_scored_entries_are_under_gate() {
    let samples = vec![
        ExercisePerformanceSample {
            workout_id: "w1".to_owned(),
            workout_exercise_id: "we1".to_owned(),
            variant_id: "v1".to_owned(),
            exercise_name: "Press".to_owned(),
            variant_name: "Machine".to_owned(),
            station_id: Some("s1".to_owned()),
            completed_at: "2026-01-01T00:00:00Z".to_owned(),
            completed_at_ordering: "2026-01-01T00:00:00Z".to_owned(),
            last_performed_days_ago: 1,
            exercise_position: 1,
            repetition_kind: "REPS".to_owned(),
            performance_score: Some(100),
            baseline: Some(100),
        },
        ExercisePerformanceSample {
            workout_id: "w2".to_owned(),
            workout_exercise_id: "we2".to_owned(),
            variant_id: "v1".to_owned(),
            exercise_name: "Press".to_owned(),
            variant_name: "Machine".to_owned(),
            station_id: Some("s1".to_owned()),
            completed_at: "2026-01-02T00:00:00Z".to_owned(),
            completed_at_ordering: "2026-01-02T00:00:00Z".to_owned(),
            last_performed_days_ago: 0,
            exercise_position: 1,
            repetition_kind: "REPS".to_owned(),
            performance_score: Some(110),
            baseline: Some(100),
        },
    ];
    let first_sets = HashMap::from([(
        "we2".to_owned(),
        FirstSetSummary {
            load_kg: Some(20.0),
            repetition_value: Some(8),
        },
    )]);

    let groups = build_workout_exercises_performance_groups(&samples, &first_sets, &[]);

    assert_eq!(groups.len(), 1);
    assert_eq!(groups[0].tone, "GRAY");
    assert_eq!(groups[0].rows[0].performance_status, "NOT_ENOUGH_DATA");
    assert_eq!(
        groups[0].rows[0].last_performed_first_set_display,
        "20 kg x 8 reps"
    );
}

fn sample(
    workout_id: &str,
    variant_id: &str,
    station_id: Option<&str>,
    completed_at: &str,
    scores: (Option<i32>, Option<i32>),
) -> ExercisePerformanceSample {
    ExercisePerformanceSample {
        workout_id: workout_id.to_owned(),
        workout_exercise_id: format!("we-{workout_id}"),
        variant_id: variant_id.to_owned(),
        exercise_name: "Press".to_owned(),
        variant_name: format!("Variant {variant_id}"),
        station_id: station_id.map(str::to_owned),
        completed_at: completed_at.to_owned(),
        completed_at_ordering: completed_at.to_owned(),
        last_performed_days_ago: 1,
        exercise_position: 1,
        repetition_kind: "REPS".to_owned(),
        performance_score: scores.0,
        baseline: scores.1,
    }
}

fn strength_row(
    variant_id: &str,
    repetition_kind: &str,
    completed_at: &str,
    workout_id: &str,
    station_id: Option<&str>,
    set: (Option<f64>, Option<i32>),
) -> StrengthSampleSetRow {
    StrengthSampleSetRow {
        variant_id: variant_id.to_owned(),
        repetition_kind: repetition_kind.to_owned(),
        completed_at: completed_at.to_owned(),
        workout_id: workout_id.to_owned(),
        station_id: station_id.map(str::to_owned),
        station_label: station_id.map(|station| format!("Station {station}")),
        load_kg: set.0,
        repetition_value: set.1,
    }
}

fn groups(
    samples: &[ExercisePerformanceSample],
    first_sets: &HashMap<String, FirstSetSummary>,
    strength_rows: &[StrengthSampleSetRow],
) -> Vec<WorkoutExercisesPerformanceGroup> {
    build_workout_exercises_performance_groups(samples, first_sets, strength_rows)
}

fn row<'a>(
    groups: &'a [WorkoutExercisesPerformanceGroup],
    variant_id: &str,
) -> &'a WorkoutExercisesPerformanceRow {
    groups
        .iter()
        .flat_map(|group| group.rows.iter())
        .find(|row| row.variant_id == variant_id)
        .expect("variant row should exist")
}

fn strength_values(row: &WorkoutExercisesPerformanceRow, mode: &str) -> Vec<f64> {
    row.strength_progression_12m
        .as_ref()
        .expect("strength progression should exist")
        .metric_modes
        .iter()
        .find(|metric_mode| metric_mode.id == mode)
        .unwrap_or_else(|| panic!("mode {mode} should exist"))
        .points
        .iter()
        .map(|point| point.value)
        .collect()
}

fn mode_ids(row: &WorkoutExercisesPerformanceRow) -> Vec<String> {
    row.strength_progression_12m
        .as_ref()
        .map(|progression| {
            progression
                .metric_modes
                .iter()
                .map(|metric_mode| metric_mode.id.clone())
                .collect()
        })
        .unwrap_or_default()
}

// @verifies REQ-0004
#[test]
fn performance_score_is_absent_when_a_set_lacks_load_or_repetition() {
    let sets = [
        set(Some(10.0), Some(8)),
        set(None, Some(5)),
        set(Some(20.0), None),
    ];

    assert_eq!(compute_performance_score(&sets, "REPS"), None);
}

// @verifies REQ-0004
#[test]
fn performance_score_is_absent_when_one_loaded_exercise_set_has_no_load() {
    let sets = [
        set(Some(50.0), Some(10)),
        set(Some(50.0), Some(10)),
        set(None, Some(10)),
    ];

    assert_eq!(compute_performance_score(&sets, "REPS"), None);
}

// @verifies REQ-0004
#[test]
fn performance_score_is_absent_when_a_repetition_only_set_has_no_repetitions() {
    let sets = [set(None, Some(8)), set(None, None)];

    assert_eq!(compute_performance_score(&sets, "REPS"), None);
}

// @verifies REQ-0005
#[test]
fn performance_score_saturates_at_i32_bounds() {
    let heavy = [set(Some(1_000_000.0), Some(3000))];
    let long = [set(None, Some(i32::MAX)), set(None, Some(i32::MAX))];

    assert_eq!(compute_performance_score(&heavy, "REPS"), Some(i32::MAX));
    assert_eq!(compute_performance_score(&long, "REPS"), Some(i32::MAX));
}

// @verifies REQ-0006, REQ-0048
#[test]
fn performance_groups_clamp_progress_ratios_in_the_score_trend() {
    let samples = [
        sample("w1", "v1", Some("s1"), "2026-01-01", (Some(200), Some(100))),
        sample("w2", "v1", Some("s1"), "2026-01-02", (Some(10), Some(100))),
        sample("w3", "v1", Some("s1"), "2026-01-03", (Some(100), Some(100))),
        sample("w4", "v1", Some("s1"), "2026-01-04", (Some(50), Some(0))),
        sample("w5", "v1", Some("s1"), "2026-01-05", (None, Some(100))),
    ];

    let groups = groups(&samples, &HashMap::new(), &[]);

    let trend = row(&groups, "v1")
        .score_trend_30d
        .as_ref()
        .expect("scored samples should produce a trend");
    let scores: Vec<f64> = trend.entries.iter().map(|entry| entry.score).collect();
    assert_eq!(scores, vec![1.2, 0.7, 1.0]);
}

// @verifies REQ-0048
#[test]
fn performance_groups_omit_the_trend_without_scored_samples() {
    let samples = [sample("w1", "v1", None, "2026-01-01", (None, None))];

    let groups = groups(&samples, &HashMap::new(), &[]);

    assert!(row(&groups, "v1").score_trend_30d.is_none());
}

// @verifies REQ-0046
#[test]
fn performance_groups_expose_the_average_once_three_entries_are_scored() {
    let samples = [
        sample("w1", "v1", Some("s1"), "2026-01-01", (Some(100), Some(100))),
        sample("w2", "v1", Some("s1"), "2026-01-02", (Some(110), Some(100))),
        sample("w3", "v1", Some("s1"), "2026-01-03", (Some(120), Some(100))),
    ];

    let groups = groups(&samples, &HashMap::new(), &[]);

    let row = row(&groups, "v1");
    assert_eq!(row.performance_status, "AVAILABLE");
    let average = row
        .selected_station_average_score_30d
        .expect("available rows expose their average");
    assert!((average - 1.1).abs() < 1e-9);
}

// @verifies REQ-0045
#[test]
fn performance_groups_use_the_station_with_the_most_scored_samples() {
    let samples = [
        sample("w1", "v1", Some("sb"), "2026-01-01", (Some(100), Some(100))),
        sample("w2", "v1", Some("sb"), "2026-01-02", (Some(100), Some(100))),
        sample("w3", "v1", Some("sa"), "2026-01-03", (Some(100), Some(100))),
        sample("w4", "v2", Some("sa"), "2026-01-01", (Some(100), Some(100))),
        sample("w5", "v2", Some("sb"), "2026-01-02", (Some(100), Some(100))),
    ];

    let groups = groups(&samples, &HashMap::new(), &[]);

    let most_samples = row(&groups, "v1").score_trend_30d.as_ref().unwrap();
    assert_eq!(most_samples.entries.len(), 2);
    let tie_by_recency = row(&groups, "v2").score_trend_30d.as_ref().unwrap();
    assert_eq!(tie_by_recency.entries.len(), 1);
    assert_eq!(tie_by_recency.entries[0].occurred_at, "2026-01-02");
}

// @verifies REQ-0049
#[test]
fn performance_groups_count_distinct_workouts_as_sessions() {
    let samples = [
        sample("w1", "v1", None, "2026-01-01", (None, None)),
        sample("w1", "v1", None, "2026-01-01", (None, None)),
        sample("w2", "v1", None, "2026-01-02", (None, None)),
    ];

    let groups = groups(&samples, &HashMap::new(), &[]);

    assert_eq!(row(&groups, "v1").variant_session_count_30d, 2);
}

// @verifies REQ-0050
#[test]
fn performance_groups_report_the_last_performed_sample_with_deterministic_ties() {
    let samples = [
        sample("w1", "v1", None, "2026-01-01", (None, None)),
        sample("w2", "v1", None, "2026-01-03", (None, None)),
        sample("w3", "v1", None, "2026-01-02", (None, None)),
        sample("wa", "v2", None, "2026-01-01", (None, None)),
        sample("wb", "v2", None, "2026-01-01", (None, None)),
    ];
    let first_set = |load_kg, repetition_value| FirstSetSummary {
        load_kg: Some(load_kg),
        repetition_value: Some(repetition_value),
    };
    let first_sets = HashMap::from([
        ("we-w2".to_owned(), first_set(30.0, 5)),
        ("we-wa".to_owned(), first_set(1.0, 1)),
        ("we-wb".to_owned(), first_set(40.0, 6)),
    ]);

    let groups = groups(&samples, &first_sets, &[]);

    let latest = row(&groups, "v1");
    assert_eq!(latest.last_performed_at, "2026-01-03");
    assert_eq!(latest.last_performed_first_set_display, "30 kg x 5 reps");
    assert_eq!(
        row(&groups, "v2").last_performed_first_set_display,
        "40 kg x 6 reps"
    );
}

// @verifies REQ-0051
#[test]
fn performance_groups_order_rows_by_recency_then_variant_name() {
    let samples = [
        sample("w1", "vb", None, "2026-01-02", (None, None)),
        sample("w2", "va", None, "2026-01-02", (None, None)),
        sample("w3", "vc", None, "2026-01-03", (None, None)),
    ];

    let groups = groups(&samples, &HashMap::new(), &[]);

    assert_eq!(groups.len(), 1);
    let order: Vec<&str> = groups[0]
        .rows
        .iter()
        .map(|row| row.variant_id.as_str())
        .collect();
    assert_eq!(order, vec!["vc", "va", "vb"]);
}

// @verifies REQ-0052, REQ-0053
#[test]
fn strength_progression_offers_weight_and_estimated_1rm_for_loaded_repetitions() {
    let samples = [sample("w2", "v1", Some("s1"), "2026-01-08", (None, None))];
    let rows = [
        strength_row(
            "v1",
            "REPS",
            "2026-01-01",
            "w1",
            Some("s1"),
            (Some(50.0), Some(5)),
        ),
        strength_row(
            "v1",
            "REPS",
            "2026-01-01",
            "w1",
            Some("s1"),
            (Some(60.0), Some(6)),
        ),
        strength_row(
            "v1",
            "REPS",
            "2026-01-08",
            "w2",
            Some("s1"),
            (Some(62.5), Some(5)),
        ),
    ];

    let groups = groups(&samples, &HashMap::new(), &rows);

    let row = row(&groups, "v1");
    assert_eq!(mode_ids(row), vec!["weight", "estimated-1rm"]);
    assert_eq!(strength_values(row, "weight"), vec![60.0, 62.5]);
    let estimated = strength_values(row, "estimated-1rm");
    assert!((estimated[0] - 72.0).abs() < 1e-9);
    assert!((estimated[1] - 62.5 * (1.0 + 5.0 / 30.0)).abs() < 1e-9);
}

// @verifies REQ-0054
#[test]
fn strength_progression_falls_back_to_repetitions_time_and_weight() {
    let samples = [
        sample("w1", "reps", None, "2026-01-01", (None, None)),
        sample("w1", "time", None, "2026-01-01", (None, None)),
        sample("w1", "timed-load", None, "2026-01-01", (None, None)),
    ];
    let rows = [
        strength_row("reps", "REPS", "2026-01-01", "w1", None, (None, Some(8))),
        strength_row("reps", "REPS", "2026-01-01", "w1", None, (None, Some(10))),
        strength_row("reps", "REPS", "2026-01-08", "w2", None, (None, Some(12))),
        strength_row("time", "SECS", "2026-01-01", "w1", None, (None, Some(30))),
        strength_row("time", "SECS", "2026-01-01", "w1", None, (None, Some(45))),
        strength_row(
            "timed-load",
            "SECS",
            "2026-01-01",
            "w1",
            None,
            (Some(10.0), Some(30)),
        ),
    ];

    let groups = groups(&samples, &HashMap::new(), &rows);

    assert_eq!(mode_ids(row(&groups, "reps")), vec!["reps"]);
    assert_eq!(
        strength_values(row(&groups, "reps"), "reps"),
        vec![10.0, 12.0]
    );
    assert_eq!(mode_ids(row(&groups, "time")), vec!["time"]);
    assert_eq!(strength_values(row(&groups, "time"), "time"), vec![45.0]);
    assert_eq!(mode_ids(row(&groups, "timed-load")), vec!["weight"]);
}

// @verifies REQ-0055
#[test]
fn strength_progression_marks_the_station_with_the_most_sessions_as_primary() {
    let samples = [
        sample("w9", "v1", Some("sb"), "2026-01-09", (None, None)),
        sample("w9", "v2", Some("sb"), "2026-01-09", (None, None)),
    ];
    let load = (Some(50.0), Some(5));
    let rows = [
        strength_row("v1", "REPS", "2026-01-01", "w1", Some("sa"), load),
        strength_row("v1", "REPS", "2026-01-02", "w2", Some("sb"), load),
        strength_row("v1", "REPS", "2026-01-03", "w3", Some("sb"), load),
        strength_row("v2", "REPS", "2026-01-01", "w1", Some("sa"), load),
        strength_row("v2", "REPS", "2026-01-02", "w2", Some("sb"), load),
    ];

    let groups = groups(&samples, &HashMap::new(), &rows);

    let primary = |variant_id: &str| -> Vec<Option<bool>> {
        row(&groups, variant_id)
            .strength_progression_12m
            .as_ref()
            .unwrap()
            .metric_modes[0]
            .points
            .iter()
            .map(|point| point.is_primary_station)
            .collect()
    };
    assert_eq!(primary("v1"), vec![Some(false), Some(true), Some(true)]);
    assert_eq!(primary("v2"), vec![Some(false), Some(true)]);
}

fn records_for(rows: &[StrengthSampleSetRow]) -> crate::domain::WorkoutExercisesPersonalRecords12m {
    let samples = [sample("w9", "v1", None, "2026-01-09", (None, None))];
    let groups = groups(&samples, &HashMap::new(), rows);
    row(&groups, "v1")
        .personal_records_12m
        .clone()
        .expect("personal records should exist")
}

// @verifies REQ-0056, REQ-0060
#[test]
fn personal_records_keep_the_best_repetitions_per_load() {
    let rows = [
        strength_row(
            "v1",
            "REPS",
            "2026-01-01",
            "w1",
            None,
            (Some(60.0), Some(5)),
        ),
        strength_row(
            "v1",
            "REPS",
            "2026-01-01",
            "w1",
            None,
            (Some(50.0), Some(8)),
        ),
        strength_row(
            "v1",
            "REPS",
            "2026-01-05",
            "w2",
            None,
            (Some(50.0), Some(10)),
        ),
        strength_row(
            "v1",
            "REPS",
            "2026-01-08",
            "w3",
            None,
            (Some(50.0004), Some(10)),
        ),
    ];

    let records = records_for(&rows);

    assert_eq!(records.metric_family, "load_x_reps");
    assert_eq!(records.entries.len(), 2);
    assert_eq!(records.entries[0].load_kg, Some(60.0));
    assert_eq!(records.entries[0].reps, Some(5));
    assert_eq!(records.entries[1].reps, Some(10));
    assert_eq!(records.entries[1].occurred_at, "2026-01-08");
}

// @verifies REQ-0057
#[test]
fn personal_records_omit_lighter_sets_that_do_not_beat_heavier_ones() {
    let rows = [
        strength_row(
            "v1",
            "REPS",
            "2026-01-01",
            "w1",
            None,
            (Some(60.0), Some(8)),
        ),
        strength_row(
            "v1",
            "REPS",
            "2026-01-01",
            "w1",
            None,
            (Some(50.0), Some(8)),
        ),
        strength_row(
            "v1",
            "REPS",
            "2026-01-01",
            "w1",
            None,
            (Some(40.0), Some(10)),
        ),
    ];

    let records = records_for(&rows);

    let loads: Vec<Option<f64>> = records.entries.iter().map(|entry| entry.load_kg).collect();
    assert_eq!(loads, vec![Some(60.0), Some(40.0)]);
}

// @verifies REQ-0058
#[test]
fn personal_records_are_limited_to_the_ten_heaviest_entries() {
    let rows: Vec<StrengthSampleSetRow> = (0..12)
        .map(|index| {
            strength_row(
                "v1",
                "REPS",
                "2026-01-01",
                "w1",
                None,
                (Some(100.0 - 5.0 * f64::from(index)), Some(1 + index)),
            )
        })
        .collect();

    let records = records_for(&rows);

    assert_eq!(records.entries.len(), 10);
    assert_eq!(records.entries[0].load_kg, Some(100.0));
    assert_eq!(records.entries[9].load_kg, Some(55.0));
}

// @verifies REQ-0059, REQ-0060
#[test]
fn personal_records_without_load_keep_the_single_best_result() {
    let samples = [
        sample("w9", "reps", None, "2026-01-09", (None, None)),
        sample("w9", "secs", None, "2026-01-09", (None, None)),
        sample("w9", "timed-load", None, "2026-01-09", (None, None)),
    ];
    let rows = [
        strength_row("reps", "REPS", "2026-01-01", "w1", None, (None, Some(8))),
        strength_row("reps", "REPS", "2026-01-02", "w2", None, (None, Some(12))),
        strength_row("reps", "REPS", "2026-01-09", "w3", None, (None, Some(12))),
        strength_row("secs", "SECS", "2026-01-01", "w1", None, (None, Some(30))),
        strength_row(
            "timed-load",
            "SECS",
            "2026-01-01",
            "w1",
            None,
            (Some(10.0), Some(30)),
        ),
    ];

    let groups = groups(&samples, &HashMap::new(), &rows);

    let reps = row(&groups, "reps").personal_records_12m.as_ref().unwrap();
    assert_eq!(reps.metric_family, "reps_only");
    assert_eq!(reps.entries.len(), 1);
    assert_eq!(reps.entries[0].reps, Some(12));
    assert_eq!(reps.entries[0].occurred_at, "2026-01-09");
    let secs = row(&groups, "secs").personal_records_12m.as_ref().unwrap();
    assert_eq!(secs.metric_family, "seconds_only");
    assert_eq!(secs.entries[0].seconds, Some(30));
    let timed = row(&groups, "timed-load")
        .personal_records_12m
        .as_ref()
        .unwrap();
    assert_eq!(timed.metric_family, "load_x_seconds");
}
