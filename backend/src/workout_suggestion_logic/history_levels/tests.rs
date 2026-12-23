use super::{HistorySession, HistorySet, SuggestionInput, suggest_set};
use crate::domain::{
    ActiveWorkoutSet, CompletedActiveWorkoutSet, ProgressionOutcome, SuggestionBasis,
    SuggestionPreferences, TrainingPlanGuidanceValues,
};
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
        raise_suggested_to: None,
    }
}

fn session(days_before_start: i64, sets: Vec<HistorySet<'_>>) -> HistorySession<'_> {
    HistorySession {
        completed_at_unix_micros: -days_before_start * DAY_MICROS,
        longest_break_since_micros: 0,
        sets,
    }
}

fn session_before_break(
    days_before_start: i64,
    break_days: i64,
    sets: Vec<HistorySet<'_>>,
) -> HistorySession<'_> {
    HistorySession {
        longest_break_since_micros: break_days * DAY_MICROS,
        ..session(days_before_start, sets)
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
        preferences: SuggestionPreferences::default(),
        repetition_kind: "REPS",
        load_input_mode: Some("TOTAL"),
        has_station: true,
        profile_loads: &PROFILE,
        guidance,
        started_at_unix_micros: 0,
        sessions,
        completed_sets: &[],
    }
}

fn completed(
    set_index: i32,
    set_side: &str,
    load_value: f64,
    repetition_value: i32,
) -> CompletedActiveWorkoutSet {
    CompletedActiveWorkoutSet {
        set_index,
        set_side: set_side.to_owned(),
        load_value: Some(load_value),
        repetition_value: Some(repetition_value),
    }
}

fn progression_sessions() -> [HistorySession<'static>; 2] {
    [
        session(3, bilateral(Some(50.0), &[15, 14, 12])),
        session(7, bilateral(Some(50.0), &[14, 13, 12])),
    ]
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
fn without_history_the_station_start_load_is_suggested_with_the_range_maximum() {
    let range = guidance(Some(8), Some(12));
    let per_side_profile = [5.0, 10.0, 20.0, 40.0];
    let mut per_side = input(&range, &[]);
    per_side.load_input_mode = Some("PER_SIDE");
    per_side.profile_loads = &per_side_profile;

    let first = suggest_set(&input(&range, &[]), 1, "BILATERAL");
    let later = suggest_set(&input(&range, &[]), 3, "BILATERAL");

    assert_eq!(load_and_reps(&first), suggested(Some(45.0), Some(12)));
    assert_eq!(load_and_reps(&later), suggested(Some(45.0), Some(12)));
    assert_eq!(
        load_and_reps(&suggest_set(&per_side, 1, "BILATERAL")),
        suggested(Some(40.0), Some(12))
    );
}

// @verifies REQ-1177
#[test]
fn without_history_and_range_ten_repetitions_are_suggested() {
    let no_range = guidance(None, None);

    assert_eq!(
        load_and_reps(&suggest_set(&input(&no_range, &[]), 1, "BILATERAL")),
        suggested(Some(45.0), Some(10))
    );
}

// @verifies REQ-1177
#[test]
fn without_history_a_timed_exercise_targets_the_range_maximum() {
    let range = guidance(Some(30), Some(60));
    let no_range = guidance(None, None);
    let mut timed = input(&range, &[]);
    timed.repetition_kind = "SECS";
    let mut timed_without_range = input(&no_range, &[]);
    timed_without_range.repetition_kind = "SECS";

    assert_eq!(
        suggest_set(&timed, 1, "BILATERAL").repetition_value,
        Some(60)
    );
    assert_eq!(
        suggest_set(&timed_without_range, 1, "BILATERAL").repetition_value,
        None
    );
}

// @verifies REQ-1205
#[test]
fn a_timed_exercise_with_two_sessions_follows_the_progression() {
    let range = guidance(Some(30), Some(60));
    let sessions = [
        session(3, bilateral(Some(50.0), &[50, 40])),
        session(7, bilateral(Some(50.0), &[45, 40])),
    ];
    let mut timed = input(&range, &sessions);
    timed.repetition_kind = "SECS";

    let suggestion = suggest_set(&timed, 1, "BILATERAL");

    assert_eq!(suggestion.basis, SuggestionBasis::Progression);
    assert_eq!(load_and_reps(&suggestion), suggested(Some(50.0), Some(55)));
}

// @verifies REQ-1177
#[test]
fn without_history_a_stationless_option_gets_no_load() {
    let range = guidance(Some(8), Some(12));
    let mut stationless = input(&range, &[]);
    stationless.has_station = false;
    stationless.profile_loads = &[];

    assert_eq!(
        load_and_reps(&suggest_set(&stationless, 1, "BILATERAL")),
        suggested(None, Some(12))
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

// @verifies REQ-1207
#[test]
fn repeated_and_adapted_targets_stay_within_the_range_maximum() {
    let range = guidance(Some(8), Some(12));
    let sessions = [session(3, bilateral(Some(50.0), &[10, 14]))];
    let done = [completed(1, "BILATERAL", 47.5, 11)];
    let mut running = input(&range, &sessions);
    running.completed_sets = &done;

    let repeated = suggest_set(&input(&range, &sessions), 2, "BILATERAL");
    let adapted = suggest_set(&running, 2, "BILATERAL");

    assert_eq!(repeated.repetition_value, Some(12));
    assert_eq!(adapted.basis, SuggestionBasis::Adapted);
    assert_eq!(adapted.repetition_value, Some(12));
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
// @verifies REQ-1194
#[test]
fn the_gap_preference_controls_when_to_repeat_the_last_session() {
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
    after_gap.preferences.progression_gap_days = 29;
    assert_eq!(
        suggest_set(&after_gap, 1, "BILATERAL").basis,
        SuggestionBasis::Progression
    );
    within_gap.preferences.progression_gap_days = 27;
    assert_eq!(
        suggest_set(&within_gap, 1, "BILATERAL").basis,
        SuggestionBasis::Repeat
    );
}

// @verifies REQ-1178
#[test]
fn missing_bounds_repeat_the_last_session() {
    let open_range = guidance(None, Some(15));
    let sessions = [
        session(3, bilateral(Some(50.0), &[15, 14, 12])),
        session(7, bilateral(Some(50.0), &[14, 13, 12])),
    ];

    assert_eq!(
        load_and_reps(&suggest_set(&input(&open_range, &sessions), 2, "BILATERAL")),
        suggested(Some(50.0), Some(14))
    );
}

// @verifies REQ-1208
// @verifies REQ-1207
#[test]
fn after_a_training_break_the_last_session_is_repeated_one_load_step_lower() {
    let range = guidance(Some(8), Some(12));
    let sessions = [
        session_before_break(40, 29, bilateral(Some(50.0), &[15, 11])),
        session(47, bilateral(Some(50.0), &[14, 11])),
    ];

    let first = suggest_set(&input(&range, &sessions), 1, "BILATERAL");
    let second = suggest_set(&input(&range, &sessions), 2, "BILATERAL");

    assert_eq!(first.basis, SuggestionBasis::Repeat);
    assert_eq!(load_and_reps(&first), suggested(Some(47.5), Some(12)));
    assert_eq!(load_and_reps(&second), suggested(Some(47.5), Some(11)));
}

// @verifies REQ-1208
#[test]
fn a_training_break_lowers_the_load_with_one_session_and_without_a_range() {
    let open_range = guidance(None, None);
    let sessions = [session_before_break(29, 29, bilateral(Some(50.0), &[10]))];
    let per_side_profile = [20.0, 22.5, 25.0];
    let mut per_side = input(&open_range, &sessions);
    per_side.load_input_mode = Some("PER_SIDE");
    per_side.profile_loads = &per_side_profile;

    assert_eq!(
        load_and_reps(&suggest_set(&input(&open_range, &sessions), 1, "BILATERAL")),
        suggested(Some(47.5), Some(10))
    );
    assert_eq!(
        load_and_reps(&suggest_set(&per_side, 1, "BILATERAL")),
        suggested(Some(45.0), Some(10))
    );
}

// @verifies REQ-1208
// @verifies REQ-1178
#[test]
fn only_a_break_longer_than_the_gap_lowers_the_load() {
    let range = guidance(Some(8), Some(12));
    let sessions = [session_before_break(60, 28, bilateral(Some(50.0), &[10]))];
    let mut shorter_gap = input(&range, &sessions);
    shorter_gap.preferences.progression_gap_days = 27;

    assert_eq!(
        load_and_reps(&suggest_set(&input(&range, &sessions), 1, "BILATERAL")),
        suggested(Some(50.0), Some(10))
    );
    assert_eq!(
        load_and_reps(&suggest_set(&shorter_gap, 1, "BILATERAL")),
        suggested(Some(47.5), Some(10))
    );
}

// @verifies REQ-1208
#[test]
fn after_a_training_break_the_lowest_load_and_a_stationless_option_are_repeated() {
    let range = guidance(Some(8), Some(12));
    let lowest = [session_before_break(40, 40, bilateral(Some(45.0), &[10]))];
    let without_load = [session_before_break(40, 40, bilateral(None, &[9]))];
    let mut stationless = input(&range, &without_load);
    stationless.has_station = false;
    stationless.profile_loads = &[];

    assert_eq!(
        load_and_reps(&suggest_set(&input(&range, &lowest), 1, "BILATERAL")),
        suggested(Some(45.0), Some(10))
    );
    assert_eq!(
        load_and_reps(&suggest_set(&stationless, 1, "BILATERAL")),
        suggested(None, Some(9))
    );
}

// @verifies REQ-1208
// @verifies REQ-1181
#[test]
fn following_the_lowered_load_keeps_the_plan() {
    let range = guidance(Some(8), Some(12));
    let sessions = [session_before_break(
        40,
        40,
        bilateral(Some(50.0), &[12, 10]),
    )];
    let done = [completed(1, "BILATERAL", 47.5, 12)];
    let mut running = input(&range, &sessions);
    running.completed_sets = &done;

    let second = suggest_set(&running, 2, "BILATERAL");

    assert_eq!(second.basis, SuggestionBasis::Repeat);
    assert_eq!(load_and_reps(&second), suggested(Some(47.5), Some(10)));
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

// @verifies REQ-1181
#[test]
fn following_the_plan_keeps_the_plan() {
    let range = guidance(Some(8), Some(15));
    let sessions = progression_sessions();
    let done = [
        completed(1, "BILATERAL", 52.5, 12),
        completed(2, "BILATERAL", 52.5, 13),
    ];
    let mut running = input(&range, &sessions);
    running.completed_sets = &done;

    assert_eq!(
        load_and_reps(&suggest_set(&running, 3, "BILATERAL")),
        suggested(Some(52.5), Some(10))
    );
}

// @verifies REQ-1180
// @verifies REQ-1182
#[test]
fn a_lower_load_in_set_one_carries_to_set_two_and_is_not_raised_back() {
    let range = guidance(Some(8), Some(15));
    let sessions = progression_sessions();
    let done = [
        completed(1, "BILATERAL", 50.0, 12),
        completed(2, "BILATERAL", 50.0, 11),
    ];
    let mut after_one = input(&range, &sessions);
    after_one.completed_sets = &done[..1];
    let mut after_two = input(&range, &sessions);
    after_two.completed_sets = &done;

    assert_eq!(
        load_and_reps(&suggest_set(&after_one, 2, "BILATERAL")),
        suggested(Some(50.0), Some(11))
    );
    assert_eq!(
        load_and_reps(&suggest_set(&after_two, 3, "BILATERAL")),
        suggested(Some(50.0), Some(9))
    );
}

// @verifies REQ-1180
#[test]
fn a_higher_load_in_set_one_carries_to_set_two() {
    let range = guidance(Some(8), Some(15));
    let sessions = progression_sessions();
    let done = [completed(1, "BILATERAL", 55.0, 12)];
    let mut running = input(&range, &sessions);
    running.completed_sets = &done;

    assert_eq!(
        load_and_reps(&suggest_set(&running, 2, "BILATERAL")),
        suggested(Some(55.0), Some(11))
    );
}

// @verifies REQ-1180
#[test]
fn a_carried_load_snaps_to_the_station_profile() {
    let range = guidance(Some(8), Some(15));
    let sessions = progression_sessions();
    let done = [completed(1, "BILATERAL", 51.0, 12)];
    let mut running = input(&range, &sessions);
    running.completed_sets = &done;

    assert_eq!(suggest_set(&running, 2, "BILATERAL").load_value, Some(50.0));
}

// @verifies REQ-1182
#[test]
fn missed_repetitions_rescale_by_the_drop_of_the_last_session() {
    let range = guidance(Some(8), Some(12));
    let sessions = [session(3, bilateral(Some(50.0), &[12, 11, 10]))];
    let done = [completed(1, "BILATERAL", 50.0, 9)];
    let mut running = input(&range, &sessions);
    running.completed_sets = &done;

    assert_eq!(
        load_and_reps(&suggest_set(&running, 2, "BILATERAL")),
        suggested(Some(50.0), Some(8))
    );
}

// @verifies REQ-1182
#[test]
fn a_fourth_set_after_a_three_set_session_uses_the_default_ratio() {
    let range = guidance(Some(8), Some(12));
    let sessions = [session(3, bilateral(Some(50.0), &[12, 11, 10]))];
    let done = [
        completed(1, "BILATERAL", 50.0, 12),
        completed(2, "BILATERAL", 50.0, 11),
        completed(3, "BILATERAL", 50.0, 8),
    ];
    let mut running = input(&range, &sessions);
    running.completed_sets = &done;

    assert_eq!(
        load_and_reps(&suggest_set(&running, 4, "BILATERAL")),
        suggested(Some(50.0), Some(7))
    );
}

// @verifies REQ-1180
// @verifies REQ-1182
// @verifies REQ-1193
#[test]
fn without_history_later_sets_rescale_the_previous_set_by_the_configured_ratio() {
    let range = guidance(Some(8), Some(12));
    let done = [completed(1, "BILATERAL", 47.5, 10)];
    let mut running = input(&range, &[]);
    running.completed_sets = &done;

    assert_eq!(
        load_and_reps(&suggest_set(&running, 2, "BILATERAL")),
        suggested(Some(47.5), Some(9))
    );
    running.preferences.set_drop_percent = 30;
    assert_eq!(
        load_and_reps(&suggest_set(&running, 2, "BILATERAL")),
        suggested(Some(47.5), Some(7))
    );
}

// @verifies REQ-1183
#[test]
fn left_and_right_are_evaluated_separately() {
    let range = guidance(Some(8), Some(12));
    let sessions = [session(
        3,
        vec![
            history_set(1, "LEFT", Some(50.0), 12),
            history_set(1, "RIGHT", Some(50.0), 10),
            history_set(2, "LEFT", Some(50.0), 10),
            history_set(2, "RIGHT", Some(50.0), 8),
        ],
    )];
    let lighter_left = [completed(1, "LEFT", 47.5, 12)];
    let done = [
        completed(1, "LEFT", 50.0, 12),
        completed(1, "RIGHT", 50.0, 7),
        completed(2, "LEFT", 50.0, 10),
    ];
    let mut after_lighter_left = input(&range, &sessions);
    after_lighter_left.completed_sets = &lighter_left;
    let mut after_first_index = input(&range, &sessions);
    after_first_index.completed_sets = &done[..2];
    let mut after_left_two = input(&range, &sessions);
    after_left_two.completed_sets = &done;

    assert_eq!(
        load_and_reps(&suggest_set(&after_lighter_left, 1, "RIGHT")),
        suggested(Some(47.5), Some(10))
    );
    assert_eq!(
        load_and_reps(&suggest_set(&after_first_index, 2, "LEFT")),
        suggested(Some(50.0), Some(10))
    );
    assert_eq!(
        load_and_reps(&suggest_set(&after_left_two, 2, "RIGHT")),
        suggested(Some(50.0), Some(6))
    );
}

// @verifies REQ-1184
#[test]
fn every_level_states_its_basis() {
    let range = guidance(Some(8), Some(15));
    let one_session = [session(3, bilateral(Some(50.0), &[12, 11, 10]))];
    let sessions = progression_sessions();
    let deviation = [completed(1, "BILATERAL", 50.0, 12)];
    let mut adapted = input(&range, &sessions);
    adapted.completed_sets = &deviation;

    assert_eq!(
        suggest_set(&input(&range, &[]), 1, "BILATERAL").basis,
        SuggestionBasis::None
    );
    assert_eq!(
        suggest_set(&input(&range, &one_session), 1, "BILATERAL").basis,
        SuggestionBasis::Repeat
    );
    assert_eq!(
        suggest_set(&input(&range, &sessions), 1, "BILATERAL").basis,
        SuggestionBasis::Progression
    );
    assert_eq!(
        suggest_set(&adapted, 2, "BILATERAL").basis,
        SuggestionBasis::Adapted
    );
}

// @verifies REQ-1184
#[test]
fn following_the_plan_keeps_the_level_basis() {
    let range = guidance(Some(8), Some(15));
    let sessions = progression_sessions();
    let done = [completed(1, "BILATERAL", 52.5, 12)];
    let mut running = input(&range, &sessions);
    running.completed_sets = &done;

    assert_eq!(
        suggest_set(&running, 2, "BILATERAL").basis,
        SuggestionBasis::Progression
    );
}

// @verifies REQ-1209
#[test]
fn the_progression_action_stays_with_an_adapted_suggestion() {
    let range = guidance(Some(8), Some(15));
    let sessions = progression_sessions();
    let one_session = [session(3, bilateral(Some(50.0), &[12, 11, 10]))];
    let deviation = [completed(1, "BILATERAL", 50.0, 12)];
    let mut adapted = input(&range, &sessions);
    adapted.completed_sets = &deviation;

    let planned = suggest_set(&input(&range, &sessions), 1, "BILATERAL");
    let rescaled = suggest_set(&adapted, 2, "BILATERAL");
    let repeated = suggest_set(&input(&range, &one_session), 1, "BILATERAL");

    assert_eq!(
        planned.progression_outcome,
        Some(ProgressionOutcome::RaiseLoad)
    );
    assert_eq!(rescaled.basis, SuggestionBasis::Adapted);
    assert_eq!(rescaled.progression_outcome, planned.progression_outcome);
    assert_eq!(repeated.progression_outcome, None);
}

// @verifies REQ-1172
#[test]
fn two_sessions_below_the_minimum_suggest_the_lower_load() {
    let range = guidance(Some(8), Some(12));
    let sessions = [
        session(3, bilateral(Some(50.0), &[7, 6])),
        session(7, bilateral(Some(50.0), &[7, 6])),
    ];

    let suggestion = suggest_set(&input(&range, &sessions), 1, "BILATERAL");

    assert_eq!(load_and_reps(&suggestion), suggested(Some(47.5), Some(8)));
    assert_eq!(suggestion.basis, SuggestionBasis::Progression);
}

// @verifies REQ-1193
#[test]
fn zero_set_drop_sets_every_threshold_to_rep_max() {
    let range = guidance(Some(8), Some(15));
    let sessions = progression_sessions();
    let mut configured = input(&range, &sessions);

    for (percent, expected) in [
        (10, ProgressionOutcome::RaiseLoad),
        (0, ProgressionOutcome::RaiseRepetitions),
    ] {
        configured.preferences.set_drop_percent = percent;
        let plan =
            super::progression_plan(&configured).expect("history should support progression");
        assert_eq!(plan.outcome, expected);
    }
}

fn met(load_value: f64) -> HistorySession<'static> {
    session(3, bilateral(Some(load_value), &[12, 11, 11]))
}

fn declined(load_value: f64, raised_to: f64) -> HistorySession<'static> {
    let mut declined = met(load_value);
    declined.sets[0].raise_suggested_to = Some(raised_to);
    declined
}

fn first_set_of(sessions: &[HistorySession<'_>]) -> (Option<f64>, Option<i32>) {
    let range = guidance(Some(8), Some(12));
    load_and_reps(&suggest_set(&input(&range, sessions), 1, "BILATERAL"))
}

// @verifies REQ-1210
#[test]
fn after_a_declined_raise_the_next_one_needs_two_sessions_in_a_row() {
    let range = guidance(Some(8), Some(12));
    let once = [declined(50.0, 52.5), met(50.0)];
    let twice = [met(50.0), declined(50.0, 52.5), met(50.0)];

    let waiting = suggest_set(&input(&range, &once), 2, "BILATERAL");

    assert_eq!(load_and_reps(&waiting), suggested(Some(50.0), Some(12)));
    assert_eq!(waiting.basis, SuggestionBasis::Progression);
    assert_eq!(
        waiting.progression_outcome,
        Some(ProgressionOutcome::RaiseRepetitions)
    );
    assert_eq!(first_set_of(&twice).0, Some(52.5));
}

// @verifies REQ-1210
#[test]
fn each_further_decline_asks_for_one_more_session_up_to_four() {
    let history = |met_since: usize, declines: usize| -> Vec<HistorySession<'static>> {
        std::iter::repeat_with(|| met(50.0))
            .take(met_since)
            .chain(std::iter::repeat_with(|| declined(50.0, 52.5)).take(declines))
            .collect()
    };

    for (met_since, declines, load) in [
        (1, 2, 50.0),
        (2, 2, 52.5),
        (2, 3, 50.0),
        (3, 3, 52.5),
        (2, 6, 50.0),
        (3, 6, 52.5),
    ] {
        assert_eq!(
            first_set_of(&history(met_since, declines)).0,
            Some(load),
            "{met_since} sessions since {declines} declines"
        );
    }
}

// @verifies REQ-1210
#[test]
fn every_required_session_must_meet_the_condition_at_the_same_load() {
    let weak = session(3, bilateral(Some(50.0), &[10, 9, 9]));
    let weak_between = [met(50.0), weak, declined(50.0, 52.5)];
    let lighter_now = [met(47.5), declined(50.0, 52.5)];

    assert_eq!(first_set_of(&weak_between).0, Some(50.0));
    assert_eq!(first_set_of(&lighter_now).0, Some(47.5));
}

// @verifies REQ-1210
#[test]
fn going_up_ends_the_waiting() {
    let went_up = [met(52.5), declined(50.0, 52.5), declined(50.0, 52.5)];
    let went_up_but_short_of_the_raise = [declined(50.0, 55.0), met(47.5)];

    assert_eq!(first_set_of(&went_up).0, Some(55.0));
    assert_eq!(first_set_of(&went_up_but_short_of_the_raise).0, Some(52.5));
}

// @verifies REQ-1210
#[test]
fn only_the_first_suggestion_of_a_session_can_be_declined() {
    let mut later_set_at_the_raise = declined(50.0, 52.5);
    later_set_at_the_raise.sets[2].load_value = Some(52.5);
    let mut raise_on_a_later_set = met(50.0);
    raise_on_a_later_set.sets[1].raise_suggested_to = Some(52.5);

    assert_eq!(
        first_set_of(&[later_set_at_the_raise, met(50.0)]).0,
        Some(52.5)
    );
    assert_eq!(
        first_set_of(&[raise_on_a_later_set, met(50.0)]).0,
        Some(52.5)
    );
}

// @verifies REQ-1210
// @verifies REQ-1205
#[test]
fn a_timed_exercise_waits_with_five_more_seconds() {
    let range = guidance(Some(30), Some(60));
    let held = || session(3, bilateral(Some(50.0), &[60, 55, 50]));
    let mut first = held();
    first.sets[0].raise_suggested_to = Some(52.5);
    let sessions = [first, held()];
    let mut timed = input(&range, &sessions);
    timed.repetition_kind = "SECS";

    assert_eq!(
        load_and_reps(&suggest_set(&timed, 2, "BILATERAL")),
        suggested(Some(50.0), Some(60))
    );
    assert_eq!(
        load_and_reps(&suggest_set(&timed, 3, "BILATERAL")),
        suggested(Some(50.0), Some(55))
    );
}

// @verifies REQ-1210
// @verifies REQ-1172
// @verifies REQ-1171
#[test]
fn a_declined_raise_changes_neither_the_lower_load_nor_the_top_of_the_profile() {
    let range = guidance(Some(8), Some(12));
    let weak = || session(3, bilateral(Some(50.0), &[7, 6]));
    let mut declined_and_weak = weak();
    declined_and_weak.sets[0].raise_suggested_to = Some(52.5);
    let weak_twice = [declined_and_weak, weak()];
    let at_the_top = [declined(55.0, 57.5), met(55.0)];

    let top = suggest_set(&input(&range, &at_the_top), 1, "BILATERAL");

    assert_eq!(first_set_of(&weak_twice).0, Some(47.5));
    assert_eq!(
        top.progression_outcome,
        Some(ProgressionOutcome::TopOfProfile)
    );
}
