use super::{LoadProfileServiceError, create_load_profile, update_load_profile};
use crate::{
    domain::{
        LoadProfileDefinitionInput, LoadProfileDetail, LoadProfileSummary, LoadProfileUpdate,
        NewLoadProfile,
    },
    persistence::{LoadProfileRepository, PersistenceError},
};
use std::sync::Mutex;

#[derive(Default)]
struct FakeLoadProfileRepository {
    name_taken: bool,
    name_checks: Mutex<Vec<(String, Option<String>)>>,
    writes: Mutex<Vec<String>>,
}

impl FakeLoadProfileRepository {
    fn name_checks(&self) -> Vec<(String, Option<String>)> {
        self.name_checks.lock().expect("checks lock").clone()
    }

    fn writes(&self) -> Vec<String> {
        self.writes.lock().expect("writes lock").clone()
    }

    fn summary(name: &str) -> LoadProfileSummary {
        LoadProfileSummary {
            id: "profile-id".to_owned(),
            name: name.to_owned(),
            status: "new".to_owned(),
            definition_kind: "fixed_list".to_owned(),
            weight_unit: "KG".to_owned(),
            station_count: 0,
        }
    }
}

impl LoadProfileRepository for FakeLoadProfileRepository {
    fn fetch_load_profile_summaries_for_user(
        &self,
        _user_id: &str,
    ) -> impl Future<Output = Result<Vec<LoadProfileSummary>, PersistenceError>> {
        std::future::ready(Ok(Vec::new()))
    }

    fn fetch_load_profile_detail_for_user(
        &self,
        _load_profile_id: &str,
        _user_id: &str,
    ) -> impl Future<Output = Result<Option<LoadProfileDetail>, PersistenceError>> {
        std::future::ready(Ok(None))
    }

    fn load_profile_name_exists_for_user(
        &self,
        _user_id: &str,
        name: &str,
        excluding_id: Option<&str>,
    ) -> impl Future<Output = Result<bool, PersistenceError>> {
        std::future::ready({
            self.name_checks
                .lock()
                .expect("checks lock")
                .push((name.to_owned(), excluding_id.map(str::to_owned)));
            Ok(self.name_taken)
        })
    }

    fn create_load_profile_for_user(
        &self,
        _user_id: &str,
        new_load_profile: &NewLoadProfile,
    ) -> impl Future<Output = Result<LoadProfileSummary, PersistenceError>> {
        std::future::ready({
            self.writes
                .lock()
                .expect("writes lock")
                .push(new_load_profile.name.clone());
            Ok(Self::summary(&new_load_profile.name))
        })
    }

    fn update_load_profile_for_user(
        &self,
        _load_profile_id: &str,
        _user_id: &str,
        update: &LoadProfileUpdate,
    ) -> impl Future<Output = Result<LoadProfileSummary, PersistenceError>> {
        std::future::ready({
            self.writes
                .lock()
                .expect("writes lock")
                .push(update.name.clone());
            Ok(Self::summary(&update.name))
        })
    }

    fn delete_load_profile_for_user(
        &self,
        _load_profile_id: &str,
        _user_id: &str,
    ) -> impl Future<Output = Result<(), PersistenceError>> {
        std::future::ready(Ok(()))
    }
}

fn definition(
    kind: &str,
    values: Option<Vec<f64>>,
    min: Option<f64>,
    step: Option<f64>,
) -> LoadProfileDefinitionInput {
    LoadProfileDefinitionInput {
        kind: kind.to_owned(),
        values,
        min,
        step,
    }
}

fn valid_definition() -> LoadProfileDefinitionInput {
    definition("fixed_list", Some(vec![5.0, 10.0]), None, None)
}

fn new_profile(name: &str, definition: LoadProfileDefinitionInput) -> NewLoadProfile {
    NewLoadProfile {
        name: name.to_owned(),
        weight_unit: "KG".to_owned(),
        definition,
    }
}

fn rename(name: &str) -> LoadProfileUpdate {
    LoadProfileUpdate {
        name: name.to_owned(),
        weight_unit: None,
        definition: None,
    }
}

fn validation_message(result: Result<LoadProfileSummary, LoadProfileServiceError>) -> String {
    match result {
        Err(LoadProfileServiceError::Validation(message)) => message,
        other => panic!("expected a validation error, got {other:?}"),
    }
}

// @verifies REQ-0342
#[tokio::test]
async fn load_profile_names_are_trimmed_and_blank_names_are_rejected() {
    let repository = FakeLoadProfileRepository::default();

    let created = create_load_profile(
        &repository,
        "user-id",
        new_profile("  Plates  ", valid_definition()),
    )
    .await
    .expect("valid profile should be created");
    let renamed = update_load_profile(&repository, "profile-id", "user-id", rename(" Disks "))
        .await
        .expect("valid rename should be accepted");

    assert_eq!(created.name, "Plates");
    assert_eq!(renamed.name, "Disks");
    assert_eq!(
        validation_message(
            create_load_profile(
                &repository,
                "user-id",
                new_profile("  ", valid_definition())
            )
            .await
        ),
        "name is required"
    );
    assert_eq!(
        validation_message(
            update_load_profile(&repository, "profile-id", "user-id", rename("")).await
        ),
        "name is required"
    );
    assert_eq!(repository.writes(), vec!["Plates", "Disks"]);
}

// @verifies REQ-0348
#[tokio::test]
async fn taken_names_conflict_while_renames_exclude_the_profile_itself() {
    let taken = FakeLoadProfileRepository {
        name_taken: true,
        ..FakeLoadProfileRepository::default()
    };

    assert!(matches!(
        create_load_profile(&taken, "user-id", new_profile(" Plates ", valid_definition())).await,
        Err(LoadProfileServiceError::Conflict(message)) if message == "Load profile name already exists"
    ));
    assert!(matches!(
        update_load_profile(&taken, "profile-id", "user-id", rename("Plates")).await,
        Err(LoadProfileServiceError::Conflict(message)) if message == "Load profile name already exists"
    ));
    assert_eq!(
        taken.name_checks(),
        vec![
            ("Plates".to_owned(), None),
            ("Plates".to_owned(), Some("profile-id".to_owned())),
        ]
    );
    assert_eq!(taken.writes(), Vec::<String>::new());

    let free = FakeLoadProfileRepository::default();
    update_load_profile(&free, "profile-id", "user-id", rename("Plates"))
        .await
        .expect("a profile may keep its own name");
}

// @verifies REQ-0349
#[tokio::test]
async fn unknown_definition_kinds_are_rejected() {
    let repository = FakeLoadProfileRepository::default();

    let message = validation_message(
        create_load_profile(
            &repository,
            "user-id",
            new_profile("Plates", definition("table", None, None, None)),
        )
        .await,
    );

    assert_eq!(message, "definition kind must be fixed_list or formula");
    assert_eq!(repository.writes(), Vec::<String>::new());
}

// @verifies REQ-0350
#[tokio::test]
async fn fixed_list_definitions_need_values_and_no_formula_fields() {
    let repository = FakeLoadProfileRepository::default();

    for (invalid, expected) in [
        (
            definition("fixed_list", None, None, None),
            "fixed_list definition must include values",
        ),
        (
            definition("fixed_list", Some(vec![]), None, None),
            "fixed_list definition values must not be empty",
        ),
        (
            definition("fixed_list", Some(vec![5.0]), Some(0.0), None),
            "fixed_list definition must not include min or step",
        ),
        (
            definition("fixed_list", Some(vec![5.0]), None, Some(1.0)),
            "fixed_list definition must not include min or step",
        ),
    ] {
        assert_eq!(
            validation_message(
                create_load_profile(&repository, "user-id", new_profile("Plates", invalid)).await
            ),
            expected
        );
    }
    assert_eq!(repository.writes(), Vec::<String>::new());
}

// @verifies REQ-0351
#[tokio::test]
async fn formula_definitions_need_a_minimum_and_a_positive_step() {
    let repository = FakeLoadProfileRepository::default();

    for (invalid, expected) in [
        (
            definition("formula", None, None, Some(2.5)),
            "formula definition must include min",
        ),
        (
            definition("formula", None, Some(0.0), None),
            "formula definition must include step",
        ),
        (
            definition("formula", Some(vec![5.0]), Some(0.0), Some(2.5)),
            "formula definition must not include values",
        ),
        (
            definition("formula", None, Some(-1.0), Some(2.5)),
            "formula definition min must be non-negative",
        ),
        (
            definition("formula", None, Some(0.0), Some(0.0)),
            "formula definition step must be greater than 0",
        ),
    ] {
        assert_eq!(
            validation_message(
                create_load_profile(&repository, "user-id", new_profile("Plates", invalid)).await
            ),
            expected
        );
    }
    assert_eq!(repository.writes(), Vec::<String>::new());

    create_load_profile(
        &repository,
        "user-id",
        new_profile("Plates", definition("formula", None, Some(0.0), Some(2.5))),
    )
    .await
    .expect("a formula with zero minimum and positive step is valid");
}

// @verifies REQ-0352
#[tokio::test]
async fn unit_and_definition_must_be_updated_together() {
    let repository = FakeLoadProfileRepository::default();

    for update in [
        LoadProfileUpdate {
            name: "Plates".to_owned(),
            weight_unit: Some("KG".to_owned()),
            definition: None,
        },
        LoadProfileUpdate {
            name: "Plates".to_owned(),
            weight_unit: None,
            definition: Some(valid_definition()),
        },
    ] {
        assert_eq!(
            validation_message(
                update_load_profile(&repository, "profile-id", "user-id", update).await
            ),
            "weight_unit and definition must be updated together"
        );
    }

    update_load_profile(
        &repository,
        "profile-id",
        "user-id",
        LoadProfileUpdate {
            name: "Plates".to_owned(),
            weight_unit: Some("KG".to_owned()),
            definition: Some(valid_definition()),
        },
    )
    .await
    .expect("both together should be accepted");
}
