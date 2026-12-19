use crate::domain::{
    ActiveWorkoutSet, CompletedActiveWorkoutSet, REPETITION_KIND_REPS, REPETITION_KIND_SECS,
    SuggestionBasis, normalize_repetition_kind,
};

mod double_progression;
mod explanations;
mod history_levels;

pub(crate) use history_levels::{HistorySession, HistorySet, SuggestionInput, suggest_set};

const DEFAULT_REPS: i32 = 10;
const FREE_MODE_DEFAULT_LOAD_KG: f64 = 10.0;
const FORMULA_BASELINE_LOAD_KG: f64 = 20.0;
const BOUNDED_DISCRETE_START_RATIO: f64 = 0.30;
const FLOAT_TOLERANCE: f64 = 1e-9;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum LoadStepDirection {
    Increase,
    Decrease,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct NextSetPlan {
    pub(crate) set_index: i32,
    pub(crate) set_side: String,
}

fn approx_eq(left: f64, right: f64) -> bool {
    (left - right).abs() <= FLOAT_TOLERANCE
}

pub(crate) fn step_profile_load(
    profile_loads_kg: &[f64],
    current_load_kg: f64,
    direction: LoadStepDirection,
) -> Option<f64> {
    if profile_loads_kg.is_empty() || !current_load_kg.is_finite() {
        return None;
    }

    let min = profile_loads_kg[0];
    let max = profile_loads_kg[profile_loads_kg.len() - 1];

    if current_load_kg < min {
        return Some(min);
    }
    if current_load_kg > max {
        return Some(max);
    }

    for (idx, load) in profile_loads_kg.iter().enumerate() {
        if approx_eq(current_load_kg, *load) {
            return Some(match direction {
                LoadStepDirection::Decrease => {
                    if idx == 0 {
                        *load
                    } else {
                        profile_loads_kg[idx - 1]
                    }
                }
                LoadStepDirection::Increase => {
                    if idx + 1 >= profile_loads_kg.len() {
                        *load
                    } else {
                        profile_loads_kg[idx + 1]
                    }
                }
            });
        }

        if current_load_kg < *load {
            return Some(match direction {
                LoadStepDirection::Decrease => profile_loads_kg[idx - 1],
                LoadStepDirection::Increase => *load,
            });
        }
    }

    Some(max)
}

pub(crate) fn snap_to_profile_load(profile_loads_kg: &[f64], current_load_kg: f64) -> Option<f64> {
    if profile_loads_kg.is_empty() || !current_load_kg.is_finite() {
        return None;
    }

    if let Some(exact_match) = profile_loads_kg
        .iter()
        .copied()
        .find(|load| approx_eq(current_load_kg, *load))
    {
        return Some(exact_match);
    }

    let lower = step_profile_load(
        profile_loads_kg,
        current_load_kg,
        LoadStepDirection::Decrease,
    )?;
    let upper = step_profile_load(
        profile_loads_kg,
        current_load_kg,
        LoadStepDirection::Increase,
    )?;

    let lower_distance = (current_load_kg - lower).abs();
    let upper_distance = (upper - current_load_kg).abs();

    if upper_distance + FLOAT_TOLERANCE < lower_distance {
        Some(upper)
    } else {
        Some(lower)
    }
}

pub(crate) fn suggest_profile_start_load(profile_loads_kg: &[f64]) -> Option<f64> {
    if profile_loads_kg.is_empty() {
        return None;
    }

    if is_formula_min_step_profile(profile_loads_kg) {
        suggest_formula_min_step_start_load(profile_loads_kg)
    } else {
        suggest_bounded_discrete_start_load(profile_loads_kg)
    }
}

fn suggest_bounded_discrete_start_load(profile_loads_kg: &[f64]) -> Option<f64> {
    let max = *profile_loads_kg.last()?;
    let target = max * BOUNDED_DISCRETE_START_RATIO;
    profile_loads_kg
        .iter()
        .copied()
        .find(|load| *load + FLOAT_TOLERANCE >= target)
        .or(Some(max))
}

fn suggest_formula_min_step_start_load(profile_loads_kg: &[f64]) -> Option<f64> {
    if profile_loads_kg
        .iter()
        .any(|load| approx_eq(*load, FORMULA_BASELINE_LOAD_KG))
    {
        return Some(FORMULA_BASELINE_LOAD_KG);
    }

    profile_loads_kg
        .iter()
        .copied()
        .find(|load| *load > FORMULA_BASELINE_LOAD_KG + FLOAT_TOLERANCE)
        .or_else(|| profile_loads_kg.last().copied())
}

fn is_formula_min_step_profile(profile_loads_kg: &[f64]) -> bool {
    if profile_loads_kg.len() < 2 {
        return false;
    }

    let mut deltas = profile_loads_kg
        .windows(2)
        .map(|window| window[1] - window[0]);
    let first_delta = deltas.next().unwrap_or_default();

    if first_delta <= FLOAT_TOLERANCE {
        return false;
    }

    deltas.all(|delta| (delta - first_delta).abs() <= FLOAT_TOLERANCE)
}

fn snap_canonical_load_to_profile(
    load_value: f64,
    load_input_mode: Option<&str>,
    profile_loads: &[f64],
) -> Option<f64> {
    snap_to_profile_load(
        profile_loads,
        canonical_to_profile_units(load_value, load_input_mode),
    )
    .map(|snapped| profile_to_canonical_units(snapped, load_input_mode))
}

fn canonical_to_profile_units(load_value: f64, load_input_mode: Option<&str>) -> f64 {
    if matches!(load_input_mode, Some("PER_SIDE")) {
        load_value / 2.0
    } else {
        load_value
    }
}

fn profile_to_canonical_units(load_value: f64, load_input_mode: Option<&str>) -> f64 {
    if matches!(load_input_mode, Some("PER_SIDE")) {
        load_value * 2.0
    } else {
        load_value
    }
}

pub(crate) fn clamp_profile_loads_to_max(
    profile_loads: &[f64],
    max_load_kg: f64,
    load_input_mode: Option<&str>,
) -> Vec<f64> {
    let allowed: Vec<f64> = profile_loads
        .iter()
        .copied()
        .filter(|load| {
            profile_to_canonical_units(*load, load_input_mode) <= max_load_kg + FLOAT_TOLERANCE
        })
        .collect();
    if allowed.is_empty() {
        return profile_loads
            .iter()
            .copied()
            .min_by(f64::total_cmp)
            .into_iter()
            .collect();
    }
    allowed
}

pub(crate) fn derive_next_set_plan(
    set_tracking_mode: Option<&str>,
    completed_sets: &[CompletedActiveWorkoutSet],
) -> NextSetPlan {
    match (
        set_tracking_mode,
        completed_sets.last().map(|set| set.set_side.as_str()),
        completed_sets.last().map(|set| set.set_index),
    ) {
        (Some("UNILATERAL"), Some("LEFT"), Some(last_index)) => NextSetPlan {
            set_index: last_index,
            set_side: "RIGHT".to_owned(),
        },
        (Some("UNILATERAL"), _, Some(last_index)) => NextSetPlan {
            set_index: last_index + 1,
            set_side: "LEFT".to_owned(),
        },
        (Some("UNILATERAL"), _, None) => NextSetPlan {
            set_index: 1,
            set_side: "LEFT".to_owned(),
        },
        (_, _, Some(last_index)) => NextSetPlan {
            set_index: last_index + 1,
            set_side: "BILATERAL".to_owned(),
        },
        (_, _, None) => NextSetPlan {
            set_index: 1,
            set_side: "BILATERAL".to_owned(),
        },
    }
}

pub(crate) fn free_mode_suggested_set(
    completed_sets: &[CompletedActiveWorkoutSet],
    repetition_kind: &str,
    next_set: NextSetPlan,
) -> ActiveWorkoutSet {
    let last_set = completed_sets.last();
    let repetition_value =
        if normalize_repetition_kind(Some(repetition_kind)) == REPETITION_KIND_SECS {
            None
        } else {
            last_set.map_or(Some(DEFAULT_REPS), |set| set.repetition_value)
        };

    ActiveWorkoutSet {
        set_index: next_set.set_index,
        set_side: next_set.set_side,
        load_value: Some(
            last_set
                .and_then(|set| set.load_value)
                .unwrap_or(FREE_MODE_DEFAULT_LOAD_KG),
        ),
        repetition_value,
        basis: SuggestionBasis::None,
        explanation: None,
        alternative: None,
        other_station_hint: None,
    }
}

fn progression_rep_bounds(
    repetition_kind: &str,
    rep_min: Option<i32>,
    rep_max: Option<i32>,
) -> Option<(i32, i32)> {
    match (rep_min, rep_max) {
        (Some(min), Some(max))
            if min <= max
                && normalize_repetition_kind(Some(repetition_kind)) == REPETITION_KIND_REPS =>
        {
            Some((min, max))
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests;
