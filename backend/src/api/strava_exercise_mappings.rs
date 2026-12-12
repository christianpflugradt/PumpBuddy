use axum::{
    Extension, Json,
    extract::{Path, State},
};

use crate::{
    application::strava_exercise_mappings::{
        ExerciseMappingView, MappingTypeView, StravaMappingError, VariantMappingView,
        delete_exercise_mapping, delete_variant_mapping, list_exercise_types, list_mappings,
        set_exercise_mapping, set_variant_mapping,
    },
    models::{
        StravaExerciseMapping, StravaExerciseMappingRequest, StravaExerciseMappingVariant,
        StravaExerciseType, strava_exercise_mapping, strava_exercise_mapping_variant,
    },
    strava::{StravaRuntime, TypeSource},
};

use super::{ApiError, AppState, error::map_persistence_error, session::AuthenticatedSession};

const NOT_ENABLED_MESSAGE: &str = "The Strava integration is not enabled";

pub(crate) async fn get_strava_exercise_types(
    Extension(strava): Extension<StravaRuntime>,
) -> Result<Json<Vec<StravaExerciseType>>, ApiError> {
    let types = list_exercise_types(&strava).map_err(map_mapping_error)?;
    Ok(Json(
        types
            .into_iter()
            .map(|view| StravaExerciseType {
                key: view.key.to_owned(),
                label: view.label,
            })
            .collect(),
    ))
}

pub(crate) async fn get_strava_exercise_mappings(
    State(state): State<AppState>,
    Extension(strava): Extension<StravaRuntime>,
    Extension(session): Extension<AuthenticatedSession>,
) -> Result<Json<Vec<StravaExerciseMapping>>, ApiError> {
    let views = list_mappings(&state.repository, &strava, &session.user_id)
        .await
        .map_err(map_mapping_error)?;
    Ok(Json(views.into_iter().map(exercise_response).collect()))
}

pub(crate) async fn put_strava_exercise_mapping(
    State(state): State<AppState>,
    Extension(strava): Extension<StravaRuntime>,
    Extension(session): Extension<AuthenticatedSession>,
    Path(exercise_id): Path<String>,
    Json(payload): Json<StravaExerciseMappingRequest>,
) -> Result<Json<StravaExerciseMapping>, ApiError> {
    let view = set_exercise_mapping(
        &state.repository,
        &strava,
        &session.user_id,
        &exercise_id,
        &payload.exercise_type,
    )
    .await
    .map_err(map_mapping_error)?;
    Ok(Json(exercise_response(view)))
}

pub(crate) async fn delete_strava_exercise_mapping(
    State(state): State<AppState>,
    Extension(strava): Extension<StravaRuntime>,
    Extension(session): Extension<AuthenticatedSession>,
    Path(exercise_id): Path<String>,
) -> Result<Json<StravaExerciseMapping>, ApiError> {
    let view = delete_exercise_mapping(&state.repository, &strava, &session.user_id, &exercise_id)
        .await
        .map_err(map_mapping_error)?;
    Ok(Json(exercise_response(view)))
}

pub(crate) async fn put_strava_variant_mapping(
    State(state): State<AppState>,
    Extension(strava): Extension<StravaRuntime>,
    Extension(session): Extension<AuthenticatedSession>,
    Path(variant_id): Path<String>,
    Json(payload): Json<StravaExerciseMappingRequest>,
) -> Result<Json<StravaExerciseMappingVariant>, ApiError> {
    let view = set_variant_mapping(
        &state.repository,
        &strava,
        &session.user_id,
        &variant_id,
        &payload.exercise_type,
    )
    .await
    .map_err(map_mapping_error)?;
    Ok(Json(variant_response(view)))
}

pub(crate) async fn delete_strava_variant_mapping(
    State(state): State<AppState>,
    Extension(strava): Extension<StravaRuntime>,
    Extension(session): Extension<AuthenticatedSession>,
    Path(variant_id): Path<String>,
) -> Result<Json<StravaExerciseMappingVariant>, ApiError> {
    let view = delete_variant_mapping(&state.repository, &strava, &session.user_id, &variant_id)
        .await
        .map_err(map_mapping_error)?;
    Ok(Json(variant_response(view)))
}

fn exercise_status(status: &str) -> strava_exercise_mapping::Status {
    match status {
        "active" => strava_exercise_mapping::Status::Active,
        "inactive" => strava_exercise_mapping::Status::Inactive,
        _ => strava_exercise_mapping::Status::New,
    }
}

fn variant_status(status: &str) -> strava_exercise_mapping_variant::Status {
    match status {
        "active" => strava_exercise_mapping_variant::Status::Active,
        "inactive" => strava_exercise_mapping_variant::Status::Inactive,
        _ => strava_exercise_mapping_variant::Status::New,
    }
}

fn exercise_response(view: ExerciseMappingView) -> StravaExerciseMapping {
    let MappingTypeView {
        manual_type,
        automatic_type,
        effective_type,
        source,
    } = view.mapping;
    StravaExerciseMapping {
        id: view.id,
        status: exercise_status(&view.status),
        name: view.name,
        manual_type,
        automatic_type,
        effective_type,
        source: match source {
            TypeSource::Manual => strava_exercise_mapping::Source::Manual,
            TypeSource::Automatic => strava_exercise_mapping::Source::Automatic,
            TypeSource::Inherited => strava_exercise_mapping::Source::Inherited,
            TypeSource::None => strava_exercise_mapping::Source::None,
        },
        variants: view.variants.into_iter().map(variant_response).collect(),
    }
}

fn variant_response(view: VariantMappingView) -> StravaExerciseMappingVariant {
    let MappingTypeView {
        manual_type,
        automatic_type,
        effective_type,
        source,
    } = view.mapping;
    StravaExerciseMappingVariant {
        id: view.id,
        status: variant_status(&view.status),
        name: view.name,
        manual_type,
        automatic_type,
        effective_type,
        source: match source {
            TypeSource::Manual => strava_exercise_mapping_variant::Source::Manual,
            TypeSource::Automatic => strava_exercise_mapping_variant::Source::Automatic,
            TypeSource::Inherited => strava_exercise_mapping_variant::Source::Inherited,
            TypeSource::None => strava_exercise_mapping_variant::Source::None,
        },
    }
}

fn map_mapping_error(error: StravaMappingError) -> ApiError {
    match error {
        StravaMappingError::Disabled => ApiError::ServiceDisabled(NOT_ENABLED_MESSAGE.to_owned()),
        StravaMappingError::UnknownType => {
            ApiError::Validation("exercise_type is not a Strava exercise type".to_owned())
        }
        StravaMappingError::NotFound => ApiError::NotFound("Exercise not found".to_owned()),
        StravaMappingError::Persistence(error) => map_persistence_error(error),
    }
}
