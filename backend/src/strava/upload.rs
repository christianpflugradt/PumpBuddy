use serde::Serialize;

use super::SetSide;

const FILE_VERSION: &str = "1.0";
const CREATOR_NAME: &str = "PumpBuddy";

/// A recorded set of a workout exercise.
#[derive(Debug, Clone, PartialEq)]
pub struct UploadSetInput {
    pub completed_at_micros: i64,
    pub set_index: i32,
    pub side: SetSide,
    /// Repetitions, or seconds for a timed exercise.
    pub value: Option<i32>,
    pub load_kg: Option<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct UploadExerciseInput {
    /// The effective Strava exercise type; `None` when the exercise is not mapped.
    pub exercise_type: Option<String>,
    pub skipped: bool,
    pub timed: bool,
    pub per_side_load: bool,
    pub sets: Vec<UploadSetInput>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct UploadWorkoutInput {
    /// The start as a UTC instant, for example `2026-12-09T17:30:00Z`.
    pub start_time: String,
    pub utc_offset_seconds: i32,
    pub elapsed_seconds: i64,
    pub exercises: Vec<UploadExerciseInput>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct UnmappedExercises;

#[derive(Serialize)]
struct UploadFile {
    version: &'static str,
    start_time: String,
    utc_offset: i32,
    elapsed_time: i64,
    creator: Creator,
    sets: Vec<UploadSet>,
}

#[derive(Serialize)]
struct Creator {
    name: &'static str,
}

#[derive(Serialize)]
struct UploadSet {
    exercise_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    repetitions: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    duration: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    weight: Option<f64>,
}

fn side_rank(side: SetSide) -> u8 {
    match side {
        SetSide::Left => 0,
        SetSide::Right => 1,
        SetSide::Bilateral => 2,
    }
}

/// Strava has no field for a side, so every recorded set, left and right alike, is one entry.
/// The weight of a per-side load is halved because Strava counts the volume once.
fn weight_kg(load_kg: Option<f64>, per_side_load: bool) -> Option<f64> {
    let weight = load_kg.filter(|load| *load > 0.0)? / if per_side_load { 2.0 } else { 1.0 };
    Some((weight * 1000.0).round() / 1000.0)
}

/// Builds the JSON file of a workout, or refuses it when a processed exercise
/// (not skipped, at least one set) has no Strava exercise type.
pub fn build_upload_file(workout: &UploadWorkoutInput) -> Result<String, UnmappedExercises> {
    let mut ordered: Vec<(&UploadSetInput, UploadSet)> = Vec::new();
    for exercise in workout
        .exercises
        .iter()
        .filter(|exercise| !exercise.skipped && !exercise.sets.is_empty())
    {
        let exercise_type = exercise.exercise_type.as_ref().ok_or(UnmappedExercises)?;
        for set in &exercise.sets {
            ordered.push((
                set,
                UploadSet {
                    exercise_type: exercise_type.clone(),
                    repetitions: set.value.filter(|_| !exercise.timed),
                    duration: set.value.filter(|_| exercise.timed),
                    weight: weight_kg(set.load_kg, exercise.per_side_load),
                },
            ));
        }
    }
    ordered.sort_by_key(|(set, _)| (set.completed_at_micros, set.set_index, side_rank(set.side)));

    let file = UploadFile {
        version: FILE_VERSION,
        start_time: workout.start_time.clone(),
        utc_offset: workout.utc_offset_seconds,
        elapsed_time: workout.elapsed_seconds,
        creator: Creator { name: CREATOR_NAME },
        sets: ordered.into_iter().map(|(_, set)| set).collect(),
    };
    serde_json::to_string(&file).map_err(|_| UnmappedExercises)
}

#[cfg(test)]
mod tests;
