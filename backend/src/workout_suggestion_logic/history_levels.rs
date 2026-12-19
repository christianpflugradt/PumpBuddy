use super::double_progression::{
    DEFAULT_SET_DROP, ProgressionInput, ProgressionPlan, RecordedSet, SetTarget,
    extrapolate_target, plan_double_progression,
};
use super::{
    approx_eq, canonical_to_profile_units, profile_to_canonical_units, progression_rep_bounds,
    snap_canonical_load_to_profile, snap_to_profile_load, suggest_profile_start_load,
};
use crate::domain::{ActiveWorkoutSet, CompletedActiveWorkoutSet, TrainingPlanGuidanceValues};
use time::Duration;

const PROGRESSION_GAP_DAYS: i64 = 28;
const SIDE_LEFT: &str = "LEFT";
const SIDE_RIGHT: &str = "RIGHT";

#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct HistorySet<'a> {
    pub(crate) set_index: i32,
    pub(crate) set_side: &'a str,
    pub(crate) load_value: Option<f64>,
    pub(crate) repetition_value: Option<i32>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct HistorySession<'a> {
    pub(crate) completed_at_unix_micros: i64,
    pub(crate) sets: Vec<HistorySet<'a>>,
}

pub(crate) struct SuggestionInput<'a> {
    pub(crate) repetition_kind: &'a str,
    pub(crate) load_input_mode: Option<&'a str>,
    pub(crate) has_station: bool,
    pub(crate) profile_loads: &'a [f64],
    pub(crate) guidance: &'a TrainingPlanGuidanceValues,
    pub(crate) started_at_unix_micros: i64,
    pub(crate) sessions: &'a [HistorySession<'a>],
    pub(crate) completed_sets: &'a [CompletedActiveWorkoutSet],
}

type LoadAndRepetitions = (Option<f64>, Option<i32>);

pub(crate) fn suggest_set(
    input: &SuggestionInput<'_>,
    set_index: i32,
    set_side: &str,
) -> ActiveWorkoutSet {
    let (planned_load, planned_repetitions) = planned_set(input, set_index, set_side);
    let load_value = match previous_completed_set(input.completed_sets, set_index, set_side) {
        Some(previous) if input.has_station && previous.load_value.is_some() => {
            station_load(input, previous.load_value)
        }
        _ => planned_load,
    };

    ActiveWorkoutSet {
        set_index,
        set_side: set_side.to_owned(),
        load_value,
        repetition_value: running_target(input, set_index, set_side, planned_repetitions),
    }
}

fn planned_set(input: &SuggestionInput<'_>, set_index: i32, set_side: &str) -> LoadAndRepetitions {
    match input.sessions {
        [] => (start_load(input), None),
        [last, rest @ ..] => progression_plan(input, last, rest.first())
            .and_then(|plan| planned(input, &plan, set_index, set_side))
            .unwrap_or_else(|| repeated(input, last, set_index, set_side)),
    }
}

fn previous_completed_set<'a>(
    completed_sets: &'a [CompletedActiveWorkoutSet],
    set_index: i32,
    set_side: &str,
) -> Option<&'a CompletedActiveWorkoutSet> {
    completed_sets.iter().rfind(|set| {
        set.set_index < set_index
            || (set.set_index == set_index && set_side == SIDE_RIGHT && set.set_side == SIDE_LEFT)
    })
}

fn running_target(
    input: &SuggestionInput<'_>,
    set_index: i32,
    set_side: &str,
    planned_repetitions: Option<i32>,
) -> Option<i32> {
    let mut side_sets = input
        .completed_sets
        .iter()
        .filter(|set| set.set_side == set_side && set.set_index < set_index);
    if side_sets.clone().all(|set| follows_plan(input, set)) {
        return planned_repetitions;
    }
    let Some(previous_repetitions) = side_sets.next_back().and_then(|set| set.repetition_value)
    else {
        return planned_repetitions;
    };
    Some(rescaled_target(
        input,
        previous_repetitions,
        set_index,
        set_side,
    ))
}

fn follows_plan(input: &SuggestionInput<'_>, set: &CompletedActiveWorkoutSet) -> bool {
    let (planned_load, planned_repetitions) = planned_set(input, set.set_index, &set.set_side);
    let kept_load = !input.has_station
        || match (planned_load, set.load_value) {
            (Some(planned), Some(recorded)) => approx_eq(planned, recorded),
            (planned, recorded) => planned.is_none() && recorded.is_none(),
        };
    let reached_target = matches!(
        (planned_repetitions, set.repetition_value),
        (Some(target), Some(repetitions)) if repetitions >= target
    );
    kept_load && reached_target
}

fn rescaled_target(
    input: &SuggestionInput<'_>,
    previous_repetitions: i32,
    set_index: i32,
    set_side: &str,
) -> i32 {
    let last_session_repetitions = |index: i32| {
        input.sessions.first().and_then(|last| {
            last.sets
                .iter()
                .find(|set| set.set_index == index && set.set_side == set_side)
                .and_then(|set| set.repetition_value)
        })
    };
    match (
        last_session_repetitions(set_index),
        last_session_repetitions(set_index - 1),
    ) {
        (Some(current), Some(before)) if current > 0 && before > 0 => {
            rounded_ratio(previous_repetitions, current, before).max(1)
        }
        _ => extrapolate_target(previous_repetitions, set_index, DEFAULT_SET_DROP),
    }
}

fn rounded_ratio(value: i32, numerator: i32, denominator: i32) -> i32 {
    let scaled = 2 * i64::from(value) * i64::from(numerator) + i64::from(denominator);
    i32::try_from(scaled / (2 * i64::from(denominator))).unwrap_or(i32::MAX)
}

fn start_load(input: &SuggestionInput<'_>) -> Option<f64> {
    if !input.has_station {
        return None;
    }
    suggest_profile_start_load(input.profile_loads)
        .map(|load| profile_to_canonical_units(load, input.load_input_mode))
}

fn station_load(input: &SuggestionInput<'_>, recorded_load: Option<f64>) -> Option<f64> {
    if !input.has_station {
        return None;
    }
    match recorded_load {
        Some(load) => {
            snap_canonical_load_to_profile(load, input.load_input_mode, input.profile_loads)
        }
        None => start_load(input),
    }
}

fn exceeds_gap(input: &SuggestionInput<'_>, last: &HistorySession<'_>) -> bool {
    let gap = i128::from(input.started_at_unix_micros) - i128::from(last.completed_at_unix_micros);
    gap > Duration::days(PROGRESSION_GAP_DAYS).whole_microseconds()
}

fn progression_plan(
    input: &SuggestionInput<'_>,
    last: &HistorySession<'_>,
    previous: Option<&HistorySession<'_>>,
) -> Option<ProgressionPlan> {
    let previous = previous?;
    let (rep_min, rep_max) = progression_rep_bounds(
        input.repetition_kind,
        input.guidance.rep_min,
        input.guidance.rep_max,
    )?;
    if exceeds_gap(input, last) {
        return None;
    }

    let last_session = recorded_sets(input, last);
    let previous_session = recorded_sets(input, previous);
    plan_double_progression(&ProgressionInput {
        rep_min,
        rep_max,
        target_sets: input.guidance.target_sets,
        set_drop: DEFAULT_SET_DROP,
        profile_loads: input.profile_loads,
        last_session: &last_session,
        previous_session: Some(&previous_session),
    })
}

fn recorded_sets<'a>(
    input: &SuggestionInput<'_>,
    session: &HistorySession<'a>,
) -> Vec<RecordedSet<'a>> {
    session
        .sets
        .iter()
        .filter_map(|set| {
            Some(RecordedSet {
                set_index: set.set_index,
                set_side: set.set_side,
                load_value: set
                    .load_value
                    .filter(|_| input.has_station)
                    .map(|load| canonical_to_profile_units(load, input.load_input_mode)),
                reps: set.repetition_value?,
            })
        })
        .collect()
}

fn planned(
    input: &SuggestionInput<'_>,
    plan: &ProgressionPlan,
    set_index: i32,
    set_side: &str,
) -> Option<LoadAndRepetitions> {
    let repetitions = planned_target(&plan.targets, set_index, set_side)?;
    let load_value = plan.load_value.filter(|_| input.has_station).map(|load| {
        let snapped = snap_to_profile_load(input.profile_loads, load).unwrap_or(load);
        profile_to_canonical_units(snapped, input.load_input_mode)
    });
    Some((load_value, Some(repetitions)))
}

fn planned_target(targets: &[SetTarget], set_index: i32, set_side: &str) -> Option<i32> {
    let side_targets: Vec<&SetTarget> = targets
        .iter()
        .filter(|target| target.set_side == set_side)
        .collect();
    if let Some(target) = side_targets
        .iter()
        .find(|target| target.set_index == set_index)
    {
        return Some(target.reps);
    }
    let last_target = side_targets.last()?;
    Some(
        (last_target.set_index + 1..=set_index).fold(last_target.reps, |reps, set_number| {
            extrapolate_target(reps, set_number, DEFAULT_SET_DROP)
        }),
    )
}

fn repeated(
    input: &SuggestionInput<'_>,
    last: &HistorySession<'_>,
    set_index: i32,
    set_side: &str,
) -> LoadAndRepetitions {
    let same_side = || last.sets.iter().filter(|set| set.set_side == set_side);
    let repeated_set = same_side()
        .find(|set| set.set_index == set_index)
        .or_else(|| same_side().max_by_key(|set| set.set_index))
        .or_else(|| last.sets.last());

    match repeated_set {
        Some(set) => (station_load(input, set.load_value), set.repetition_value),
        None => (start_load(input), None),
    }
}

#[cfg(test)]
mod tests;
