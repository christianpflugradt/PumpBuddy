use super::{
    MIN_SCORED_ENTRIES_FOR_TONE_CLASSIFICATION, PERFORMANCE_TONE_ORDER, PerformanceAvailability,
    PerformanceToneCategory, classify_average, classify_average_with_scored_entry_gate, tone_rank,
};

// @verifies REQ-0504
#[test]
fn classify_average_marks_none_as_not_enough_data_gray() {
    let classification = classify_average(None);
    assert_eq!(
        classification.availability,
        PerformanceAvailability::NotEnoughData
    );
    assert_eq!(classification.tone, PerformanceToneCategory::Gray);
}

// @verifies REQ-0501, REQ-0502, REQ-0503
#[test]
fn classify_average_uses_expected_threshold_boundaries() {
    let red = classify_average(Some(0.949_999_99));
    let yellow_at_lower = classify_average(Some(0.95));
    let yellow_at_upper = classify_average(Some(1.03));
    let green = classify_average(Some(1.030_000_01));

    assert_eq!(red.tone, PerformanceToneCategory::Red);
    assert_eq!(yellow_at_lower.tone, PerformanceToneCategory::Yellow);
    assert_eq!(yellow_at_upper.tone, PerformanceToneCategory::Yellow);
    assert_eq!(green.tone, PerformanceToneCategory::Green);
}

// @verifies REQ-0047
#[test]
fn scored_entry_gate_overrides_average_when_under_minimum() {
    let classification = classify_average_with_scored_entry_gate(
        Some(1.2),
        MIN_SCORED_ENTRIES_FOR_TONE_CLASSIFICATION - 1,
        MIN_SCORED_ENTRIES_FOR_TONE_CLASSIFICATION,
    );

    assert_eq!(
        classification.availability,
        PerformanceAvailability::NotEnoughData
    );
    assert_eq!(classification.tone, PerformanceToneCategory::Gray);
}

// @verifies REQ-0046
#[test]
fn scored_entry_gate_passes_through_at_minimum() {
    let classification = classify_average_with_scored_entry_gate(
        Some(1.2),
        MIN_SCORED_ENTRIES_FOR_TONE_CLASSIFICATION,
        MIN_SCORED_ENTRIES_FOR_TONE_CLASSIFICATION,
    );

    assert!(classification.is_available());
    assert_eq!(classification.tone, PerformanceToneCategory::Green);
}

// @verifies REQ-0507
#[test]
fn tone_labels_are_stable_identifiers() {
    assert_eq!(PerformanceToneCategory::Green.as_str(), "GREEN");
    assert_eq!(PerformanceToneCategory::Yellow.as_str(), "YELLOW");
    assert_eq!(PerformanceToneCategory::Red.as_str(), "RED");
    assert_eq!(PerformanceToneCategory::Gray.as_str(), "GRAY");
}

// @verifies REQ-0508
#[test]
fn availability_labels_are_stable_identifiers() {
    assert_eq!(PerformanceAvailability::Available.as_str(), "AVAILABLE");
    assert_eq!(
        PerformanceAvailability::NotEnoughData.as_str(),
        "NOT_ENOUGH_DATA"
    );
}

// @verifies REQ-0509
#[test]
fn tone_rank_follows_tone_order_and_places_unknown_last() {
    assert_eq!(PERFORMANCE_TONE_ORDER, ["GREEN", "YELLOW", "RED", "GRAY"]);
    for (index, tone) in PERFORMANCE_TONE_ORDER.iter().enumerate() {
        assert_eq!(
            tone_rank(tone),
            i32::try_from(index).expect("tone index fits in i32")
        );
    }
    assert!(tone_rank("UNKNOWN") > tone_rank("GRAY"));
}
