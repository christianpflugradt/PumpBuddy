use super::*;

// @verifies REQ-1145
#[test]
fn catalog_holds_every_strava_key_once_in_page_order() {
    let all: Vec<_> = keys().collect();

    assert_eq!(all.len(), 656);
    assert_eq!(all.iter().collect::<HashSet<_>>().len(), 656);
    assert_eq!(all[0], "BENCH_PRESS_GENERIC");
    assert_eq!(all[655], "BANDED_QUAD_EXTENSION");
    assert!(all.iter().all(|key| {
        key.chars()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
    }));
    assert!(is_catalog_key("ROW_GENERIC"));
    assert!(!is_catalog_key("row_generic"));
    assert!(!is_catalog_key("NOT_AN_EXERCISE"));
}

// @verifies REQ-1145
#[test]
fn label_is_the_key_in_title_case() {
    assert_eq!(label("TRICEPS_PRESSDOWN"), "Triceps Pressdown");
    assert_eq!(label("EZ_BAR_PREACHER_CURL"), "Ez Bar Preacher Curl");
    assert_eq!(label("T_BAR_ROW"), "T Bar Row");
}

// @verifies REQ-1146
#[test]
fn normalize_collapses_every_run_of_other_characters_to_one_underscore() {
    assert_eq!(normalize("Pull-Up"), "PULL_UP");
    assert_eq!(normalize("Neutral-Grip Pull-Up"), "NEUTRAL_GRIP_PULL_UP");
    assert_eq!(normalize("  --Bench  Press (EZ)! "), "BENCH_PRESS_EZ");
    assert_eq!(normalize("Kniebeuge Übung 2"), "KNIEBEUGE_BUNG_2");
    assert_eq!(normalize("--"), "");
}

// @verifies REQ-1146
#[test]
fn exercise_candidates_are_the_name_its_plural_flip_and_the_generic_key() {
    let cases = [
        ("Triceps Pressdown", Some("TRICEPS_PRESSDOWN")),
        ("Bench Press", Some("BENCH_PRESS_GENERIC")),
        ("Row", Some("ROW_GENERIC")),
        (
            "Dumbbell Bulgarian Split Squat",
            Some("DUMBBELL_BULGARIAN_SPLIT_SQUATS"),
        ),
        ("Neutral-Grip Pull-Up", Some("NEUTRAL_GRIP_PULL_UP")),
        ("Pull-Up", Some("PULL_UP_GENERIC")),
        ("Plank", Some("PLANK_GENERIC")),
        ("Chest Fly", None),
        ("Bulgarian Split Squat", None),
        ("Hammer Curl", None),
        ("Biceps Curl", None),
        ("", None),
    ];
    for (name, expected) in cases {
        assert_eq!(automatic_exercise_type(name), expected, "{name}");
    }
}

// @verifies REQ-1147
#[test]
fn exercise_prefers_manual_over_automatic_over_none() {
    let manual = resolve_exercise("Row", Some("SEATED_CABLE_ROW"));
    assert_eq!(manual.effective_type.as_deref(), Some("SEATED_CABLE_ROW"));
    assert_eq!(manual.automatic_type, Some("ROW_GENERIC"));
    assert_eq!(manual.source, TypeSource::Manual);

    let automatic = resolve_exercise("Row", None);
    assert_eq!(automatic.effective_type.as_deref(), Some("ROW_GENERIC"));
    assert_eq!(automatic.source, TypeSource::Automatic);

    let none = resolve_exercise("Chest Fly", None);
    assert_eq!(none.effective_type, None);
    assert_eq!(none.source, TypeSource::None);
}

// @verifies REQ-1147
#[test]
fn variant_prefers_manual_over_automatic_over_inherited_over_none() {
    let manual = resolve_variant(
        "Wide-Grip Pull-Up",
        Some("WIDE_PULL_UP"),
        Some("LAT_PULLDOWN"),
    );
    assert_eq!(manual.source, TypeSource::Manual);
    assert_eq!(manual.effective_type.as_deref(), Some("WIDE_PULL_UP"));

    let automatic = resolve_variant("Neutral-Grip Pull-Up", None, Some("PULL_UP_GENERIC"));
    assert_eq!(automatic.source, TypeSource::Automatic);
    assert_eq!(
        automatic.effective_type.as_deref(),
        Some("NEUTRAL_GRIP_PULL_UP")
    );

    let inherited = resolve_variant("Wide-Grip Lat Pulldown", None, Some("LAT_PULLDOWN"));
    assert_eq!(inherited.source, TypeSource::Inherited);
    assert_eq!(inherited.automatic_type, None);
    assert_eq!(inherited.effective_type.as_deref(), Some("LAT_PULLDOWN"));

    let none = resolve_variant("Wide-Grip Chest Fly", None, None);
    assert_eq!(none.source, TypeSource::None);
    assert_eq!(none.effective_type, None);
}

// @verifies REQ-1147
#[test]
fn variant_does_not_use_the_generic_candidate() {
    let variant = resolve_variant("Plank", None, None);

    assert_eq!(variant.automatic_type, None);
    assert_eq!(variant.source, TypeSource::None);
}
