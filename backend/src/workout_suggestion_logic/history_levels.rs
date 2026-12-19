use super::double_progression::{
    ProgressionInput, ProgressionPlan, RecordedSet, SetTarget, extrapolate_target,
    plan_double_progression,
};
use super::explanations::{self, PreviousSet};
use super::{
    approx_eq, canonical_to_profile_units, profile_to_canonical_units, progression_rep_bounds,
    snap_canonical_load_to_profile, snap_to_profile_load, suggest_profile_start_load,
};
use crate::domain::{
    ActiveWorkoutSet, CompletedActiveWorkoutSet, OtherStationHint, SuggestionAlternative,
    SuggestionBasis, SuggestionPreferences, TrainingPlanGuidanceValues,
};
use time::Duration;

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
    pub(crate) preferences: SuggestionPreferences,
    pub(crate) repetition_kind: &'a str,
    pub(crate) load_input_mode: Option<&'a str>,
    pub(crate) has_station: bool,
    pub(crate) profile_loads: &'a [f64],
    pub(crate) guidance: &'a TrainingPlanGuidanceValues,
    pub(crate) started_at_unix_micros: i64,
    pub(crate) sessions: &'a [HistorySession<'a>],
    pub(crate) completed_sets: &'a [CompletedActiveWorkoutSet],
    pub(crate) other_station_hint: Option<&'a OtherStationHint>,
}

type LoadAndRepetitions = (Option<f64>, Option<i32>);

struct LevelSuggestion {
    basis: SuggestionBasis,
    load_value: Option<f64>,
    repetition_value: Option<i32>,
    explanation: Option<String>,
    alternative: Option<SuggestionAlternative>,
}

pub(crate) fn suggest_set(
    input: &SuggestionInput<'_>,
    set_index: i32,
    set_side: &str,
) -> ActiveWorkoutSet {
    let level = level_suggestion(input, set_index, set_side);
    let load_value = match previous_completed_set(input.completed_sets, set_index, set_side) {
        Some(previous) if input.has_station && previous.load_value.is_some() => {
            station_load(input, previous.load_value)
        }
        _ => level.load_value,
    };
    let (basis, repetition_value, explanation) = match adapted_target(input, set_index, set_side) {
        Some((target, explanation)) => (SuggestionBasis::Adapted, Some(target), Some(explanation)),
        None => (level.basis, level.repetition_value, level.explanation),
    };
    let other_station_hint = input
        .other_station_hint
        .filter(|_| basis == SuggestionBasis::None)
        .cloned();
    let explanation = explanation.or_else(|| {
        other_station_hint
            .as_ref()
            .map(|hint| explanations::other_station(hint, input.load_input_mode))
    });

    ActiveWorkoutSet {
        set_index,
        set_side: set_side.to_owned(),
        load_value,
        repetition_value,
        basis,
        explanation,
        alternative: level.alternative,
        other_station_hint,
    }
}

fn planned_set(input: &SuggestionInput<'_>, set_index: i32, set_side: &str) -> LoadAndRepetitions {
    let level = level_suggestion(input, set_index, set_side);
    (level.load_value, level.repetition_value)
}

fn level_suggestion(
    input: &SuggestionInput<'_>,
    set_index: i32,
    set_side: &str,
) -> LevelSuggestion {
    let [last, rest @ ..] = input.sessions else {
        return LevelSuggestion {
            basis: SuggestionBasis::None,
            load_value: start_load(input),
            repetition_value: None,
            explanation: None,
            alternative: None,
        };
    };
    if let Some(plan) = progression_plan(input, last, rest.first())
        && let Some((load_value, repetition_value)) = planned(input, &plan, set_index, set_side)
    {
        return LevelSuggestion {
            basis: SuggestionBasis::Progression,
            load_value,
            repetition_value,
            explanation: Some(explanations::progression(
                &plan,
                input.guidance.rep_min.unwrap_or_default(),
            )),
            alternative: step_down_alternative(input, &plan, set_index, set_side),
        };
    }
    let (load_value, repetition_value) = repeated(input, last, set_index, set_side);
    LevelSuggestion {
        basis: SuggestionBasis::Repeat,
        load_value,
        repetition_value,
        explanation: Some(explanations::repeat()),
        alternative: None,
    }
}

fn step_down_alternative(
    input: &SuggestionInput<'_>,
    plan: &ProgressionPlan,
    set_index: i32,
    set_side: &str,
) -> Option<SuggestionAlternative> {
    let step_down = plan.step_down.as_ref()?;
    Some(SuggestionAlternative {
        load_value: profile_load_to_canonical(input, Some(step_down.load_value)),
        repetition_value: planned_target(
            &step_down.targets,
            set_index,
            set_side,
            input.preferences.set_drop(),
        ),
        explanation: explanations::step_down(
            plan.last_load,
            step_down.load_value,
            input.guidance.rep_min.unwrap_or_default(),
        ),
    })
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

fn adapted_target(
    input: &SuggestionInput<'_>,
    set_index: i32,
    set_side: &str,
) -> Option<(i32, String)> {
    let mut side_sets = input
        .completed_sets
        .iter()
        .filter(|set| set.set_side == set_side && set.set_index < set_index);
    if side_sets.clone().all(|set| follows_plan(input, set)) {
        return None;
    }
    let previous = side_sets.next_back()?;
    let previous_repetitions = previous.repetition_value?;
    let last_session_drop = last_session_drop(input, set_index, set_side);
    let target = match last_session_drop {
        Some((current, before)) => rounded_ratio(previous_repetitions, current, before).max(1),
        None => extrapolate_target(
            previous_repetitions,
            set_index,
            input.preferences.set_drop(),
        ),
    };
    let explanation = explanations::adapted(
        &PreviousSet {
            set_index: previous.set_index,
            set_side: &previous.set_side,
            repetitions: previous_repetitions,
            load_value: previous
                .load_value
                .filter(|_| input.has_station)
                .map(|load| canonical_to_profile_units(load, input.load_input_mode)),
        },
        last_session_drop,
    );
    Some((target, explanation))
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

fn last_session_drop(
    input: &SuggestionInput<'_>,
    set_index: i32,
    set_side: &str,
) -> Option<(i32, i32)> {
    let repetitions_of = |index: i32| {
        input.sessions.first().and_then(|last| {
            last.sets
                .iter()
                .find(|set| set.set_index == index && set.set_side == set_side)
                .and_then(|set| set.repetition_value)
        })
    };
    let current = repetitions_of(set_index).filter(|reps| *reps > 0)?;
    let before = repetitions_of(set_index - 1).filter(|reps| *reps > 0)?;
    Some((current, before))
}

fn rounded_ratio(value: i32, numerator: i32, denominator: i32) -> i32 {
    let scaled = 2 * i64::from(value) * i64::from(numerator) + i64::from(denominator);
    i32::try_from(scaled / (2 * i64::from(denominator))).unwrap_or(i32::MAX)
}

fn profile_load_to_canonical(input: &SuggestionInput<'_>, load: Option<f64>) -> Option<f64> {
    load.filter(|_| input.has_station).map(|load| {
        let snapped = snap_to_profile_load(input.profile_loads, load).unwrap_or(load);
        profile_to_canonical_units(snapped, input.load_input_mode)
    })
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
    gap > Duration::days(i64::from(input.preferences.progression_gap_days)).whole_microseconds()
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
        set_drop: input.preferences.set_drop(),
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
    let repetitions = planned_target(
        &plan.targets,
        set_index,
        set_side,
        input.preferences.set_drop(),
    )?;
    Some((
        profile_load_to_canonical(input, plan.load_value),
        Some(repetitions),
    ))
}

fn planned_target(
    targets: &[SetTarget],
    set_index: i32,
    set_side: &str,
    set_drop: f64,
) -> Option<i32> {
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
            extrapolate_target(reps, set_number, set_drop)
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
