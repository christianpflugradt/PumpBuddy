use super::{FLOAT_TOLERANCE, LoadStepDirection, approx_eq, step_profile_load};
use crate::domain::ProgressionOutcome;
use num_traits::AsPrimitive;
use std::cmp::Ordering;

const ESTIMATE_REPETITION_OFFSET: f64 = 30.0;
const TIMED_TARGET_STEP_SECONDS: i32 = 5;
const MIN_REQUIRED_SETS: i32 = 2;
const MAX_SESSIONS_BEFORE_RAISE: usize = 4;
const SIDE_LEFT: &str = "LEFT";
const SIDE_RIGHT: &str = "RIGHT";

#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct RecordedSet<'a> {
    pub(crate) set_index: i32,
    pub(crate) set_side: &'a str,
    pub(crate) load_value: Option<f64>,
    pub(crate) reps: i32,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct PastSession<'a> {
    pub(crate) sets: Vec<RecordedSet<'a>>,
    pub(crate) declined_raise: bool,
}

pub(crate) struct ProgressionInput<'a> {
    pub(crate) rep_min: i32,
    pub(crate) rep_max: i32,
    pub(crate) target_sets: Option<i32>,
    pub(crate) set_drop: f64,
    pub(crate) timed: bool,
    pub(crate) profile_loads: &'a [f64],
    /// Latest first.
    pub(crate) sessions: Vec<PastSession<'a>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct SetTarget {
    pub(crate) set_index: i32,
    pub(crate) set_side: String,
    pub(crate) reps: i32,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ProgressionPlan {
    pub(crate) load_value: Option<f64>,
    pub(crate) targets: Vec<SetTarget>,
    pub(crate) outcome: ProgressionOutcome,
}

struct SideSeries<'a> {
    side: &'a str,
    reps: Vec<i32>,
}

struct CountedSeries<'a> {
    load_value: Option<f64>,
    sides: Vec<SideSeries<'a>>,
}

impl CountedSeries<'_> {
    fn weakest_reps(&self) -> Option<i32> {
        self.sides
            .iter()
            .flat_map(|side| side.reps.iter().copied())
            .min()
    }

    fn is_unilateral(&self) -> bool {
        self.sides
            .iter()
            .any(|side| side.side == SIDE_LEFT || side.side == SIDE_RIGHT)
    }
}

pub(crate) fn plan_double_progression(input: &ProgressionInput<'_>) -> Option<ProgressionPlan> {
    let last = counted_series(&input.sessions.first()?.sets)?;
    let planner = Planner { input };

    let outcome = planner.outcome(&last);
    if outcome == ProgressionOutcome::RaiseLoad && planner.waits_after_decline(&last) {
        return Some(ProgressionPlan {
            load_value: last.load_value,
            targets: planner.reserve_targets(&last),
            outcome: ProgressionOutcome::RaiseRepetitions,
        });
    }
    let (load_value, targets) = match outcome {
        ProgressionOutcome::RaiseRepetitions => (
            last.load_value,
            planner.targets(&last, |k, reps| {
                reps.map(|reps| (reps + planner.target_step()).min(planner.threshold(k)))
            }),
        ),
        ProgressionOutcome::RaiseLoad => {
            let next = planner.next_load(last.load_value)?;
            let current = last.load_value?;
            (
                Some(next),
                planner.targets(&last, |k, reps| {
                    reps.map(|reps| planner.estimated_target(k, reps, current, next))
                }),
            )
        }
        ProgressionOutcome::HoldOnCoarseProfile => {
            (last.load_value, planner.reserve_targets(&last))
        }
        ProgressionOutcome::TopOfProfile => (
            last.load_value,
            planner.targets(&last, |k, _| Some(planner.threshold(k))),
        ),
        ProgressionOutcome::LowerLoad => {
            let lower = planner.lower_load(last.load_value)?;
            let current = last.load_value?;
            (
                Some(lower),
                planner.targets(&last, |k, reps| {
                    reps.map(|reps| planner.estimated_target(k, reps, current, lower))
                }),
            )
        }
    };

    Some(ProgressionPlan {
        load_value,
        targets,
        outcome,
    })
}

struct Planner<'i, 'a> {
    input: &'i ProgressionInput<'a>,
}

impl Planner<'_, '_> {
    fn threshold(&self, set_number: i32) -> i32 {
        repetition_threshold(
            self.input.rep_min,
            self.input.rep_max,
            self.input.set_drop,
            set_number,
        )
    }

    fn required_sets(&self, side: &SideSeries<'_>) -> i32 {
        self.input
            .target_sets
            .unwrap_or_else(|| whole_count(side.reps.len()).max(MIN_REQUIRED_SETS))
    }

    fn side_meets_criterion(&self, side: &SideSeries<'_>) -> bool {
        let required = self.required_sets(side);
        whole_count(side.reps.len()) >= required
            && (1..=required)
                .zip(&side.reps)
                .all(|(k, reps)| *reps >= self.threshold(k))
    }

    fn criterion_met(&self, series: &CountedSeries<'_>) -> bool {
        let has_both_sides = !series.is_unilateral()
            || [SIDE_LEFT, SIDE_RIGHT]
                .iter()
                .all(|side| series.sides.iter().any(|series| series.side == *side));
        has_both_sides
            && series
                .sides
                .iter()
                .all(|side| self.side_meets_criterion(side))
    }

    fn next_load(&self, load_value: Option<f64>) -> Option<f64> {
        let load = load_value?;
        step_profile_load(self.input.profile_loads, load, LoadStepDirection::Increase)
            .filter(|next| *next > load + FLOAT_TOLERANCE)
    }

    fn lower_load(&self, load_value: Option<f64>) -> Option<f64> {
        let load = load_value?;
        step_profile_load(self.input.profile_loads, load, LoadStepDirection::Decrease)
            .filter(|lower| *lower + FLOAT_TOLERANCE < load)
    }

    fn outcome(&self, last: &CountedSeries<'_>) -> ProgressionOutcome {
        if self.missed_minimum_twice(last) && self.lower_load(last.load_value).is_some() {
            return ProgressionOutcome::LowerLoad;
        }
        self.step_outcome(last)
    }

    fn step_outcome(&self, series: &CountedSeries<'_>) -> ProgressionOutcome {
        if !self.criterion_met(series) {
            return ProgressionOutcome::RaiseRepetitions;
        }
        let (Some(current), Some(next)) = (series.load_value, self.next_load(series.load_value))
        else {
            return ProgressionOutcome::TopOfProfile;
        };
        let weakest_required = series
            .sides
            .iter()
            .flat_map(|side| {
                side.reps
                    .iter()
                    .take(usize::try_from(self.required_sets(side)).unwrap_or(0))
                    .copied()
            })
            .min();
        match weakest_required {
            Some(reps)
                if reps >= self.input.rep_max
                    || self.estimate(current, reps, next) > self.input.rep_min =>
            {
                ProgressionOutcome::RaiseLoad
            }
            _ => ProgressionOutcome::HoldOnCoarseProfile,
        }
    }

    fn waits_after_decline(&self, last: &CountedSeries<'_>) -> bool {
        let series: Vec<Option<CountedSeries<'_>>> = self
            .input
            .sessions
            .iter()
            .map(|session| counted_series(&session.sets))
            .collect();
        let declines: Vec<usize> = (0..sessions_since_load_increase(&series))
            .filter(|position| self.input.sessions[*position].declined_raise)
            .collect();
        let Some(latest_decline) = declines.first() else {
            return false;
        };
        let required = (declines.len() + 1).min(MAX_SESSIONS_BEFORE_RAISE);
        let earns_raise = |series: &CountedSeries<'_>| {
            same_load(series.load_value, last.load_value)
                && self.step_outcome(series) == ProgressionOutcome::RaiseLoad
        };
        latest_decline + 1 < required
            || !series
                .iter()
                .take(required)
                .all(|series| series.as_ref().is_some_and(earns_raise))
    }

    fn reserve_targets(&self, series: &CountedSeries<'_>) -> Vec<SetTarget> {
        self.targets(series, |_, reps| {
            reps.map(|reps| (reps + self.target_step()).min(self.input.rep_max))
        })
    }

    fn target_step(&self) -> i32 {
        if self.input.timed {
            TIMED_TARGET_STEP_SECONDS
        } else {
            1
        }
    }

    fn estimate(&self, load: f64, reps: i32, target_load: f64) -> i32 {
        if self.input.timed {
            whole_number((f64::from(reps) * load / target_load + FLOAT_TOLERANCE).floor())
        } else {
            estimate_repetitions(load, reps, target_load)
        }
    }

    fn estimated_target(&self, set_number: i32, reps: i32, load: f64, target_load: f64) -> i32 {
        self.estimate(load, reps, target_load)
            .max(self.input.rep_min)
            .min(self.threshold(set_number))
    }

    fn targets(
        &self,
        series: &CountedSeries<'_>,
        recorded_target: impl Fn(i32, Option<i32>) -> Option<i32>,
    ) -> Vec<SetTarget> {
        let mut targets = Vec::new();
        for side in &series.sides {
            let mut previous_target = None;
            for k in 1..=self.required_sets(side) {
                let recorded = usize::try_from(k - 1)
                    .ok()
                    .and_then(|position| side.reps.get(position).copied());
                let reps = recorded_target(k, recorded).unwrap_or_else(|| {
                    extrapolate_target(previous_target.unwrap_or(1), k, self.input.set_drop)
                });
                previous_target = Some(reps);
                targets.push(SetTarget {
                    set_index: k,
                    set_side: side.side.to_owned(),
                    reps,
                });
            }
        }
        targets
    }

    fn missed_minimum_twice(&self, last: &CountedSeries<'_>) -> bool {
        let Some(previous) = self
            .input
            .sessions
            .get(1)
            .and_then(|session| counted_series(&session.sets))
        else {
            return false;
        };
        let below_minimum = |series: &CountedSeries<'_>| {
            series
                .weakest_reps()
                .is_some_and(|reps| reps < self.input.rep_min)
        };
        below_minimum(last)
            && below_minimum(&previous)
            && same_load(last.load_value, previous.load_value)
    }
}

fn sessions_since_load_increase(series: &[Option<CountedSeries<'_>>]) -> usize {
    let loads: Vec<(usize, f64)> = series
        .iter()
        .enumerate()
        .filter_map(|(position, series)| Some((position, series.as_ref()?.load_value?)))
        .collect();
    loads
        .windows(2)
        .find(|pair| pair[0].1 > pair[1].1 + FLOAT_TOLERANCE)
        .map_or(series.len(), |pair| pair[0].0)
}

fn same_load(left: Option<f64>, right: Option<f64>) -> bool {
    match (left, right) {
        (Some(left), Some(right)) => approx_eq(left, right),
        (None, None) => true,
        _ => false,
    }
}

fn working_load(sets: &[RecordedSet<'_>]) -> Option<f64> {
    let mut tallies: Vec<(Option<f64>, usize)> = Vec::new();
    for set in sets {
        match tallies
            .iter_mut()
            .find(|(load, _)| same_load(*load, set.load_value))
        {
            Some((_, count)) => *count += 1,
            None => tallies.push((set.load_value, 1)),
        }
    }
    tallies
        .into_iter()
        .max_by(|(left_load, left_count), (right_load, right_count)| {
            left_count
                .cmp(right_count)
                .then_with(|| left_load.partial_cmp(right_load).unwrap_or(Ordering::Equal))
        })
        .and_then(|(load, _)| load)
}

fn counted_series<'a>(sets: &[RecordedSet<'a>]) -> Option<CountedSeries<'a>> {
    if sets.is_empty() {
        return None;
    }
    let load_value = working_load(sets);
    let mut counted: Vec<&RecordedSet<'a>> = sets
        .iter()
        .filter(|set| same_load(set.load_value, load_value))
        .collect();
    counted.sort_by_key(|set| set.set_index);

    let mut sides: Vec<SideSeries<'a>> = Vec::new();
    for set in counted {
        match sides.iter_mut().find(|side| side.side == set.set_side) {
            Some(side) => side.reps.push(set.reps),
            None => sides.push(SideSeries {
                side: set.set_side,
                reps: vec![set.reps],
            }),
        }
    }
    Some(CountedSeries { load_value, sides })
}

fn repetition_threshold(rep_min: i32, rep_max: i32, set_drop: f64, set_number: i32) -> i32 {
    let raw = f64::from(rep_max) * (1.0 - set_drop * f64::from(set_number - 1));
    whole_number((raw - FLOAT_TOLERANCE).ceil()).max(rep_min)
}

fn estimate_repetitions(load: f64, reps: i32, target_load: f64) -> i32 {
    let estimate = load * (ESTIMATE_REPETITION_OFFSET + f64::from(reps)) / target_load
        - ESTIMATE_REPETITION_OFFSET;
    whole_number((estimate + FLOAT_TOLERANCE).floor())
}

pub(crate) fn extrapolate_target(previous_target: i32, set_number: i32, set_drop: f64) -> i32 {
    let current_factor = 1.0 - set_drop * f64::from(set_number - 1);
    let previous_factor = 1.0 - set_drop * f64::from(set_number - 2);
    if previous_factor <= FLOAT_TOLERANCE {
        return 1;
    }
    whole_number((f64::from(previous_target) * current_factor / previous_factor).round()).max(1)
}

fn whole_count(count: usize) -> i32 {
    i32::try_from(count).unwrap_or(i32::MAX)
}

fn whole_number(value: f64) -> i32 {
    value.as_()
}

#[cfg(test)]
mod tests;
