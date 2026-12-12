use uuid::Uuid;

use crate::persistence::{
    PersistenceError, StravaExerciseMappingRecord, StravaExerciseMappingRepository,
    StravaVariantMappingRecord,
};
use crate::strava::{
    ResolvedType, StravaRuntime, TypeSource, exercise_type_keys, exercise_type_label,
    is_catalog_key, resolve_exercise, resolve_variant,
};

#[derive(Debug)]
pub enum StravaMappingError {
    Disabled,
    UnknownType,
    NotFound,
    Persistence(PersistenceError),
}

impl From<PersistenceError> for StravaMappingError {
    fn from(error: PersistenceError) -> Self {
        Self::Persistence(error)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExerciseTypeView {
    pub key: &'static str,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MappingTypeView {
    pub manual_type: Option<String>,
    pub automatic_type: Option<String>,
    pub effective_type: Option<String>,
    pub source: TypeSource,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VariantMappingView {
    pub id: String,
    pub name: String,
    pub status: String,
    pub mapping: MappingTypeView,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExerciseMappingView {
    pub id: String,
    pub name: String,
    pub status: String,
    pub mapping: MappingTypeView,
    pub variants: Vec<VariantMappingView>,
}

fn require_enabled(strava: &StravaRuntime) -> Result<(), StravaMappingError> {
    strava
        .cipher()
        .map(|_| ())
        .ok_or(StravaMappingError::Disabled)
}

fn parsed_id(id: &str) -> Result<String, StravaMappingError> {
    Uuid::parse_str(id)
        .map(|parsed| parsed.to_string())
        .map_err(|_| StravaMappingError::NotFound)
}

fn valid_type(exercise_type: &str) -> Result<(), StravaMappingError> {
    is_catalog_key(exercise_type)
        .then_some(())
        .ok_or(StravaMappingError::UnknownType)
}

fn mapping_of(manual_type: Option<String>, resolved: ResolvedType) -> MappingTypeView {
    MappingTypeView {
        manual_type,
        automatic_type: resolved.automatic_type.map(str::to_owned),
        effective_type: resolved.effective_type,
        source: resolved.source,
    }
}

fn variant_view(
    record: StravaVariantMappingRecord,
    exercise_effective_type: Option<&str>,
) -> VariantMappingView {
    let resolved = resolve_variant(
        &record.name,
        record.manual_type.as_deref(),
        exercise_effective_type,
    );
    VariantMappingView {
        mapping: mapping_of(record.manual_type, resolved),
        id: record.id,
        name: record.name,
        status: record.status,
    }
}

fn exercise_view(record: StravaExerciseMappingRecord) -> ExerciseMappingView {
    let resolved = resolve_exercise(&record.name, record.manual_type.as_deref());
    let effective_type = resolved.effective_type.clone();
    ExerciseMappingView {
        variants: record
            .variants
            .into_iter()
            .map(|variant| variant_view(variant, effective_type.as_deref()))
            .collect(),
        mapping: mapping_of(record.manual_type, resolved),
        id: record.id,
        name: record.name,
        status: record.status,
    }
}

pub fn list_exercise_types(
    strava: &StravaRuntime,
) -> Result<Vec<ExerciseTypeView>, StravaMappingError> {
    require_enabled(strava)?;
    Ok(exercise_type_keys()
        .map(|key| ExerciseTypeView {
            key,
            label: exercise_type_label(key),
        })
        .collect())
}

pub async fn list_mappings(
    repository: &(impl StravaExerciseMappingRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
) -> Result<Vec<ExerciseMappingView>, StravaMappingError> {
    require_enabled(strava)?;
    Ok(repository
        .list_strava_exercise_mappings(user_id)
        .await?
        .into_iter()
        .map(exercise_view)
        .collect())
}

async fn exercise_entry(
    repository: &(impl StravaExerciseMappingRepository + ?Sized),
    user_id: &str,
    exercise_id: &str,
) -> Result<ExerciseMappingView, StravaMappingError> {
    repository
        .list_strava_exercise_mappings(user_id)
        .await?
        .into_iter()
        .find(|record| record.id == exercise_id)
        .map(exercise_view)
        .ok_or(StravaMappingError::NotFound)
}

async fn variant_entry(
    repository: &(impl StravaExerciseMappingRepository + ?Sized),
    user_id: &str,
    variant_id: &str,
) -> Result<VariantMappingView, StravaMappingError> {
    repository
        .list_strava_exercise_mappings(user_id)
        .await?
        .into_iter()
        .map(exercise_view)
        .flat_map(|exercise| exercise.variants)
        .find(|variant| variant.id == variant_id)
        .ok_or(StravaMappingError::NotFound)
}

pub async fn set_exercise_mapping(
    repository: &(impl StravaExerciseMappingRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    exercise_id: &str,
    exercise_type: &str,
) -> Result<ExerciseMappingView, StravaMappingError> {
    require_enabled(strava)?;
    valid_type(exercise_type)?;
    let exercise_id = parsed_id(exercise_id)?;
    if !repository
        .set_strava_exercise_mapping(user_id, &exercise_id, exercise_type)
        .await?
    {
        return Err(StravaMappingError::NotFound);
    }
    exercise_entry(repository, user_id, &exercise_id).await
}

pub async fn delete_exercise_mapping(
    repository: &(impl StravaExerciseMappingRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    exercise_id: &str,
) -> Result<ExerciseMappingView, StravaMappingError> {
    require_enabled(strava)?;
    let exercise_id = parsed_id(exercise_id)?;
    repository
        .delete_strava_exercise_mapping(user_id, &exercise_id)
        .await?;
    exercise_entry(repository, user_id, &exercise_id).await
}

pub async fn set_variant_mapping(
    repository: &(impl StravaExerciseMappingRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    variant_id: &str,
    exercise_type: &str,
) -> Result<VariantMappingView, StravaMappingError> {
    require_enabled(strava)?;
    valid_type(exercise_type)?;
    let variant_id = parsed_id(variant_id)?;
    if !repository
        .set_strava_variant_mapping(user_id, &variant_id, exercise_type)
        .await?
    {
        return Err(StravaMappingError::NotFound);
    }
    variant_entry(repository, user_id, &variant_id).await
}

pub async fn delete_variant_mapping(
    repository: &(impl StravaExerciseMappingRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    variant_id: &str,
) -> Result<VariantMappingView, StravaMappingError> {
    require_enabled(strava)?;
    let variant_id = parsed_id(variant_id)?;
    repository
        .delete_strava_variant_mapping(user_id, &variant_id)
        .await?;
    variant_entry(repository, user_id, &variant_id).await
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UnmappedKind {
    Exercise,
    Variant,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnmappedEntry {
    pub kind: UnmappedKind,
    pub id: String,
    pub name: String,
    pub exercise_name: String,
}

/// The entries of a plan that have no effective Strava exercise type: its exercises in free
/// mode, the variants that can be selected in the gym in gym mode. An inherited type counts.
pub async fn unmapped_entries(
    repository: &(impl StravaExerciseMappingRepository + ?Sized),
    strava: &StravaRuntime,
    user_id: &str,
    training_plan_id: &str,
    gym_id: Option<&str>,
) -> Result<Vec<UnmappedEntry>, StravaMappingError> {
    require_enabled(strava)?;
    let training_plan_id = parsed_id(training_plan_id)?;
    let gym_id = gym_id.map(parsed_id).transpose()?;
    let candidates = repository
        .list_strava_plan_mapping_candidates(user_id, &training_plan_id, gym_id.as_deref())
        .await?
        .ok_or(StravaMappingError::NotFound)?;

    let mut entries = Vec::new();
    for exercise in candidates.into_iter().map(exercise_view) {
        if gym_id.is_none() {
            if exercise.mapping.effective_type.is_none() {
                entries.push(UnmappedEntry {
                    kind: UnmappedKind::Exercise,
                    id: exercise.id,
                    exercise_name: exercise.name.clone(),
                    name: exercise.name,
                });
            }
            continue;
        }
        entries.extend(
            exercise
                .variants
                .into_iter()
                .filter(|variant| variant.mapping.effective_type.is_none())
                .map(|variant| UnmappedEntry {
                    kind: UnmappedKind::Variant,
                    id: variant.id,
                    name: variant.name,
                    exercise_name: exercise.name.clone(),
                }),
        );
    }
    Ok(entries)
}
