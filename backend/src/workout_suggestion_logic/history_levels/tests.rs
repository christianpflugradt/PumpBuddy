use super::{HistorySession, HistorySet, SuggestionInput, suggest_set};
use crate::domain::{ActiveWorkoutSet, TrainingPlanGuidanceValues};
use time::Duration;

const DAY_MICROS: i64 = 86_400_000_000;
const PROFILE: [f64; 5] = [45.0, 47.5, 50.0, 52.5, 55.0];

fn history_set(
    set_index: i32,
    set_side: &str,
    load_value: Option<f64>,
    repetition_value: i32,
) -> HistorySet<'_> {
    HistorySet {
        set_index,
        set_side,
        load_value,
        repetition_value: Some(repetition_value),
    }
}

fn session(days_before_start: i64, sets: Vec<HistorySet<'_>>) -> HistorySession<'_> {
    HistorySession {
        completed_at_unix_micros: -days_before_start * DAY_MICROS,
        sets,
    }
}

fn bilateral(load_value: Option<f64>, reps: &[i32]) -> Vec<HistorySet<'static>> {
    (1..)
        .zip(reps)
        .map(|(set_index, reps)| history_set(set_index, "BILATERAL", load_value, *reps))
        .collect()
}

fn guidance(rep_min: Option<i32>, rep_max: Option<i32>) -> TrainingPlanGuidanceValues {
    TrainingPlanGuidanceValues {
        rep_min,
        rep_max,
        target_sets: None,
    }
}

fn input<'a>(
    guidance: &'a TrainingPlanGuidanceValues,
    sessions: &'a [HistorySession<'a>],
) -> SuggestionInput<'a> {
    SuggestionInput {
        repetition_kind: "REPS",
        load_input_mode: Some("TOTAL"),
        has_station: true,
        profile_loads: &PROFILE,
        guidance,
        started_at_unix_micros: 0,
        sessions,
    }
}

fn suggested(load_value: Option<f64>, repetition_value: Option<i32>) -> (Option<f64>, Option<i32>) {
    (load_value, repetition_value)
}

fn load_and_reps(set: &ActiveWorkoutSet) -> (Option<f64>, Option<i32>) {
    (set.load_value, set.repetition_value)
}

// @verifies REQ-1177
// @verifies REQ-0027
#[test]
fn without_history_the_station_start_load_is_suggested_without_repetitions() {
    let range = guidance(Some(8), Some(12));
    let per_side_profile = [5.0, 10.0, 20.0, 40.0];
    let mut per_side = input(&range, &[]);
    per_side.load_input_mode = Some("PER_SIDE");
    per_side.profile_loads = &per_side_profile;

    let first = suggest_set(&input(&range, &[]), 1, "BILATERAL");
    let later = suggest_set(&input(&range, &[]), 3, "BILATERAL");

    assert_eq!(load_and_reps(&first), suggested(Some(45.0), None));
    assert_eq!(load_and_reps(&later), suggested(Some(45.0), None));
    assert_eq!(
        load_and_reps(&suggest_set(&per_side, 1, "BILATERAL")),
        suggested(Some(40.0), None)
    );
}

// @verifies REQ-1177
#[test]
fn without_history_a_stationless_option_gets_neither_load_nor_repetitions() {
    let range = guidance(Some(8), Some(12));
    let mut stationless = input(&range, &[]);
    stationless.has_station = false;
    stationless.profile_loads = &[];

    assert_eq!(
        load_and_reps(&suggest_set(&stationless, 1, "BILATERAL")),
        suggested(None, None)
    );
}

// @verifies REQ-1178
#[test]
fn one_earlier_session_is_repeated_set_by_set() {
    let range = guidance(Some(8), Some(12));
    let sessions = [session(3, bilateral(Some(50.0), &[12, 11, 9]))];
    let only_session = input(&range, &sessions);

    let reps_by_set: Vec<_> = (1..=4)
        .map(|set_index| load_and_reps(&suggest_set(&only_session, set_index, "BILATERAL")))
        .collect();

    assert_eq!(
        reps_by_set,
        [
            suggested(Some(50.0), Some(12)),
            suggested(Some(50.0), Some(11)),
            suggested(Some(50.0), Some(9)),
            suggested(Some(50.0), Some(9)),
        ]
    );
}

// @verifies REQ-1178
#[test]
fn repeated_sets_keep_their_side() {
    let range = guidance(Some(8), Some(12));
    let sessions = [session(
        3,
        vec![
            history_set(1, "LEFT", Some(47.5), 10),
            history_set(1, "RIGHT", Some(47.5), 9),
        ],
    )];

    let right = suggest_set(&input(&range, &sessions), 1, "RIGHT");

    assert_eq!(right.set_side, "RIGHT");
    assert_eq!(load_and_reps(&right), suggested(Some(47.5), Some(9)));
}

// @verifies REQ-1178
#[test]
fn a_gap_of_more_than_28_days_repeats_the_last_session() {
    let range = guidance(Some(8), Some(15));
    let sessions = [
        session(0, bilateral(Some(50.0), &[15, 14, 12])),
        session(7, bilateral(Some(50.0), &[14, 13, 12])),
    ];
    let gap = i64::try_from(Duration::days(28).whole_microseconds()).unwrap();
    let mut within_gap = input(&range, &sessions);
    within_gap.started_at_unix_micros = gap;
    let mut after_gap = input(&range, &sessions);
    after_gap.started_at_unix_micros = gap + 1;

    assert_eq!(
        load_and_reps(&suggest_set(&within_gap, 1, "BILATERAL")),
        suggested(Some(52.5), Some(12))
    );
    assert_eq!(
        load_and_reps(&suggest_set(&after_gap, 1, "BILATERAL")),
        suggested(Some(50.0), Some(15))
    );
}

// @verifies REQ-1178
#[test]
fn timed_exercises_and_missing_bounds_repeat_the_last_session() {
    let range = guidance(Some(8), Some(15));
    let open_range = guidance(None, Some(15));
    let sessions = [
        session(3, bilateral(Some(50.0), &[15, 14, 12])),
        session(7, bilateral(Some(50.0), &[14, 13, 12])),
    ];
    let mut timed = input(&range, &sessions);
    timed.repetition_kind = "SECS";

    assert_eq!(
        load_and_reps(&suggest_set(&timed, 2, "BILATERAL")),
        suggested(Some(50.0), Some(14))
    );
    assert_eq!(
        load_and_reps(&suggest_set(&input(&open_range, &sessions), 2, "BILATERAL")),
        suggested(Some(50.0), Some(14))
    );
}

// @verifies REQ-1179
// @verifies REQ-1173
#[test]
fn two_sessions_at_the_thresholds_step_the_load_up() {
    let range = guidance(Some(8), Some(15));
    let sessions = [
        session(3, bilateral(Some(50.0), &[15, 14, 12])),
        session(7, bilateral(Some(50.0), &[14, 13, 12])),
    ];
    let progression = input(&range, &sessions);

    let reps_by_set: Vec<_> = (1..=4)
        .map(|set_index| load_and_reps(&suggest_set(&progression, set_index, "BILATERAL")))
        .collect();

    assert_eq!(
        reps_by_set,
        [
            suggested(Some(52.5), Some(12)),
            suggested(Some(52.5), Some(11)),
            suggested(Some(52.5), Some(10)),
            suggested(Some(52.5), Some(9)),
        ]
    );
}

// @verifies REQ-1179
#[test]
fn a_stationless_option_progresses_repetitions_without_a_load() {
    let range = guidance(Some(8), Some(12));
    let sessions = [
        session(3, bilateral(None, &[9, 8])),
        session(7, bilateral(None, &[9, 8])),
    ];
    let mut stationless = input(&range, &sessions);
    stationless.has_station = false;
    stationless.profile_loads = &[];

    assert_eq!(
        load_and_reps(&suggest_set(&stationless, 1, "BILATERAL")),
        suggested(None, Some(10))
    );
    assert_eq!(
        load_and_reps(&suggest_set(&stationless, 2, "BILATERAL")),
        suggested(None, Some(9))
    );
}

// @verifies REQ-0279
// @verifies REQ-0280
#[test]
fn repeated_loads_stay_on_the_clamped_profile() {
    let range = guidance(Some(8), Some(12));
    let clamped_profile = [45.0, 47.5];
    let sessions = [session(3, bilateral(Some(51.0), &[10]))];
    let mut clamped = input(&range, &sessions);
    clamped.profile_loads = &clamped_profile;

    assert_eq!(
        load_and_reps(&suggest_set(&clamped, 1, "BILATERAL")),
        suggested(Some(47.5), Some(10))
    );
}
