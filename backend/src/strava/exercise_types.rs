use std::{collections::HashSet, sync::LazyLock};

const CATALOG: &str = include_str!("exercise_types.txt");

static KEYS: LazyLock<HashSet<&'static str>> = LazyLock::new(|| keys().collect());

/// Where the effective Strava exercise type of an exercise or variant comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TypeSource {
    Manual,
    Automatic,
    Inherited,
    None,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedType {
    pub automatic_type: Option<&'static str>,
    pub effective_type: Option<String>,
    pub source: TypeSource,
}

/// The catalog keys in page order.
pub fn keys() -> impl Iterator<Item = &'static str> {
    CATALOG.lines().filter(|line| !line.is_empty())
}

#[must_use]
pub fn is_catalog_key(key: &str) -> bool {
    KEYS.contains(key)
}

/// The words of a key in title case: `EZ_BAR_PREACHER_CURL` becomes `Ez Bar Preacher Curl`.
#[must_use]
pub fn label(key: &str) -> String {
    key.split('_')
        .filter(|word| !word.is_empty())
        .map(|word| {
            let (first, rest) = word.split_at(1);
            format!("{first}{}", rest.to_lowercase())
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// Uppercases the name and turns every run of characters other than `A-Z` and `0-9` into `_`.
#[must_use]
pub fn normalize(name: &str) -> String {
    name.to_uppercase()
        .split(|c: char| !c.is_ascii_uppercase() && !c.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("_")
}

fn catalog_key(candidate: &str) -> Option<&'static str> {
    KEYS.get(candidate).copied()
}

fn automatic_type(name: &str, with_generic: bool) -> Option<&'static str> {
    let normalized = normalize(name);
    if normalized.is_empty() {
        return None;
    }
    let plural_variant = normalized
        .strip_suffix('S')
        .map_or_else(|| format!("{normalized}S"), str::to_owned);
    catalog_key(&normalized)
        .or_else(|| catalog_key(&plural_variant))
        .or_else(|| {
            with_generic
                .then(|| catalog_key(&format!("{normalized}_GENERIC")))
                .flatten()
        })
}

/// The type an exercise name maps to without a stored mapping.
#[must_use]
pub fn automatic_exercise_type(name: &str) -> Option<&'static str> {
    automatic_type(name, true)
}

#[must_use]
pub fn resolve_exercise(name: &str, manual: Option<&str>) -> ResolvedType {
    let automatic_type = automatic_exercise_type(name);
    let (effective_type, source) = match (manual, automatic_type) {
        (Some(manual), _) => (Some(manual.to_owned()), TypeSource::Manual),
        (None, Some(automatic)) => (Some(automatic.to_owned()), TypeSource::Automatic),
        (None, None) => (None, TypeSource::None),
    };
    ResolvedType {
        automatic_type,
        effective_type,
        source,
    }
}

/// A variant falls back to the effective type of its exercise because a workout without
/// variants only knows the exercise.
#[must_use]
pub fn resolve_variant(
    name: &str,
    manual: Option<&str>,
    exercise_effective_type: Option<&str>,
) -> ResolvedType {
    let automatic_type = automatic_type(name, false);
    let (effective_type, source) = match (manual, automatic_type, exercise_effective_type) {
        (Some(manual), _, _) => (Some(manual.to_owned()), TypeSource::Manual),
        (None, Some(automatic), _) => (Some(automatic.to_owned()), TypeSource::Automatic),
        (None, None, Some(inherited)) => (Some(inherited.to_owned()), TypeSource::Inherited),
        (None, None, None) => (None, TypeSource::None),
    };
    ResolvedType {
        automatic_type,
        effective_type,
        source,
    }
}

#[cfg(test)]
mod tests;
