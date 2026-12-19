use super::{HistorySession, HistorySet, SuggestionInput, suggest_set};
use crate::domain::{
    ActiveWorkoutSet, CompletedActiveWorkoutSet, OtherStationHint, SuggestionAlternative,
    SuggestionBasis, SuggestionPreferences, TrainingPlanGuidanceValues,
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
        preferences: SuggestionPreferences::default(),
        repetition_kind: "REPS",
        load_input_mode: Some("TOTAL"),
        has_station: true,
        profile_loads: &PROFILE,
        guidance,
        started_at_unix_micros: 0,
        sessions,
        completed_sets: &[],
        other_station_hint: None,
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

fn basis_and_explanation(set: &ActiveWorkoutSet) -> (SuggestionBasis, Option<&str>) {
    (set.basis, set.explanation.as_deref())
}

// @verifies REQ-1184
// @verifies REQ-1185
#[test]
fn every_level_states_its_basis_and_explains_itself() {
    let range = guidance(Some(8), Some(15));
    let one_session = [session(3, bilateral(Some(50.0), &[12, 11, 10]))];
    let sessions = progression_sessions();
    let deviation = [completed(1, "BILATERAL", 50.0, 12)];
    let mut adapted = input(&range, &sessions);
    adapted.completed_sets = &deviation;

    assert_eq!(
        basis_and_explanation(&suggest_set(&input(&range, &[]), 1, "BILATERAL")),
        (SuggestionBasis::None, None)
    );
    assert_eq!(
        basis_and_explanation(&suggest_set(&input(&range, &one_session), 1, "BILATERAL")),
        (SuggestionBasis::Repeat, Some("Repeats your last session."))
    );
    assert_eq!(
        basis_and_explanation(&suggest_set(&input(&range, &sessions), 1, "BILATERAL")),
        (
            SuggestionBasis::Progression,
            Some("All sets reached their thresholds. Load goes from 50 to 52.5 kg.")
        )
    );
    assert_eq!(
        basis_and_explanation(&suggest_set(&adapted, 2, "BILATERAL")),
        (
            SuggestionBasis::Adapted,
            Some(
                "Set 1: 12 reps at 50 kg. Target follows your last session's drop from 15 to 14 reps."
            )
        )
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

// @verifies REQ-1186
#[test]
fn the_step_down_is_offered_beside_the_plan_load() {
    let range = guidance(Some(8), Some(12));
    let sessions = [
        session(3, bilateral(Some(50.0), &[7, 6])),
        session(7, bilateral(Some(50.0), &[7, 6])),
    ];

    let suggestion = suggest_set(&input(&range, &sessions), 1, "BILATERAL");

    assert_eq!(load_and_reps(&suggestion), suggested(Some(50.0), Some(8)));
    assert_eq!(
        suggestion.alternative,
        Some(SuggestionAlternative {
            load_value: Some(47.5),
            repetition_value: Some(8),
            explanation:
                "Two sessions stayed below 8 reps at 50 kg. 47.5 kg is the lighter option."
                    .to_owned(),
        })
    );
}

// @verifies REQ-1187
#[test]
fn the_other_station_hint_never_changes_the_suggested_values() {
    let range = guidance(Some(8), Some(12));
    let hint = OtherStationHint {
        station_name: "Dumbbell rack".to_owned(),
        load_value: Some(30.0),
        repetition_value: Some(12),
        completed_at: "2026-03-10T09:30:00Z".to_owned(),
    };
    let one_session = [session(3, bilateral(Some(50.0), &[12]))];
    let mut without_history = input(&range, &[]);
    without_history.other_station_hint = Some(&hint);
    let mut with_history = input(&range, &one_session);
    with_history.other_station_hint = Some(&hint);

    let hinted = suggest_set(&without_history, 1, "BILATERAL");

    assert_eq!(load_and_reps(&hinted), suggested(Some(45.0), None));
    assert_eq!(hinted.other_station_hint.as_ref(), Some(&hint));
    assert_eq!(
        hinted.explanation.as_deref(),
        Some("No history at this station. Last time at Dumbbell rack: 12 reps at 30 kg.")
    );
    assert_eq!(
        suggest_set(&with_history, 1, "BILATERAL").other_station_hint,
        None
    );
}

// @verifies REQ-1193
#[test]
fn zero_set_drop_sets_every_threshold_to_rep_max() {
    let range = guidance(Some(8), Some(15));
    let sessions = progression_sessions();
    let mut configured = input(&range, &sessions);

    for (percent, expected) in [(10, [15, 14, 12]), (0, [15, 15, 15])] {
        configured.preferences.set_drop_percent = percent;
        let plan = super::progression_plan(&configured, &sessions[0], Some(&sessions[1]))
            .expect("history should support progression");
        let thresholds: Vec<_> = plan.checks.iter().map(|check| check.threshold).collect();
        assert_eq!(thresholds, expected);
    }
}
