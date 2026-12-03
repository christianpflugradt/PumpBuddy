pub const RED_TONE_MAX_EXCLUSIVE: f64 = 0.95;
pub const YELLOW_TONE_MAX_INCLUSIVE: f64 = 1.03;
pub const MIN_SCORED_ENTRIES_FOR_TONE_CLASSIFICATION: usize = 3;
pub const PERFORMANCE_TONE_ORDER: [&str; 4] = ["GREEN", "YELLOW", "RED", "GRAY"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PerformanceToneCategory {
    Green,
    Yellow,
    Red,
    Gray,
}

impl PerformanceToneCategory {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Green => "GREEN",
            Self::Yellow => "YELLOW",
            Self::Red => "RED",
            Self::Gray => "GRAY",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PerformanceAvailability {
    Available,
    NotEnoughData,
}

impl PerformanceAvailability {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Available => "AVAILABLE",
            Self::NotEnoughData => "NOT_ENOUGH_DATA",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PerformanceClassification {
    pub availability: PerformanceAvailability,
    pub tone: PerformanceToneCategory,
}

impl PerformanceClassification {
    #[must_use]
    pub fn is_available(self) -> bool {
        self.availability == PerformanceAvailability::Available
    }
}

#[must_use]
pub fn classify_average(average: Option<f64>) -> PerformanceClassification {
    match average {
        None => PerformanceClassification {
            availability: PerformanceAvailability::NotEnoughData,
            tone: PerformanceToneCategory::Gray,
        },
        Some(value) if value < RED_TONE_MAX_EXCLUSIVE => PerformanceClassification {
            availability: PerformanceAvailability::Available,
            tone: PerformanceToneCategory::Red,
        },
        Some(value) if value <= YELLOW_TONE_MAX_INCLUSIVE => PerformanceClassification {
            availability: PerformanceAvailability::Available,
            tone: PerformanceToneCategory::Yellow,
        },
        Some(_) => PerformanceClassification {
            availability: PerformanceAvailability::Available,
            tone: PerformanceToneCategory::Green,
        },
    }
}

#[must_use]
pub fn classify_average_with_scored_entry_gate(
    average: Option<f64>,
    scored_entry_count: usize,
    min_scored_entry_count: usize,
) -> PerformanceClassification {
    if scored_entry_count < min_scored_entry_count {
        return PerformanceClassification {
            availability: PerformanceAvailability::NotEnoughData,
            tone: PerformanceToneCategory::Gray,
        };
    }

    classify_average(average)
}

#[must_use]
pub fn tone_rank(tone: &str) -> i32 {
    match tone {
        "GREEN" => 0,
        "YELLOW" => 1,
        "RED" => 2,
        "GRAY" => 3,
        _ => 4,
    }
}

#[cfg(test)]
mod tests;
