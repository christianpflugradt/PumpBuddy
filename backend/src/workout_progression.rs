use num_traits::{AsPrimitive, ToPrimitive};
use std::collections::HashMap;

const MIN_COVERAGE_RATIO: f64 = 0.80;
const MIN_WORKOUT_PROGRESS_RATIO: f64 = 0.70;
const MAX_WORKOUT_PROGRESS_RATIO: f64 = 1.20;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ProgressionEntryPoint {
    Reps,
    Load,
}

pub(crate) fn enough_data_for_progression(entry_point: ProgressionEntryPoint) -> bool {
    match entry_point {
        ProgressionEntryPoint::Reps => true,
        ProgressionEntryPoint::Load => false,
    }
}

pub(crate) fn has_required_coverage(
    matched_workout_count: i64,
    max_set_index: i32,
    coverage_by_set_index: &HashMap<i32, i64>,
) -> bool {
    if matched_workout_count <= 0 || max_set_index <= 0 {
        return false;
    }

    (1..=max_set_index).all(|set_index| {
        let covered = *coverage_by_set_index.get(&set_index).unwrap_or(&0);
        let covered: f64 = covered.as_();
        let count: f64 = matched_workout_count.as_();
        let ratio = covered / count;
        ratio + f64::EPSILON >= MIN_COVERAGE_RATIO
    })
}

pub(crate) fn compute_workout_progress(
    exercise_scores_by_id: &HashMap<String, Option<i32>>,
    baseline_by_exercise_id: &HashMap<String, i32>,
) -> Option<f64> {
    let total_exercise_count = exercise_scores_by_id.len();
    if total_exercise_count == 0 {
        return None;
    }

    let covered_exercise_count = exercise_scores_by_id
        .keys()
        .filter(|exercise_id| baseline_by_exercise_id.contains_key(*exercise_id))
        .count();

    // Strict majority: exactly 50% baseline coverage is insufficient.
    if covered_exercise_count * 2 <= total_exercise_count {
        return None;
    }

    let clamped_ratios: Vec<f64> = exercise_scores_by_id
        .iter()
        .filter_map(|(exercise_id, score)| {
            let baseline = *baseline_by_exercise_id.get(exercise_id)?;
            let score = (*score)?;
            if baseline <= 0 {
                return None;
            }

            let ratio = f64::from(score) / f64::from(baseline);
            Some(ratio.clamp(MIN_WORKOUT_PROGRESS_RATIO, MAX_WORKOUT_PROGRESS_RATIO))
        })
        .collect();

    if clamped_ratios.is_empty() {
        return None;
    }

    Some(clamped_ratios.iter().sum::<f64>() / clamped_ratios.len().to_f64()?)
}

pub(crate) fn enough_data_for_load_progression() -> bool {
    enough_data_for_progression(ProgressionEntryPoint::Load)
}

#[cfg(test)]
mod tests;
