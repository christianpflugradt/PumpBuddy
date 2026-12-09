use std::collections::BTreeMap;

/// What the description of a shared workout is built from.
#[derive(Debug, Clone, PartialEq)]
pub struct WorkoutDigest {
    pub gym_name: Option<String>,
    pub exercises: Vec<ExerciseDigest>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ExerciseDigest {
    pub name: String,
    pub skipped: bool,
    /// Repetitions are seconds.
    pub timed: bool,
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

/// Builds the English description: the gym name when `include_gym_name` is on and the
/// workout has one, then one line per processed exercise. Set values read like the set
/// lines of the workout detail screen.
#[must_use]
pub fn describe_workout(workout: &WorkoutDigest, include_gym_name: bool) -> String {
    let gym_line = workout
        .gym_name
        .as_deref()
        .map(str::trim)
        .filter(|name| include_gym_name && !name.is_empty())
        .map(|name| format!("Gym: {name}"));
    let exercise_lines = workout
        .exercises
        .iter()
        .filter(|exercise| !exercise.skipped && !exercise.sets.is_empty())
        .map(exercise_line);
    gym_line
        .into_iter()
        .chain(exercise_lines)
        .collect::<Vec<_>>()
        .join("\n")
}

fn exercise_line(exercise: &ExerciseDigest) -> String {
    let unilateral = exercise
        .sets
        .iter()
        .any(|set| set.side != SetSide::Bilateral);
    let sets = if unilateral {
        unilateral_sets(exercise)
    } else {
        bilateral_sets(exercise)
    };
    format!("{}: {}", exercise.name, sets.join(", "))
}

fn bilateral_sets(exercise: &ExerciseDigest) -> Vec<String> {
    let mut sets: Vec<&SetDigest> = exercise.sets.iter().collect();
    sets.sort_by_key(|set| set.set_index);
    sets.into_iter()
        .map(|set| set_value(set, exercise.timed))
        .collect()
}

fn unilateral_sets(exercise: &ExerciseDigest) -> Vec<String> {
    let mut rows: BTreeMap<i32, [Option<&SetDigest>; 2]> = BTreeMap::new();
    for set in &exercise.sets {
        let row = rows.entry(set.set_index).or_default();
        row[usize::from(set.side == SetSide::Right)] = Some(set);
    }
    rows.values()
        .map(|[left, right]| {
            format!(
                "L: {} / R: {}",
                side_value(*left, exercise.timed),
                side_value(*right, exercise.timed)
            )
        })
        .collect()
}

fn side_value(set: Option<&SetDigest>, timed: bool) -> String {
    set.map_or_else(|| NO_VALUE.to_owned(), |set| set_value(set, timed))
}

fn set_value(set: &SetDigest, timed: bool) -> String {
    let load = set
        .load
        .map(|value| format!("{} {}", number(value), set.load_unit));
    let repetitions = set.repetitions.filter(|value| *value > 0).map(|value| {
        if timed {
            format!("{value} s")
        } else {
            value.to_string()
        }
    });
    match (load, repetitions) {
        (Some(load), Some(repetitions)) => format!("{load} x {repetitions}"),
        (None, Some(repetitions)) if timed => repetitions,
        (None, Some(repetitions)) => format!("{repetitions} reps"),
        (Some(load), None) => load,
        (None, None) => NO_VALUE.to_owned(),
    }
}

fn number(value: f64) -> String {
    let text = format!("{value:.2}");
    text.trim_end_matches('0').trim_end_matches('.').to_owned()
}

#[cfg(test)]
mod tests;
