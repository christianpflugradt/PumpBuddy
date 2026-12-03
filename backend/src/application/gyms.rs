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
mod tests {
    use super::{
        GymServiceError, create_gym, delete_gym, get_gym_detail,
        reconcile_configurator_station_compatibilities, update_gym,
    };
    use crate::{
        domain::{GymDetail, GymStationDetail, GymSummary, GymUpdate, NewGym},
        persistence::{GymRepository, PersistenceError},
    };

    struct FakeGymRepository {
        detail: Option<GymDetail>,
        update_status: String,
    }

    impl GymRepository for FakeGymRepository {
        fn fetch_gym_summaries_for_user_with_favorite(
            &self,
            _user_id: &str,
            _favorite_gym_id: Option<&str>,
        ) -> impl std::future::Future<Output = Result<Vec<GymSummary>, PersistenceError>> {
            std::future::ready({ Ok(Vec::new()) })
        }

        fn fetch_gym_detail_for_user(
            &self,
            _gym_id: &str,
            _user_id: &str,
        ) -> impl std::future::Future<Output = Result<Option<GymDetail>, PersistenceError>>
        {
            std::future::ready({ Ok(self.detail.clone()) })
        }

        fn gym_name_exists_for_user(
            &self,
            user_id: &str,
            name: &str,
            excluding_id: Option<&str>,
        ) -> impl std::future::Future<Output = Result<bool, PersistenceError>> {
            std::future::ready({
                Ok(user_id == "user-a"
                    && name.eq_ignore_ascii_case("duplicate")
                    && excluding_id != Some("duplicate-gym"))
            })
        }

        fn create_gym_for_user(
            &self,
            _user_id: &str,
            new_gym: &NewGym,
        ) -> impl std::future::Future<Output = Result<GymSummary, PersistenceError>> {
            std::future::ready({
                Ok(GymSummary {
                    id: "new-gym".to_owned(),
                    name: new_gym.name.clone(),
                    status: "new".to_owned(),
                    station_count: 0,
                    last_visited_at: None,
                })
            })
        }

        fn update_gym_for_user(
            &self,
            gym_id: &str,
            _user_id: &str,
            update: &GymUpdate,
        ) -> impl std::future::Future<Output = Result<GymSummary, PersistenceError>> {
            std::future::ready({
                Ok(GymSummary {
                    id: gym_id.to_owned(),
                    name: update.name.clone(),
                    status: self.update_status.clone(),
                    station_count: 0,
                    last_visited_at: None,
                })
            })
        }

        fn delete_gym_for_user(
            &self,
            gym_id: &str,
            _user_id: &str,
        ) -> impl std::future::Future<Output = Result<(), PersistenceError>> {
            std::future::ready({
                match gym_id {
                    "new-gym" => Ok(()),
                    "active-gym" | "inactive-gym" => Err(PersistenceError::Conflict(
                        "Only draft gyms can be deleted".to_owned(),
                    )),
                    _ => Err(PersistenceError::NotFound("Gym not found".to_owned())),
                }
            })
        }

        fn fetch_gym_station_detail_for_user(
            &self,
            _gym_id: &str,
            _station_id: &str,
            _user_id: &str,
        ) -> impl std::future::Future<Output = Result<Option<GymStationDetail>, PersistenceError>>
        {
            std::future::ready({ Ok(None) })
        }

        fn fetch_configurator_station_for_user(
            &self,
            _gym_id: &str,
            _station_id: &str,
            _user_id: &str,
        ) -> impl std::future::Future<
            Output = Result<Option<crate::domain::ConfiguratorStation>, PersistenceError>,
        > {
            std::future::ready({ Ok(None) })
        }
        fn fetch_configurator_stations_for_user(
            &self,
            _gym_id: &str,
            _user_id: &str,
        ) -> impl std::future::Future<
            Output = Result<Option<Vec<crate::domain::ConfiguratorStation>>, PersistenceError>,
        > {
            std::future::ready({ Ok(Some(Vec::new())) })
        }
        fn station_name_exists_for_user(
            &self,
            _gym_id: &str,
            _user_id: &str,
            _name: &str,
            _excluding_id: Option<&str>,
        ) -> impl std::future::Future<Output = Result<bool, PersistenceError>> {
            std::future::ready({ Ok(false) })
        }
        fn create_configurator_station_for_user(
            &self,
            _gym_id: &str,
            _user_id: &str,
            _station: &crate::domain::NewConfiguratorStation,
        ) -> impl std::future::Future<
            Output = Result<crate::domain::ConfiguratorStation, PersistenceError>,
        > {
            std::future::ready({ Err(PersistenceError::NotFound("Station not found".to_owned())) })
        }
        fn update_configurator_station_for_user(
            &self,
            _gym_id: &str,
            _station_id: &str,
            _user_id: &str,
            _update: &crate::domain::ConfiguratorStationUpdate,
        ) -> impl std::future::Future<
            Output = Result<crate::domain::ConfiguratorStation, PersistenceError>,
        > {
            std::future::ready({ Err(PersistenceError::NotFound("Station not found".to_owned())) })
        }
        fn delete_configurator_station_for_user(
            &self,
            _gym_id: &str,
            _station_id: &str,
            _user_id: &str,
        ) -> impl std::future::Future<Output = Result<(), PersistenceError>> {
            std::future::ready({ Err(PersistenceError::NotFound("Station not found".to_owned())) })
        }
        fn fetch_configurator_station_compatibilities_for_user(
            &self,
            _gym_id: &str,
            _station_id: &str,
            _user_id: &str,
        ) -> impl std::future::Future<
            Output = Result<
                Option<crate::domain::ConfiguratorStationCompatibilitySelection>,
                PersistenceError,
            >,
        > {
            std::future::ready({ Ok(None) })
        }
        fn reconcile_configurator_station_compatibilities_for_user(
            &self,
            _gym_id: &str,
            _station_id: &str,
            _user_id: &str,
            _variant_ids: &[uuid::Uuid],
        ) -> impl std::future::Future<Output = Result<(), PersistenceError>> {
            std::future::ready({ Ok(()) })
        }
        fn fetch_configurator_exercise_variant_compatibilities_for_user(
            &self,
            _exercise_id: &str,
            _variant_id: &str,
            _user_id: &str,
        ) -> impl std::future::Future<
            Output = Result<
                Option<crate::domain::ConfiguratorExerciseVariantCompatibilitySelection>,
                PersistenceError,
            >,
        > {
            std::future::ready({ Ok(None) })
        }
        fn reconcile_configurator_exercise_variant_compatibilities_for_user(
            &self,
            _exercise_id: &str,
            _variant_id: &str,
            _user_id: &str,
            _station_ids: &[uuid::Uuid],
        ) -> impl std::future::Future<Output = Result<(), PersistenceError>> {
            std::future::ready({ Ok(()) })
        }
    }

    #[tokio::test]
    async fn get_gym_detail_maps_absent_repository_detail_to_not_found() {
        let repository = FakeGymRepository {
            detail: None,
            update_status: "new".to_owned(),
        };

        match get_gym_detail(&repository, "missing-gym", "user-id")
            .await
            .expect_err("missing gym should be treated as not found")
        {
            GymServiceError::NotFound(message) => {
                assert_eq!(message, "Gym not found");
            }
            other => panic!("unexpected error: {other:?}"),
        }
    }

    #[tokio::test]
    async fn create_gym_trims_a_valid_name_and_returns_draft_status() {
        let repository = FakeGymRepository {
            detail: None,
            update_status: "new".to_owned(),
        };

        let gym = create_gym(
            &repository,
            "user-id",
            NewGym {
                name: "  Local Gym  ".to_owned(),
            },
        )
        .await
        .expect("valid gym should be created");

        assert_eq!(gym.name, "Local Gym");
        assert_eq!(gym.status, "new");
    }

    #[tokio::test]
    async fn create_gym_rejects_blank_and_normalized_duplicate_names() {
        let repository = FakeGymRepository {
            detail: None,
            update_status: "new".to_owned(),
        };

        assert!(matches!(
            create_gym(&repository, "user-id", NewGym { name: "  ".to_owned() }).await,
            Err(GymServiceError::Validation(message)) if message == "name is required"
        ));
        assert!(matches!(
            create_gym(&repository, "user-a", NewGym { name: " Duplicate ".to_owned() }).await,
            Err(GymServiceError::Conflict(message)) if message == "Gym name already exists"
        ));

        assert!(
            create_gym(
                &repository,
                "user-b",
                NewGym {
                    name: "Duplicate".to_owned(),
                },
            )
            .await
            .is_ok()
        );
    }

    #[tokio::test]
    async fn update_gym_renames_each_lifecycle_status_without_changing_it() {
        for status in ["new", "active", "inactive"] {
            let repository = FakeGymRepository {
                detail: None,
                update_status: status.to_owned(),
            };

            let gym = update_gym(
                &repository,
                "gym-id",
                "user-a",
                GymUpdate {
                    name: "  Renamed Gym  ".to_owned(),
                },
            )
            .await
            .expect("renames should be allowed for every gym status");

            assert_eq!(gym.name, "Renamed Gym");
            assert_eq!(gym.status, status);
        }
    }

    #[tokio::test]
    async fn delete_gym_allows_drafts_and_maps_protected_or_missing_gyms() {
        let repository = FakeGymRepository {
            detail: None,
            update_status: "new".to_owned(),
        };

        delete_gym(&repository, "new-gym", "user-a")
            .await
            .expect("draft gyms should be deletable");

        for gym_id in ["active-gym", "inactive-gym"] {
            assert!(matches!(
                delete_gym(&repository, gym_id, "user-a").await,
                Err(GymServiceError::Conflict(message)) if message == "Only draft gyms can be deleted"
            ));
        }

        assert!(matches!(
            delete_gym(&repository, "foreign-gym", "user-a").await,
            Err(GymServiceError::NotFound(message)) if message == "Gym not found"
        ));
    }

    #[tokio::test]
    async fn reconcile_station_compatibilities_rejects_malformed_and_duplicate_variant_ids() {
        let repository = FakeGymRepository {
            detail: None,
            update_status: "new".to_owned(),
        };
        let variant_id = "20000000-0000-0000-0000-000000000001".to_owned();

        assert!(matches!(
            reconcile_configurator_station_compatibilities(
                &repository,
                "gym-id",
                "station-id",
                "user-id",
                vec!["not-a-uuid".to_owned()],
            )
            .await,
            Err(GymServiceError::Validation(message)) if message == "exercise_variant_ids must contain UUIDs"
        ));
        assert!(matches!(
            reconcile_configurator_station_compatibilities(
                &repository,
                "gym-id",
                "station-id",
                "user-id",
                vec![variant_id.clone(), variant_id],
            )
            .await,
            Err(GymServiceError::Validation(message)) if message == "exercise_variant_ids must not contain duplicates"
        ));
    }
}
