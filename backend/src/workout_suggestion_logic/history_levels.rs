use super::double_progression::{
    DEFAULT_SET_DROP, ProgressionInput, ProgressionPlan, RecordedSet, SetTarget,
    extrapolate_target, plan_double_progression,
};
use super::{
    canonical_to_profile_units, profile_to_canonical_units, progression_rep_bounds,
    snap_canonical_load_to_profile, snap_to_profile_load, suggest_profile_start_load,
};
use crate::domain::{ActiveWorkoutSet, TrainingPlanGuidanceValues};
use time::Duration;

const PROGRESSION_GAP_DAYS: i64 = 28;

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
}

type LoadAndRepetitions = (Option<f64>, Option<i32>);

pub(crate) fn suggest_set(
    input: &SuggestionInput<'_>,
    set_index: i32,
    set_side: &str,
) -> ActiveWorkoutSet {
    let (load_value, repetition_value) = match input.sessions {
        [] => (start_load(input), None),
        [last, rest @ ..] => progression_plan(input, last, rest.first())
            .and_then(|plan| planned(input, &plan, set_index, set_side))
            .unwrap_or_else(|| repeated(input, last, set_index, set_side)),
    };

    ActiveWorkoutSet {
        set_index,
        set_side: set_side.to_owned(),
        load_value,
        repetition_value,
    }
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
