use crate::{
    domain::{
        ConfiguratorExerciseVariantCompatibilitySelection, ConfiguratorStation,
        ConfiguratorStationCompatibilitySelection, ConfiguratorStationUpdate, GymDetail,
        GymStationDetail, GymSummary, GymUpdate, NewConfiguratorStation, NewGym,
    },
    persistence::{GymRepository, PersistenceError},
};
use std::collections::HashSet;
use uuid::Uuid;

#[derive(Debug)]
pub enum GymServiceError {
    Conflict(String),
    NotFound(String),
    Persistence(PersistenceError),
    Validation(String),
}

pub(crate) async fn list_gyms(
    repository: &(impl GymRepository + ?Sized),
    user_id: &str,
    favorite_gym_id: Option<&str>,
) -> Result<Vec<GymSummary>, GymServiceError> {
    repository
        .fetch_gym_summaries_for_user_with_favorite(user_id, favorite_gym_id)
        .await
        .map_err(GymServiceError::Persistence)
}

pub(crate) async fn get_gym_detail(
    repository: &(impl GymRepository + ?Sized),
    gym_id: &str,
    user_id: &str,
) -> Result<GymDetail, GymServiceError> {
    repository
        .fetch_gym_detail_for_user(gym_id, user_id)
        .await
        .map_err(GymServiceError::Persistence)?
        .ok_or_else(|| GymServiceError::NotFound("Gym not found".to_owned()))
}

pub(crate) async fn create_gym(
    repository: &(impl GymRepository + ?Sized),
    user_id: &str,
    mut command: NewGym,
) -> Result<GymSummary, GymServiceError> {
    normalize_name(&mut command.name)?;

    if repository
        .gym_name_exists_for_user(user_id, &command.name, None)
        .await
        .map_err(GymServiceError::Persistence)?
    {
        return Err(GymServiceError::Conflict(
            "Gym name already exists".to_owned(),
        ));
    }

    repository
        .create_gym_for_user(user_id, &command)
        .await
        .map_err(map_persistence_error)
}

pub(crate) async fn update_gym(
    repository: &(impl GymRepository + ?Sized),
    gym_id: &str,
    user_id: &str,
    mut command: GymUpdate,
) -> Result<GymSummary, GymServiceError> {
    normalize_name(&mut command.name)?;

    if repository
        .gym_name_exists_for_user(user_id, &command.name, Some(gym_id))
        .await
        .map_err(GymServiceError::Persistence)?
    {
        return Err(GymServiceError::Conflict(
            "Gym name already exists".to_owned(),
        ));
    }

    repository
        .update_gym_for_user(gym_id, user_id, &command)
        .await
        .map_err(map_persistence_error)
}

pub(crate) async fn delete_gym(
    repository: &(impl GymRepository + ?Sized),
    gym_id: &str,
    user_id: &str,
) -> Result<(), GymServiceError> {
    repository
        .delete_gym_for_user(gym_id, user_id)
        .await
        .map_err(map_persistence_error)
}

pub(crate) async fn get_gym_station_detail(
    repository: &(impl GymRepository + ?Sized),
    gym_id: &str,
    station_id: &str,
    user_id: &str,
) -> Result<GymStationDetail, GymServiceError> {
    repository
        .fetch_gym_station_detail_for_user(gym_id, station_id, user_id)
        .await
        .map_err(GymServiceError::Persistence)?
        .ok_or_else(|| GymServiceError::NotFound("Gym station not found".to_owned()))
}

pub(crate) async fn get_configurator_station(
    repository: &(impl GymRepository + ?Sized),
    gym_id: &str,
    station_id: &str,
    user_id: &str,
) -> Result<ConfiguratorStation, GymServiceError> {
    repository
        .fetch_configurator_station_for_user(gym_id, station_id, user_id)
        .await
        .map_err(GymServiceError::Persistence)?
        .ok_or_else(|| GymServiceError::NotFound("Station not found".to_owned()))
}

pub(crate) async fn list_configurator_stations(
    repository: &(impl GymRepository + ?Sized),
    gym_id: &str,
    user_id: &str,
) -> Result<Vec<ConfiguratorStation>, GymServiceError> {
    repository
        .fetch_configurator_stations_for_user(gym_id, user_id)
        .await
        .map_err(GymServiceError::Persistence)?
        .ok_or_else(|| GymServiceError::NotFound("Gym not found".to_owned()))
}

pub(crate) async fn create_configurator_station(
    repository: &(impl GymRepository + ?Sized),
    gym_id: &str,
    user_id: &str,
    mut command: NewConfiguratorStation,
) -> Result<ConfiguratorStation, GymServiceError> {
    normalize_name(&mut command.name)?;
    if repository
        .station_name_exists_for_user(gym_id, user_id, &command.name, None)
        .await
        .map_err(GymServiceError::Persistence)?
    {
        return Err(GymServiceError::Conflict(
            "Station name already exists in this gym".to_owned(),
        ));
    }
    repository
        .create_configurator_station_for_user(gym_id, user_id, &command)
        .await
        .map_err(map_persistence_error)
}

pub(crate) async fn update_configurator_station(
    repository: &(impl GymRepository + ?Sized),
    gym_id: &str,
    station_id: &str,
    user_id: &str,
    mut command: ConfiguratorStationUpdate,
) -> Result<ConfiguratorStation, GymServiceError> {
    normalize_name(&mut command.name)?;
    if repository
        .station_name_exists_for_user(gym_id, user_id, &command.name, Some(station_id))
        .await
        .map_err(GymServiceError::Persistence)?
    {
        return Err(GymServiceError::Conflict(
            "Station name already exists in this gym".to_owned(),
        ));
    }
    repository
        .update_configurator_station_for_user(gym_id, station_id, user_id, &command)
        .await
        .map_err(map_persistence_error)
}

pub(crate) async fn delete_configurator_station(
    repository: &(impl GymRepository + ?Sized),
    gym_id: &str,
    station_id: &str,
    user_id: &str,
) -> Result<(), GymServiceError> {
    repository
        .delete_configurator_station_for_user(gym_id, station_id, user_id)
        .await
        .map_err(map_persistence_error)
}

pub(crate) async fn get_configurator_station_compatibilities(
    repository: &(impl GymRepository + ?Sized),
    gym_id: &str,
    station_id: &str,
    user_id: &str,
) -> Result<ConfiguratorStationCompatibilitySelection, GymServiceError> {
    repository
        .fetch_configurator_station_compatibilities_for_user(gym_id, station_id, user_id)
        .await
        .map_err(GymServiceError::Persistence)?
        .ok_or_else(|| GymServiceError::NotFound("Station not found".to_owned()))
}

pub(crate) async fn reconcile_configurator_station_compatibilities(
    repository: &(impl GymRepository + ?Sized),
    gym_id: &str,
    station_id: &str,
    user_id: &str,
    variant_ids: Vec<String>,
) -> Result<ConfiguratorStationCompatibilitySelection, GymServiceError> {
    let parsed_variant_ids = variant_ids
        .iter()
        .map(|id| {
            Uuid::parse_str(id).map_err(|_| {
                GymServiceError::Validation("exercise_variant_ids must contain UUIDs".to_owned())
            })
        })
        .collect::<Result<Vec<_>, _>>()?;
    if parsed_variant_ids.iter().collect::<HashSet<_>>().len() != parsed_variant_ids.len() {
        return Err(GymServiceError::Validation(
            "exercise_variant_ids must not contain duplicates".to_owned(),
        ));
    }

    repository
        .reconcile_configurator_station_compatibilities_for_user(
            gym_id,
            station_id,
            user_id,
            &parsed_variant_ids,
        )
        .await
        .map_err(map_persistence_error)?;
    get_configurator_station_compatibilities(repository, gym_id, station_id, user_id).await
}

pub(crate) async fn get_configurator_exercise_variant_compatibilities(
    repository: &(impl GymRepository + ?Sized),
    exercise_id: &str,
    variant_id: &str,
    user_id: &str,
) -> Result<ConfiguratorExerciseVariantCompatibilitySelection, GymServiceError> {
    repository
        .fetch_configurator_exercise_variant_compatibilities_for_user(
            exercise_id,
            variant_id,
            user_id,
        )
        .await
        .map_err(GymServiceError::Persistence)?
        .ok_or_else(|| GymServiceError::NotFound("Exercise variant not found".to_owned()))
}

pub(crate) async fn reconcile_configurator_exercise_variant_compatibilities(
    repository: &(impl GymRepository + ?Sized),
    exercise_id: &str,
    variant_id: &str,
    user_id: &str,
    station_ids: Vec<String>,
) -> Result<ConfiguratorExerciseVariantCompatibilitySelection, GymServiceError> {
    let parsed_station_ids = station_ids
        .iter()
        .map(|id| {
            Uuid::parse_str(id).map_err(|_| {
                GymServiceError::Validation("station_ids must contain UUIDs".to_owned())
            })
        })
        .collect::<Result<Vec<_>, _>>()?;
    if parsed_station_ids.iter().collect::<HashSet<_>>().len() != parsed_station_ids.len() {
        return Err(GymServiceError::Validation(
            "station_ids must not contain duplicates".to_owned(),
        ));
    }
    repository
        .reconcile_configurator_exercise_variant_compatibilities_for_user(
            exercise_id,
            variant_id,
            user_id,
            &parsed_station_ids,
        )
        .await
        .map_err(map_persistence_error)?;
    get_configurator_exercise_variant_compatibilities(repository, exercise_id, variant_id, user_id)
        .await
}

fn map_persistence_error(error: PersistenceError) -> GymServiceError {
    match error {
        PersistenceError::Conflict(message) => GymServiceError::Conflict(message),
        PersistenceError::NotFound(message) => GymServiceError::NotFound(message),
        other @ PersistenceError::Sqlx(_) => GymServiceError::Persistence(other),
    }
}

fn normalize_name(name: &mut String) -> Result<(), GymServiceError> {
    *name = name.trim().to_owned();
    if name.is_empty() {
        return Err(GymServiceError::Validation("name is required".to_owned()));
    }
    Ok(())
}

#[cfg(test)]
mod tests;
