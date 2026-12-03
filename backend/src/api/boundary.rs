#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct EnumTranslationError {
    pub(crate) field: &'static str,
    pub(crate) value: String,
}

impl std::fmt::Display for EnumTranslationError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "Invalid persisted enum value '{}' for {}",
            self.value, self.field
        )
    }
}

impl std::error::Error for EnumTranslationError {}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum RepetitionKind {
    Reps,
    Secs,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum LoadInputMode {
    Total,
    PerSide,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum SetTrackingMode {
    Bilateral,
    Unilateral,
}

pub(crate) fn repetition_kind(value: &str) -> Result<RepetitionKind, EnumTranslationError> {
    match value {
        "REPS" => Ok(RepetitionKind::Reps),
        "SECS" => Ok(RepetitionKind::Secs),
        invalid => Err(invalid_enum("repetition_kind", invalid)),
    }
}

pub(crate) fn repetition_kind_optional(
    value: Option<&str>,
) -> Result<Option<RepetitionKind>, EnumTranslationError> {
    value.map(repetition_kind).transpose()
}

pub(crate) fn load_input_mode(value: &str) -> Result<LoadInputMode, EnumTranslationError> {
    match value {
        "TOTAL" => Ok(LoadInputMode::Total),
        "PER_SIDE" => Ok(LoadInputMode::PerSide),
        invalid => Err(invalid_enum("load_input_mode", invalid)),
    }
}

pub(crate) fn load_input_mode_optional(
    value: Option<&str>,
) -> Result<Option<LoadInputMode>, EnumTranslationError> {
    value.map(load_input_mode).transpose()
}

pub(crate) fn set_tracking_mode(value: &str) -> Result<SetTrackingMode, EnumTranslationError> {
    match value {
        "BILATERAL" => Ok(SetTrackingMode::Bilateral),
        "UNILATERAL" => Ok(SetTrackingMode::Unilateral),
        invalid => Err(invalid_enum("set_tracking_mode", invalid)),
    }
}

pub(crate) fn set_tracking_mode_optional(
    value: Option<&str>,
) -> Result<Option<SetTrackingMode>, EnumTranslationError> {
    value.map(set_tracking_mode).transpose()
}

fn invalid_enum(field: &'static str, value: &str) -> EnumTranslationError {
    EnumTranslationError {
        field,
        value: value.to_owned(),
    }
}

#[cfg(test)]
mod tests;
