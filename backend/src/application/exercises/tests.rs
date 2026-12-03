use super::{
    ExerciseServiceError, create_exercise, create_variant, delete_exercise, get_exercise,
    get_variant, list_variants, update_exercise, update_variant,
};
use crate::{
    domain::{
        ExerciseSummary, ExerciseUpdate, ExerciseVariant, ExerciseVariantUpdate, NewExercise,
        NewExerciseVariant,
    },
    persistence::{ExerciseRepository, PersistenceError},
};
use std::sync::Mutex;

#[derive(Default)]
struct FakeExerciseRepository {
    stored_names: Mutex<Vec<String>>,
    failure: Mutex<Option<PersistenceError>>,
}

impl FakeExerciseRepository {
    fn failing_with(error: PersistenceError) -> Self {
        Self {
            failure: Mutex::new(Some(error)),
            ..Self::default()
        }
    }

    fn take_failure(&self) -> Option<PersistenceError> {
        self.failure.lock().expect("failure lock").take()
    }

    fn store(&self, name: &str) {
        self.stored_names
            .lock()
            .expect("names lock")
            .push(name.to_owned());
    }

    fn stored_names(&self) -> Vec<String> {
        self.stored_names.lock().expect("names lock").clone()
    }
}

fn exercise(name: &str) -> ExerciseSummary {
    ExerciseSummary {
        id: "exercise-id".to_owned(),
        name: name.to_owned(),
        status: "new".to_owned(),
        variant_count: 0,
    }
}

fn variant(name: &str) -> ExerciseVariant {
    ExerciseVariant {
        id: "variant-id".to_owned(),
        exercise_id: "exercise-id".to_owned(),
        name: name.to_owned(),
        status: "new".to_owned(),
        requires_station: false,
        load_input_mode: "TOTAL".to_owned(),
        set_tracking_mode: "BILATERAL".to_owned(),
        repetition_kind: "REPS".to_owned(),
    }
}

impl ExerciseRepository for FakeExerciseRepository {
    fn fetch_exercise_summaries_for_user(
        &self,
        _user_id: &str,
    ) -> impl Future<Output = Result<Vec<ExerciseSummary>, PersistenceError>> {
        std::future::ready(Ok(Vec::new()))
    }

    fn fetch_exercise_for_user(
        &self,
        _exercise_id: &str,
        _user_id: &str,
    ) -> impl Future<Output = Result<Option<ExerciseSummary>, PersistenceError>> {
        std::future::ready(Ok(None))
    }

    fn create_exercise_for_user(
        &self,
        _user_id: &str,
        input: &NewExercise,
    ) -> impl Future<Output = Result<ExerciseSummary, PersistenceError>> {
        std::future::ready({
            if let Some(error) = self.take_failure() {
                Err(error)
            } else {
                self.store(&input.name);
                Ok(exercise(&input.name))
            }
        })
    }

    fn update_exercise_for_user(
        &self,
        _exercise_id: &str,
        _user_id: &str,
        input: &ExerciseUpdate,
    ) -> impl Future<Output = Result<ExerciseSummary, PersistenceError>> {
        std::future::ready({
            self.store(&input.name);
            Ok(exercise(&input.name))
        })
    }

    fn delete_exercise_for_user(
        &self,
        _exercise_id: &str,
        _user_id: &str,
    ) -> impl Future<Output = Result<(), PersistenceError>> {
        std::future::ready({
            match self.take_failure() {
                Some(error) => Err(error),
                None => Ok(()),
            }
        })
    }

    fn fetch_exercise_variants_for_user(
        &self,
        _exercise_id: &str,
        _user_id: &str,
    ) -> impl Future<Output = Result<Option<Vec<ExerciseVariant>>, PersistenceError>> {
        std::future::ready(Ok(None))
    }

    fn fetch_exercise_variant_for_user(
        &self,
        _exercise_id: &str,
        _variant_id: &str,
        _user_id: &str,
    ) -> impl Future<Output = Result<Option<ExerciseVariant>, PersistenceError>> {
        std::future::ready(Ok(None))
    }

    fn create_exercise_variant_for_user(
        &self,
        _exercise_id: &str,
        _user_id: &str,
        input: &NewExerciseVariant,
    ) -> impl Future<Output = Result<ExerciseVariant, PersistenceError>> {
        std::future::ready({
            self.store(&input.name);
            Ok(variant(&input.name))
        })
    }

    fn update_exercise_variant_for_user(
        &self,
        _exercise_id: &str,
        _variant_id: &str,
        _user_id: &str,
        input: &ExerciseVariantUpdate,
    ) -> impl Future<Output = Result<ExerciseVariant, PersistenceError>> {
        std::future::ready({
            self.store(&input.name);
            Ok(variant(&input.name))
        })
    }

    fn delete_exercise_variant_for_user(
        &self,
        _exercise_id: &str,
        _variant_id: &str,
        _user_id: &str,
    ) -> impl Future<Output = Result<(), PersistenceError>> {
        std::future::ready(Ok(()))
    }
}

fn new_variant(name: &str) -> NewExerciseVariant {
    NewExerciseVariant {
        name: name.to_owned(),
        requires_station: false,
        load_input_mode: "TOTAL".to_owned(),
        set_tracking_mode: "BILATERAL".to_owned(),
        repetition_kind: "REPS".to_owned(),
    }
}

fn variant_update(name: &str) -> ExerciseVariantUpdate {
    ExerciseVariantUpdate {
        name: name.to_owned(),
        requires_station: None,
        load_input_mode: None,
        set_tracking_mode: None,
        repetition_kind: None,
    }
}

// @verifies REQ-0342
#[tokio::test]
async fn exercise_names_are_trimmed_and_blank_names_are_rejected() {
    let repository = FakeExerciseRepository::default();

    let created = create_exercise(
        &repository,
        "user-id",
        NewExercise {
            name: "  Bench Press  ".to_owned(),
        },
    )
    .await
    .expect("valid exercise should be created");
    let renamed = update_exercise(
        &repository,
        "exercise-id",
        "user-id",
        ExerciseUpdate {
            name: " Incline ".to_owned(),
        },
    )
    .await
    .expect("valid rename should be accepted");

    assert_eq!(created.name, "Bench Press");
    assert_eq!(renamed.name, "Incline");
    assert!(matches!(
        create_exercise(&repository, "user-id", NewExercise { name: "  ".to_owned() }).await,
        Err(ExerciseServiceError::Validation(message)) if message == "name is required"
    ));
    assert!(matches!(
        update_exercise(&repository, "exercise-id", "user-id", ExerciseUpdate { name: String::new() }).await,
        Err(ExerciseServiceError::Validation(message)) if message == "name is required"
    ));
    assert_eq!(repository.stored_names(), vec!["Bench Press", "Incline"]);
}

// @verifies REQ-0342
#[tokio::test]
async fn variant_names_are_trimmed_and_blank_names_are_rejected() {
    let repository = FakeExerciseRepository::default();

    let created = create_variant(
        &repository,
        "exercise-id",
        "user-id",
        new_variant("  Cable  "),
    )
    .await
    .expect("valid variant should be created");
    let renamed = update_variant(
        &repository,
        "exercise-id",
        "variant-id",
        "user-id",
        variant_update(" Machine "),
    )
    .await
    .expect("valid rename should be accepted");

    assert_eq!(created.name, "Cable");
    assert_eq!(renamed.name, "Machine");
    assert!(matches!(
        create_variant(&repository, "exercise-id", "user-id", new_variant(" ")).await,
        Err(ExerciseServiceError::Validation(message)) if message == "name is required"
    ));
    assert!(matches!(
        update_variant(&repository, "exercise-id", "variant-id", "user-id", variant_update("")).await,
        Err(ExerciseServiceError::Validation(message)) if message == "name is required"
    ));
    assert_eq!(repository.stored_names(), vec!["Cable", "Machine"]);
}

// @verifies REQ-0344
#[tokio::test]
async fn absent_exercises_and_variants_are_reported_as_not_found() {
    let repository = FakeExerciseRepository::default();

    assert!(matches!(
        get_exercise(&repository, "exercise-id", "user-id").await,
        Err(ExerciseServiceError::NotFound(message)) if message == "Exercise not found"
    ));
    assert!(matches!(
        list_variants(&repository, "exercise-id", "user-id").await,
        Err(ExerciseServiceError::NotFound(message)) if message == "Exercise not found"
    ));
    assert!(matches!(
        get_variant(&repository, "exercise-id", "variant-id", "user-id").await,
        Err(ExerciseServiceError::NotFound(message)) if message == "Exercise variant not found"
    ));
}

// @verifies REQ-0346
#[tokio::test]
async fn persistence_conflicts_and_faults_keep_their_meaning() {
    let conflict = FakeExerciseRepository::failing_with(PersistenceError::Conflict(
        "Only draft exercises can be deleted".to_owned(),
    ));
    assert!(matches!(
        delete_exercise(&conflict, "exercise-id", "user-id").await,
        Err(ExerciseServiceError::Conflict(message)) if message == "Only draft exercises can be deleted"
    ));

    let missing = FakeExerciseRepository::failing_with(PersistenceError::NotFound(
        "Exercise not found".to_owned(),
    ));
    assert!(matches!(
        delete_exercise(&missing, "exercise-id", "user-id").await,
        Err(ExerciseServiceError::NotFound(_))
    ));

    let fault =
        FakeExerciseRepository::failing_with(PersistenceError::Sqlx(sqlx::Error::PoolClosed));
    assert!(matches!(
        delete_exercise(&fault, "exercise-id", "user-id").await,
        Err(ExerciseServiceError::Persistence(_))
    ));
}
