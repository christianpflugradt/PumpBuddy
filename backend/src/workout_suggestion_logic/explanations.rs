use super::canonical_to_profile_units;
use super::double_progression::{ProgressionOutcome, ProgressionPlan, ThresholdCheck};
use crate::domain::OtherStationHint;

pub(crate) struct PreviousSet<'a> {
    pub(crate) set_index: i32,
    pub(crate) set_side: &'a str,
    pub(crate) repetitions: i32,
    pub(crate) load_value: Option<f64>,
}

pub(crate) fn repeat() -> String {
    "Repeats your last session.".to_owned()
}

pub(crate) fn progression(plan: &ProgressionPlan, rep_min: i32) -> String {
    let current = plan.last_load;
    match plan.outcome {
        ProgressionOutcome::RaiseRepetitions => {
            let checks = plan
                .checks
                .iter()
                .map(threshold_check)
                .collect::<Vec<_>>()
                .join(", ");
            let keep = current.map_or_else(
                || "Add reps.".to_owned(),
                |load| format!("Keep {} kg.", kg(load)),
            );
            format!("{}. {keep}", capitalized(&checks))
        }
        ProgressionOutcome::RaiseLoad => match (current, plan.load_value) {
            (Some(from), Some(to)) => format!(
                "All sets reached their thresholds. Load goes from {} to {} kg.",
                kg(from),
                kg(to)
            ),
            _ => "All sets reached their thresholds.".to_owned(),
        },
        ProgressionOutcome::HoldOnCoarseProfile => {
            let keep = current.map_or_else(
                || "Add reps.".to_owned(),
                |load| format!("Keep {} kg and add reps.", kg(load)),
            );
            format!("Next load would drop below {rep_min} reps. {keep}")
        }
        ProgressionOutcome::TopOfProfile => current.map_or_else(
            || "All sets reached their thresholds and there is no load to raise.".to_owned(),
            |load| {
                format!(
                    "All sets reached their thresholds and {} kg is the top of the profile.",
                    kg(load)
                )
            },
        ),
    }
}

pub(crate) fn step_down(current: Option<f64>, lower: f64, rep_min: i32) -> String {
    let at = current.map_or_else(String::new, |load| format!(" at {} kg", kg(load)));
    format!(
        "Two sessions stayed below {rep_min} reps{at}. {} kg is the lighter option.",
        kg(lower)
    )
}

pub(crate) fn adapted(previous: &PreviousSet<'_>, last_session_drop: Option<(i32, i32)>) -> String {
    let at = previous
        .load_value
        .map_or_else(String::new, |load| format!(" at {} kg", kg(load)));
    let basis = last_session_drop.map_or_else(
        || "the default drop between sets".to_owned(),
        |(current, before)| format!("your last session's drop from {before} to {current} reps"),
    );
    format!(
        "{}: {} reps{at}. Target follows {basis}.",
        capitalized(&set_label(previous.set_index, previous.set_side)),
        previous.repetitions
    )
}

pub(crate) fn other_station(hint: &OtherStationHint, load_input_mode: Option<&str>) -> String {
    let reps = hint
        .repetition_value
        .map_or_else(String::new, |reps| format!(" {reps} reps"));
    let at = hint.load_value.map_or_else(String::new, |load| {
        format!(
            " at {} kg",
            kg(canonical_to_profile_units(load, load_input_mode))
        )
    });
    let last_time = if reps.is_empty() && at.is_empty() {
        String::new()
    } else {
        format!(" Last time at {}:{reps}{at}.", hint.station_name)
    };
    format!("No history at this station.{last_time}")
}

fn threshold_check(check: &ThresholdCheck) -> String {
    let label = set_label(check.set_index, &check.set_side);
    match check.reps {
        Some(reps) => format!("{label}: {reps} of at least {}", check.threshold),
        None => format!("{label}: missing, at least {}", check.threshold),
    }
}

fn set_label(set_index: i32, set_side: &str) -> String {
    match set_side {
        "LEFT" => format!("left set {set_index}"),
        "RIGHT" => format!("right set {set_index}"),
        _ => format!("set {set_index}"),
    }
}

fn capitalized(text: &str) -> String {
    let mut characters = text.chars();
    characters.next().map_or_else(String::new, |first| {
        first.to_uppercase().chain(characters).collect()
    })
}

fn kg(load: f64) -> String {
    let rounded = (load * 100.0).round() / 100.0;
    format!("{rounded}")
}

#[cfg(test)]
mod tests;
