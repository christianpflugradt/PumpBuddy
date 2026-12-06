use num_traits::ToPrimitive;
use std::collections::HashMap;

const MIN_WORKOUT_PROGRESS_RATIO: f64 = 0.70;
const MAX_WORKOUT_PROGRESS_RATIO: f64 = 1.20;

pub(crate) fn compute_workout_progress(
    exercise_scores_by_id: &HashMap<String, Option<i32>>,
    baseline_by_exercise_id: &HashMap<String, i32>,
) -> Option<f64> {
    let scored_exercise_ids: Vec<&String> = exercise_scores_by_id
        .iter()
        .filter_map(|(exercise_id, score)| score.is_some().then_some(exercise_id))
        .collect();
    let total_exercise_count = scored_exercise_ids.len();
    if total_exercise_count == 0 {
        return None;
    }

    let covered_exercise_count = scored_exercise_ids
        .iter()
        .filter(|exercise_id| baseline_by_exercise_id.contains_key(**exercise_id))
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
    false
}

#[cfg(test)]
mod tests;
