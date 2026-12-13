use std::collections::BTreeSet;

/// What the description of a shared workout is built from.
#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutDigest {
    pub exercises: Vec<ExerciseDigest>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ExerciseDigest {
    pub name: String,
    pub skipped: bool,
    /// Repetitions are seconds.
    pub timed: bool,
    /// The load was entered per side, so the recorded total is two equal loads.
    pub per_side_load: bool,
    pub sets: Vec<SetDigest>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct SetDigest {
    pub set_index: i32,
    pub side: SetSide,
    pub repetitions: Option<i32>,
    pub load: Option<f64>,
    /// The unit the set was recorded in, for example `kg` or `lbs`.
    pub load_unit: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SetSide {
    Bilateral,
    Left,
    Right,
}

const NO_VALUE: &str = "—";
const GROUP_SEPARATOR: &str = " · ";
const FOOTER: &str = "Tracked with PumpBuddy\nhttps://github.com/christianpflugradt/PumpBuddy";

/// The name of the activity: the plan name, followed by ` @ <gym>` when
/// `include_gym_name` is on and the workout has a gym.
#[must_use]
pub fn activity_name(plan_name: &str, gym_name: Option<&str>, include_gym_name: bool) -> String {
    gym_name
        .map(str::trim)
        .filter(|name| include_gym_name && !name.is_empty())
        .map_or_else(
            || plan_name.to_owned(),
            |gym| format!("{plan_name} @ {gym}"),
        )
}

/// The description of an upload: Strava shows the sets itself, so only the footer remains.
#[must_use]
pub fn upload_description() -> String {
    FOOTER.to_owned()
}

/// Builds the English description: a summary line, one line per processed exercise and
/// the footer. A workout without a processed exercise has only the footer.
#[must_use]
pub fn describe_workout(workout: &WorkoutDigest) -> String {
    let processed: Vec<&ExerciseDigest> = workout
        .exercises
        .iter()
        .filter(|exercise| !exercise.skipped && !exercise.sets.is_empty())
        .collect();
    if processed.is_empty() {
        return FOOTER.to_owned();
    }
    let set_count: usize = processed.iter().map(|exercise| set_count(exercise)).sum();
    let lines = processed
        .iter()
        .map(|exercise| format!("{}: {}", exercise.name, sets_text(exercise)))
        .collect::<Vec<_>>()
        .join("\n");
    format!(
        "{}\n\n{lines}\n\n{FOOTER}",
        summary_line(processed.len(), set_count)
    )
}

fn set_count(exercise: &ExerciseDigest) -> usize {
    exercise
        .sets
        .iter()
        .map(|set| set.set_index)
        .collect::<BTreeSet<_>>()
        .len()
}

fn summary_line(exercises: usize, sets: usize) -> String {
    format!(
        "{exercises} {} · {sets} {}",
        if exercises == 1 {
            "exercise"
        } else {
            "exercises"
        },
        if sets == 1 { "set" } else { "sets" },
    )
}

fn sets_text(exercise: &ExerciseDigest) -> String {
    let unilateral = exercise
        .sets
        .iter()
        .any(|set| set.side != SetSide::Bilateral);
    if !unilateral {
        return grouped_sets(exercise, exercise.sets.iter().collect());
    }
    let (right, left): (Vec<&SetDigest>, Vec<&SetDigest>) = exercise
        .sets
        .iter()
        .partition(|set| set.side == SetSide::Right);
    let left = side_text(exercise, left);
    let right = side_text(exercise, right);
    if left == right {
        format!("{left} (both sides)")
    } else {
        format!("L {left} | R {right}")
    }
}

fn side_text(exercise: &ExerciseDigest, sets: Vec<&SetDigest>) -> String {
    if sets.is_empty() {
        NO_VALUE.to_owned()
    } else {
        grouped_sets(exercise, sets)
    }
}

/// Consecutive sets with the same load share it.
fn grouped_sets(exercise: &ExerciseDigest, mut sets: Vec<&SetDigest>) -> String {
    sets.sort_by_key(|set| set.set_index);
    sets.chunk_by(|a, b| {
        load_text(a, exercise.per_side_load) == load_text(b, exercise.per_side_load)
    })
    .map(|run| run_text(run, exercise))
    .collect::<Vec<_>>()
    .join(GROUP_SEPARATOR)
}

fn run_text(run: &[&SetDigest], exercise: &ExerciseDigest) -> String {
    let load = run
        .first()
        .and_then(|set| load_text(set, exercise.per_side_load));
    let repetitions: Vec<Option<String>> = run
        .iter()
        .map(|set| repetition_text(set, exercise.timed))
        .collect();
    let none_recorded = repetitions.iter().all(Option::is_none);
    let values = |separator: &str| {
        repetitions
            .iter()
            .map(|value| value.as_deref().unwrap_or(NO_VALUE))
            .collect::<Vec<_>>()
            .join(separator)
    };
    match load {
        Some(load) if none_recorded => vec![load; run.len()].join(", "),
        Some(load) => format!("{load} × {}", values(", ")),
        None if none_recorded => values(", "),
        None if exercise.timed => values(", "),
        None => format!("{} reps", values(" / ")),
    }
}

fn load_text(set: &SetDigest, per_side: bool) -> Option<String> {
    set.load.map(|value| {
        if per_side {
            format!("2×{} {}", number(value / 2.0), set.load_unit)
        } else {
            format!("{} {}", number(value), set.load_unit)
        }
    })
}

fn repetition_text(set: &SetDigest, timed: bool) -> Option<String> {
    set.repetitions.filter(|value| *value > 0).map(|value| {
        if timed {
            duration(value)
        } else {
            value.to_string()
        }
    })
}

fn duration(seconds: i32) -> String {
    if seconds < 60 {
        format!("{seconds} s")
    } else {
        format!("{}:{:02}", seconds / 60, seconds % 60)
    }
}

fn number(value: f64) -> String {
    let text = format!("{value:.2}");
    text.trim_end_matches('0').trim_end_matches('.').to_owned()
}

#[cfg(test)]
mod tests;
