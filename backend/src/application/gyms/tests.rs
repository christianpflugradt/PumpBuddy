use super::{
    GymServiceError, create_configurator_station, create_gym, delete_gym, get_gym_detail,
    reconcile_configurator_exercise_variant_compatibilities,
    reconcile_configurator_station_compatibilities, update_configurator_station, update_gym,
};
use crate::{
    domain::{
        ConfiguratorStationUpdate, GymDetail, GymStationDetail, GymSummary, GymUpdate,
        NewConfiguratorStation, NewGym,
    },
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
    ) -> impl std::future::Future<Output = Result<Option<GymDetail>, PersistenceError>> {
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
    ) -> impl std::future::Future<Output = Result<Option<GymStationDetail>, PersistenceError>> {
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
        name: &str,
        excluding_id: Option<&str>,
    ) -> impl std::future::Future<Output = Result<bool, PersistenceError>> {
        std::future::ready({ Ok(name == "Taken" && excluding_id != Some("taken-station")) })
    }
    fn create_configurator_station_for_user(
        &self,
        _gym_id: &str,
        _user_id: &str,
        _station: &crate::domain::NewConfiguratorStation,
    ) -> impl std::future::Future<Output = Result<crate::domain::ConfiguratorStation, PersistenceError>>
    {
        std::future::ready({ Err(PersistenceError::NotFound("Station not found".to_owned())) })
    }
    fn update_configurator_station_for_user(
        &self,
        _gym_id: &str,
        _station_id: &str,
        _user_id: &str,
        _update: &crate::domain::ConfiguratorStationUpdate,
    ) -> impl std::future::Future<Output = Result<crate::domain::ConfiguratorStation, PersistenceError>>
    {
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

// @verifies REQ-0362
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

// @verifies REQ-0342, REQ-0359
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

// @verifies REQ-0342, REQ-0348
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

// @verifies REQ-0359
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

// @verifies REQ-0359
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

// @verifies REQ-0367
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

// @verifies REQ-0367
#[tokio::test]
async fn reconcile_variant_compatibilities_rejects_malformed_and_duplicate_station_ids() {
    let repository = FakeGymRepository {
        detail: None,
        update_status: "new".to_owned(),
    };
    let station_id = "50000000-0000-0000-0000-000000000001".to_owned();

    assert!(matches!(
        reconcile_configurator_exercise_variant_compatibilities(
            &repository,
            "exercise-id",
            "variant-id",
            "user-id",
            vec!["not-a-uuid".to_owned()],
        )
        .await,
        Err(GymServiceError::Validation(message)) if message == "station_ids must contain UUIDs"
    ));
    assert!(matches!(
        reconcile_configurator_exercise_variant_compatibilities(
            &repository,
            "exercise-id",
            "variant-id",
            "user-id",
            vec![station_id.clone(), station_id],
        )
        .await,
        Err(GymServiceError::Validation(message)) if message == "station_ids must not contain duplicates"
    ));
}

// @verifies REQ-0364
#[tokio::test]
async fn station_names_are_required_trimmed_and_unique_within_the_gym() {
    let repository = FakeGymRepository {
        detail: None,
        update_status: "new".to_owned(),
    };
    let new_station = |name: &str| NewConfiguratorStation {
        name: name.to_owned(),
        load_profile_id: "profile-id".to_owned(),
    };

    assert!(matches!(
        create_configurator_station(&repository, "gym-id", "user-id", new_station("  ")).await,
        Err(GymServiceError::Validation(message)) if message == "name is required"
    ));
    assert!(matches!(
        create_configurator_station(&repository, "gym-id", "user-id", new_station("  Taken  ")).await,
        Err(GymServiceError::Conflict(message)) if message == "Station name already exists in this gym"
    ));
    assert!(matches!(
        update_configurator_station(
            &repository,
            "gym-id",
            "other-station",
            "user-id",
            ConfiguratorStationUpdate { name: " Taken ".to_owned(), load_profile_id: None },
        )
        .await,
        Err(GymServiceError::Conflict(message)) if message == "Station name already exists in this gym"
    ));
    assert!(matches!(
        update_configurator_station(
            &repository,
            "gym-id",
            "taken-station",
            "user-id",
            ConfiguratorStationUpdate {
                name: "Taken".to_owned(),
                load_profile_id: None
            },
        )
        .await,
        Err(GymServiceError::NotFound(_))
    ));
}
