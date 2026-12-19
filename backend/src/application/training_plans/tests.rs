use super::{
    TrainingPlanServiceError, apply_live_guidance, apply_training_plan_execution_metadata,
    assess_training_plan_save, create_training_plan, get_training_plan,
    is_version_producing_change, list_training_plan_exercise_variants, save_training_plan,
};
use crate::{
    domain::{
        ConfiguredGymTrainingPlanExerciseVariantOption, GymStationOption, TrainingPlanDefinition,
        TrainingPlanDetail, TrainingPlanDetailExercise, TrainingPlanExecutionStatus,
        TrainingPlanExerciseDefinition, TrainingPlanExerciseGuidance,
        TrainingPlanExerciseVariantDetail, TrainingPlanExerciseVariantGuidanceOverride,
        TrainingPlanGuidance, TrainingPlanGuidanceValues, TrainingPlanSaveRequest,
        TrainingPlanSaveResult, TrainingPlanSummary, TrainingPlanVariantAvailability,
        TrainingPlanVersionSummary,
    },
    persistence::{PersistenceError, TrainingPlanRepository},
};
use std::{
    collections::HashSet,
    sync::{
        Mutex,
        atomic::{AtomicUsize, Ordering},
    },
};

struct FakeTrainingPlanRepository {
    summaries: Vec<TrainingPlanSummary>,
    detail: Option<TrainingPlanDetail>,
    detail_calls: AtomicUsize,
    latest_options_calls: AtomicUsize,
    active_workout_options_calls: AtomicUsize,
    definition_valid: bool,
    current_definition: Option<TrainingPlanDefinition>,
    override_count: i64,
    calls: Mutex<Vec<String>>,
}

impl FakeTrainingPlanRepository {
    fn new(summaries: Vec<TrainingPlanSummary>, detail: Option<TrainingPlanDetail>) -> Self {
        Self {
            summaries,
            detail,
            detail_calls: AtomicUsize::new(0),
            latest_options_calls: AtomicUsize::new(0),
            active_workout_options_calls: AtomicUsize::new(0),
            definition_valid: false,
            current_definition: None,
            override_count: 0,
            calls: Mutex::new(Vec::new()),
        }
    }

    fn record(&self, entry: String) {
        self.calls.lock().expect("calls lock").push(entry);
    }

    fn calls(&self) -> Vec<String> {
        self.calls.lock().expect("calls lock").clone()
    }

    fn for_save(current_definition: TrainingPlanDefinition) -> Self {
        Self {
            definition_valid: true,
            current_definition: Some(current_definition),
            ..Self::new(vec![], None)
        }
    }
}

impl TrainingPlanRepository for FakeTrainingPlanRepository {
    fn create_training_plan_for_user(
        &self,
        _user_id: &str,
        _definition: &TrainingPlanDefinition,
    ) -> impl std::future::Future<Output = Result<TrainingPlanSaveResult, PersistenceError>> {
        self.record("create".to_owned());
        std::future::ready(Ok(TrainingPlanSaveResult {
            training_plan_id: "new-plan".to_owned(),
            version_number: 1,
            created_new_version: true,
        }))
    }

    fn save_training_plan_for_user(
        &self,
        training_plan_id: &str,
        _user_id: &str,
        _definition: &TrainingPlanDefinition,
        create_new_version: bool,
    ) -> impl std::future::Future<Output = Result<TrainingPlanSaveResult, PersistenceError>> {
        self.record(format!("save:{training_plan_id}:{create_new_version}"));
        std::future::ready(Ok(TrainingPlanSaveResult {
            training_plan_id: training_plan_id.to_owned(),
            version_number: 1,
            created_new_version: create_new_version,
        }))
    }

    fn replace_training_plan_guidance_for_user(
        &self,
        training_plan_id: &str,
        _user_id: &str,
        _guidance: &TrainingPlanGuidance,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> {
        self.record(format!("guidance:{training_plan_id}"));
        std::future::ready(Ok(()))
    }

    fn count_training_plan_guidance_overrides_for_user(
        &self,
        _training_plan_id: &str,
        _user_id: &str,
    ) -> impl std::future::Future<Output = Result<i64, PersistenceError>> {
        std::future::ready(Ok(self.override_count))
    }

    fn training_plan_definition_is_valid_for_user(
        &self,
        _definition: &TrainingPlanDefinition,
        _user_id: &str,
    ) -> impl std::future::Future<Output = Result<bool, PersistenceError>> {
        std::future::ready({ Ok(self.definition_valid) })
    }

    fn fetch_current_training_plan_definition_for_user(
        &self,
        _training_plan_id: &str,
        _user_id: &str,
    ) -> impl std::future::Future<Output = Result<Option<TrainingPlanDefinition>, PersistenceError>>
    {
        std::future::ready({ Ok(self.current_definition.clone()) })
    }

    fn fetch_training_plan_summaries_for_user(
        &self,
        _user_id: &str,
    ) -> impl std::future::Future<Output = Result<Vec<TrainingPlanSummary>, PersistenceError>> {
        std::future::ready({ Ok(self.summaries.clone()) })
    }

    fn fetch_training_plan_detail_for_user(
        &self,
        _training_plan_id: &str,
        _selected_version_number: Option<i32>,
        _selected_gym_id: Option<&str>,
        _user_id: &str,
    ) -> impl std::future::Future<Output = Result<Option<TrainingPlanDetail>, PersistenceError>>
    {
        std::future::ready({
            self.detail_calls.fetch_add(1, Ordering::SeqCst);
            Ok(self.detail.clone())
        })
    }

    fn fetch_training_plan_guidance_for_user(
        &self,
        _training_plan_id: &str,
        _user_id: &str,
    ) -> impl std::future::Future<Output = Result<Option<TrainingPlanGuidance>, PersistenceError>>
    {
        std::future::ready({ Ok(Some(TrainingPlanGuidance::default())) })
    }

    fn training_plan_detail_gym_exists_for_user(
        &self,
        gym_id: &str,
        _user_id: &str,
    ) -> impl std::future::Future<Output = Result<bool, PersistenceError>> {
        std::future::ready({ Ok(gym_id == "visible-gym") })
    }

    fn fetch_training_plan_exercise_variant_summaries_for_user(
        &self,
        _training_plan_id: &str,
        _gym_id: &str,
        _user_id: &str,
    ) -> impl std::future::Future<
        Output = Result<Vec<ConfiguredGymTrainingPlanExerciseVariantOption>, PersistenceError>,
    > {
        std::future::ready({
            self.latest_options_calls.fetch_add(1, Ordering::SeqCst);
            Ok(Vec::new())
        })
    }

    fn fetch_training_plan_exercise_variant_summaries_for_active_workout_for_user(
        &self,
        _training_plan_id: &str,
        _active_workout_id: &str,
        _gym_id: &str,
        _user_id: &str,
    ) -> impl std::future::Future<
        Output = Result<Vec<ConfiguredGymTrainingPlanExerciseVariantOption>, PersistenceError>,
    > {
        std::future::ready({
            self.active_workout_options_calls
                .fetch_add(1, Ordering::SeqCst);
            Ok(Vec::new())
        })
    }

    fn fetch_training_plan_exercise_ids_for_user(
        &self,
        _training_plan_id: &str,
        _user_id: &str,
    ) -> impl std::future::Future<Output = Result<HashSet<String>, PersistenceError>> {
        std::future::ready({ Ok(HashSet::new()) })
    }

    fn fetch_training_plan_exercise_count_for_user(
        &self,
        _training_plan_id: &str,
        _user_id: &str,
    ) -> impl std::future::Future<Output = Result<i64, PersistenceError>> {
        std::future::ready({ Ok(0) })
    }
}

fn summary(id: &str) -> TrainingPlanSummary {
    TrainingPlanSummary {
        id: id.to_owned(),
        name: "Plan".to_owned(),
        exercise_count: 1,
        last_completed_at: None,
        start_selection_rank: 1,
    }
}

// @verifies REQ-0381
#[tokio::test]
async fn get_training_plan_stops_at_visibility_check_when_summary_is_absent() {
    let repository = FakeTrainingPlanRepository::new(vec![summary("visible-plan")], None);

    match get_training_plan(&repository, "missing-plan", None, None, "user-id")
        .await
        .expect_err("missing summary should be treated as not found")
    {
        TrainingPlanServiceError::NotFound(message) => {
            assert_eq!(message, "Training plan not found");
        }
        other => panic!("unexpected error: {other:?}"),
    }

    assert_eq!(repository.detail_calls.load(Ordering::SeqCst), 0);
}

// @verifies REQ-0388
#[tokio::test]
async fn list_training_plan_exercise_variants_uses_active_workout_scope_when_provided() {
    let repository = FakeTrainingPlanRepository::new(vec![summary("visible-plan")], None);

    list_training_plan_exercise_variants(
        &repository,
        "visible-plan",
        "gym-id",
        Some(" active-workout-id "),
        "user-id",
    )
    .await
    .expect("active-workout scoped options should load");

    assert_eq!(
        repository
            .active_workout_options_calls
            .load(Ordering::SeqCst),
        1
    );
    assert_eq!(repository.latest_options_calls.load(Ordering::SeqCst), 0);
}

fn definition(allowed_variant_ids: Vec<&str>) -> TrainingPlanDefinition {
    TrainingPlanDefinition {
        name: "Plan".into(),
        exercises: vec![TrainingPlanExerciseDefinition {
            exercise_id: "exercise-id".into(),
            allowed_variant_ids: allowed_variant_ids.into_iter().map(str::to_owned).collect(),
        }],
    }
}

fn save_request(definition: TrainingPlanDefinition) -> TrainingPlanSaveRequest {
    TrainingPlanSaveRequest {
        definition,
        guidance: None,
        replace_existing_variant_override_count: None,
    }
}

// @verifies REQ-0372, REQ-0373
#[tokio::test]
async fn create_training_plan_rejects_empty_or_duplicate_variant_selections() {
    let repository = FakeTrainingPlanRepository::new(vec![], None);
    for definition in [
        definition(vec![]),
        definition(vec!["variant-id", "variant-id"]),
    ] {
        assert!(matches!(
            create_training_plan(&repository, "user-id", save_request(definition)).await,
            Err(TrainingPlanServiceError::Validation(_))
        ));
    }
}

// @verifies REQ-0374
#[tokio::test]
async fn create_training_plan_rejects_variant_outside_submitted_exercise() {
    let repository = FakeTrainingPlanRepository::new(vec![], None);
    assert!(matches!(
        create_training_plan(
            &repository,
            "user-id",
            save_request(definition(vec!["variant-id"])),
        )
        .await,
        Err(TrainingPlanServiceError::Validation(_))
    ));
}

// @verifies REQ-0376
#[test]
fn structural_exercise_changes_produce_a_new_version() {
    let current = TrainingPlanDefinition {
        name: "Plan".into(),
        exercises: vec![
            TrainingPlanExerciseDefinition {
                exercise_id: "first-exercise".into(),
                allowed_variant_ids: vec!["first-variant".into()],
            },
            TrainingPlanExerciseDefinition {
                exercise_id: "second-exercise".into(),
                allowed_variant_ids: vec!["second-variant".into()],
            },
        ],
    };
    let reordered = TrainingPlanDefinition {
        name: "Plan".into(),
        exercises: vec![current.exercises[1].clone(), current.exercises[0].clone()],
    };
    assert!(!is_version_producing_change(&current, &current));
    assert!(is_version_producing_change(&current, &reordered));
    assert!(!is_version_producing_change(
        &definition(vec!["existing"]),
        &definition(vec!["existing", "added"])
    ));
    assert!(!is_version_producing_change(
        &definition(vec!["existing"]),
        &TrainingPlanDefinition {
            name: "Renamed".into(),
            ..definition(vec!["existing"])
        }
    ));
    assert!(is_version_producing_change(
        &definition(vec!["existing"]),
        &definition(vec![])
    ));
    assert!(is_version_producing_change(
        &definition(vec!["existing"]),
        &TrainingPlanDefinition {
            name: "Plan".into(),
            exercises: vec![TrainingPlanExerciseDefinition {
                exercise_id: "other-exercise".into(),
                allowed_variant_ids: vec!["existing".into()]
            }],
        }
    ));
}

// @verifies REQ-0377
#[tokio::test]
async fn save_impact_uses_the_backend_version_policy_for_preview_and_persisted_saves() {
    let current = definition(vec!["existing"]);
    let repository = FakeTrainingPlanRepository::for_save(current.clone());

    let additive = assess_training_plan_save(
        &repository,
        "plan-id",
        "user-id",
        &definition(vec!["existing", "added"]),
    )
    .await
    .expect("additive definition should be assessable");
    let removal = assess_training_plan_save(
        &repository,
        "plan-id",
        "user-id",
        &TrainingPlanDefinition {
            name: "Plan".into(),
            exercises: vec![],
        },
    )
    .await
    .expect("removal definition should be assessable");

    assert!(!additive.creates_new_version);
    assert!(removal.creates_new_version);
    assert_eq!(
        removal.creates_new_version,
        is_version_producing_change(
            &current,
            &TrainingPlanDefinition {
                name: "Plan".into(),
                exercises: vec![],
            },
        )
    );
}

fn plan_definition(name: &str, exercises: Vec<(&str, Vec<&str>)>) -> TrainingPlanDefinition {
    TrainingPlanDefinition {
        name: name.into(),
        exercises: exercises
            .into_iter()
            .map(|(exercise_id, variants)| TrainingPlanExerciseDefinition {
                exercise_id: exercise_id.into(),
                allowed_variant_ids: variants.into_iter().map(str::to_owned).collect(),
            })
            .collect(),
    }
}

fn validation_message<T: std::fmt::Debug>(result: Result<T, TrainingPlanServiceError>) -> String {
    match result {
        Err(TrainingPlanServiceError::Validation(message)) => message,
        other => panic!("expected a validation error, got {other:?}"),
    }
}

fn values(
    rep_min: Option<i32>,
    rep_max: Option<i32>,
    target_sets: Option<i32>,
) -> TrainingPlanGuidanceValues {
    TrainingPlanGuidanceValues {
        rep_min,
        rep_max,
        target_sets,
    }
}

fn guidance_for(exercise_id: &str, defaults: TrainingPlanGuidanceValues) -> TrainingPlanGuidance {
    TrainingPlanGuidance {
        exercises: vec![TrainingPlanExerciseGuidance {
            set_drop_percent: None,
            exercise_id: exercise_id.into(),
            defaults,
            variant_overrides: vec![],
        }],
    }
}

// @verifies REQ-0370
#[tokio::test]
async fn blank_plan_names_are_rejected_without_persisting() {
    let repository = FakeTrainingPlanRepository::for_save(definition(vec!["variant-id"]));

    let message = validation_message(
        create_training_plan(
            &repository,
            "user-id",
            save_request(plan_definition(
                "   ",
                vec![("exercise-id", vec!["variant-id"])],
            )),
        )
        .await,
    );

    assert_eq!(message, "name is required");
    assert_eq!(repository.calls(), Vec::<String>::new());
}

// @verifies REQ-0371
#[tokio::test]
async fn plan_exercises_must_be_unique_and_non_blank() {
    let repository = FakeTrainingPlanRepository::for_save(definition(vec!["variant-id"]));

    for exercises in [
        vec![
            ("exercise-id", vec!["first"]),
            ("exercise-id", vec!["second"]),
        ],
        vec![(" ", vec!["first"])],
    ] {
        let message = validation_message(
            create_training_plan(
                &repository,
                "user-id",
                save_request(plan_definition("Plan", exercises)),
            )
            .await,
        );
        assert_eq!(message, "each submitted exercise must be unique");
    }
    assert_eq!(repository.calls(), Vec::<String>::new());
}

// @verifies REQ-0373
#[tokio::test]
async fn variants_must_be_unique_across_the_whole_plan() {
    let repository = FakeTrainingPlanRepository::for_save(definition(vec!["variant-id"]));

    for exercises in [
        vec![
            ("first-exercise", vec!["shared"]),
            ("second-exercise", vec!["shared"]),
        ],
        vec![("first-exercise", vec![" "])],
    ] {
        let message = validation_message(
            create_training_plan(
                &repository,
                "user-id",
                save_request(plan_definition("Plan", exercises)),
            )
            .await,
        );
        assert_eq!(message, "submitted variant identifiers must be unique");
    }
    assert_eq!(repository.calls(), Vec::<String>::new());
}

// @verifies REQ-0374
#[tokio::test]
async fn definitions_with_foreign_or_mismatched_variants_persist_nothing() {
    let repository = FakeTrainingPlanRepository::new(vec![], None);

    let message = validation_message(
        create_training_plan(
            &repository,
            "user-id",
            save_request(definition(vec!["variant-id"])),
        )
        .await,
    );

    assert_eq!(
        message,
        "each allowed variant must belong to its submitted exercise"
    );
    assert_eq!(repository.calls(), Vec::<String>::new());
}

// @verifies REQ-0375
#[tokio::test]
async fn invalid_guidance_is_rejected_before_anything_is_persisted() {
    let repository = FakeTrainingPlanRepository::for_save(definition(vec!["variant-id"]));

    let mut duplicate = guidance_for("exercise-id", values(None, None, None));
    duplicate.exercises.push(duplicate.exercises[0].clone());
    let mut repeated_variant = guidance_for("exercise-id", values(None, None, None));
    let override_ = TrainingPlanExerciseVariantGuidanceOverride {
        variant_id: "variant-id".into(),
        guidance: values(None, None, None),
    };
    repeated_variant.exercises[0].variant_overrides = vec![override_.clone(), override_];
    for invalid in [
        guidance_for("exercise-id", values(Some(0), None, None)),
        guidance_for("exercise-id", values(None, None, Some(-1))),
        guidance_for("exercise-id", values(Some(10), Some(5), None)),
        guidance_for(" ", values(None, None, None)),
        duplicate,
        repeated_variant,
    ] {
        let mut request = save_request(definition(vec!["variant-id"]));
        request.guidance = Some(invalid);
        assert!(matches!(
            create_training_plan(&repository, "user-id", request.clone()).await,
            Err(TrainingPlanServiceError::Validation(_))
        ));
        assert!(matches!(
            save_training_plan(&repository, "plan-id", "user-id", request).await,
            Err(TrainingPlanServiceError::Validation(_))
        ));
    }
    assert_eq!(repository.calls(), Vec::<String>::new());
}

// @verifies REQ-0377
#[tokio::test]
async fn save_impact_for_a_missing_plan_is_not_found() {
    let repository = FakeTrainingPlanRepository {
        definition_valid: true,
        ..FakeTrainingPlanRepository::new(vec![], None)
    };

    assert!(matches!(
        assess_training_plan_save(&repository, "plan-id", "user-id", &definition(vec!["variant-id"])).await,
        Err(TrainingPlanServiceError::NotFound(message)) if message == "Training plan not found"
    ));
    assert!(matches!(
        assess_training_plan_save(
            &repository,
            "plan-id",
            "user-id",
            &plan_definition(" ", vec![("exercise-id", vec!["variant-id"])]),
        )
        .await,
        Err(TrainingPlanServiceError::Validation(_))
    ));
}

// @verifies REQ-0378
#[tokio::test]
async fn save_passes_the_decided_version_flag_to_persistence() {
    let repository = FakeTrainingPlanRepository::for_save(definition(vec!["existing"]));

    save_training_plan(
        &repository,
        "plan-id",
        "user-id",
        save_request(definition(vec!["existing", "added"])),
    )
    .await
    .expect("additive save should succeed");
    save_training_plan(
        &repository,
        "plan-id",
        "user-id",
        save_request(plan_definition("Plan", vec![])),
    )
    .await
    .expect("removal save should succeed");

    assert_eq!(
        repository.calls(),
        vec!["save:plan-id:false", "save:plan-id:true"]
    );

    let missing = FakeTrainingPlanRepository {
        definition_valid: true,
        ..FakeTrainingPlanRepository::new(vec![], None)
    };
    assert!(matches!(
        save_training_plan(
            &missing,
            "plan-id",
            "user-id",
            save_request(definition(vec!["existing"]))
        )
        .await,
        Err(TrainingPlanServiceError::NotFound(_))
    ));
    assert_eq!(missing.calls(), Vec::<String>::new());
}

// @verifies REQ-0379
#[tokio::test]
async fn guidance_is_stored_after_the_definition_and_only_when_submitted() {
    let repository = FakeTrainingPlanRepository::for_save(definition(vec!["existing"]));
    let guidance = guidance_for("exercise-id", values(Some(8), Some(12), Some(3)));

    let mut create = save_request(definition(vec!["existing"]));
    create.guidance = Some(guidance.clone());
    create_training_plan(&repository, "user-id", create)
        .await
        .expect("create with guidance should succeed");
    let mut save = save_request(definition(vec!["existing"]));
    save.guidance = Some(guidance);
    save_training_plan(&repository, "plan-id", "user-id", save)
        .await
        .expect("save with guidance should succeed");
    assert_eq!(
        repository.calls(),
        vec![
            "create",
            "guidance:new-plan",
            "save:plan-id:false",
            "guidance:plan-id"
        ]
    );

    let without = FakeTrainingPlanRepository::for_save(definition(vec!["existing"]));
    create_training_plan(
        &without,
        "user-id",
        save_request(definition(vec!["existing"])),
    )
    .await
    .expect("create without guidance should succeed");
    save_training_plan(
        &without,
        "plan-id",
        "user-id",
        save_request(definition(vec!["existing"])),
    )
    .await
    .expect("save without guidance should succeed");
    assert_eq!(without.calls(), vec!["create", "save:plan-id:false"]);
}

// @verifies REQ-0380
#[tokio::test]
async fn replacing_overrides_requires_the_observed_override_count() {
    let repository = FakeTrainingPlanRepository {
        override_count: 2,
        ..FakeTrainingPlanRepository::for_save(definition(vec!["existing"]))
    };
    let guidance = guidance_for("exercise-id", values(Some(8), Some(12), Some(3)));
    let request = |count| TrainingPlanSaveRequest {
        definition: definition(vec!["existing"]),
        guidance: Some(guidance.clone()),
        replace_existing_variant_override_count: count,
    };

    for submitted in [None, Some(1), Some(3)] {
        let message = validation_message(
            save_training_plan(&repository, "plan-id", "user-id", request(submitted)).await,
        );
        assert_eq!(
            message,
            "replace_existing_variant_override_count must equal the 2 existing variant overrides"
        );
    }
    assert_eq!(repository.calls(), Vec::<String>::new());

    save_training_plan(&repository, "plan-id", "user-id", request(Some(2)))
        .await
        .expect("matching count should be accepted");
    assert_eq!(
        repository.calls(),
        vec!["save:plan-id:false", "guidance:plan-id"]
    );

    let none_stored = FakeTrainingPlanRepository::for_save(definition(vec!["existing"]));
    save_training_plan(&none_stored, "plan-id", "user-id", request(None))
        .await
        .expect("no stored overrides need no confirmation");
}

fn detail_with(selected_gym_id: Option<&str>) -> TrainingPlanDetail {
    TrainingPlanDetail {
        id: "visible-plan".to_owned(),
        name: "Plan".to_owned(),
        selected_version_number: 1,
        versions: vec![TrainingPlanVersionSummary {
            version_number: 1,
            is_current: true,
        }],
        selected_gym_id: selected_gym_id.map(str::to_owned),
        is_executable: None,
        execution_status: None,
        execution_summary: None,
        exercises: vec![],
    }
}

// @verifies REQ-0381
#[tokio::test]
async fn unknown_plan_versions_are_reported_as_version_not_found() {
    let repository = FakeTrainingPlanRepository::new(vec![summary("visible-plan")], None);

    assert!(matches!(
        get_training_plan(&repository, "visible-plan", Some(9), None, "user-id").await,
        Err(TrainingPlanServiceError::NotFound(message)) if message == "Training plan version not found"
    ));
}

// @verifies REQ-0382
#[tokio::test]
async fn selected_gyms_must_exist_and_blank_gym_ids_mean_no_gym() {
    let repository = FakeTrainingPlanRepository::new(
        vec![summary("visible-plan")],
        Some(detail_with(Some("visible-gym"))),
    );

    assert!(matches!(
        get_training_plan(&repository, "visible-plan", None, Some("unknown-gym"), "user-id").await,
        Err(TrainingPlanServiceError::NotFound(message)) if message == "Gym not found"
    ));
    get_training_plan(
        &repository,
        "visible-plan",
        None,
        Some("visible-gym"),
        "user-id",
    )
    .await
    .expect("an existing gym should be accepted");
    get_training_plan(&repository, "visible-plan", None, Some("   "), "user-id")
        .await
        .expect("a blank gym id should be treated as no gym");
}

fn station(id: &str) -> GymStationOption {
    GymStationOption {
        station_id: id.to_owned(),
        station_name: id.to_owned(),
        station_profile_loads_kg: vec![10.0],
    }
}

fn variant_detail(
    id: &str,
    requires_station: bool,
    stations: &[&str],
) -> TrainingPlanExerciseVariantDetail {
    TrainingPlanExerciseVariantDetail {
        id: id.to_owned(),
        training_plan_exercise_id: "plan-exercise".to_owned(),
        variant_id: id.to_owned(),
        variant_name: id.to_owned(),
        requires_station,
        rep_min: None,
        rep_max: None,
        target_sets: None,
        repetition_kind: "REPS".to_owned(),
        load_input_mode: "TOTAL".to_owned(),
        set_tracking_mode: "BILATERAL".to_owned(),
        availability: None,
        compatible_stations: stations.iter().map(|id| station(id)).collect(),
        guidance_override: None,
        effective_guidance: TrainingPlanGuidanceValues::default(),
    }
}

fn exercise_detail(
    id: &str,
    configured_variant_count: i32,
    variants: Vec<TrainingPlanExerciseVariantDetail>,
) -> TrainingPlanDetailExercise {
    TrainingPlanDetailExercise {
        id: id.to_owned(),
        exercise_id: id.to_owned(),
        exercise_name: id.to_owned(),
        position: 1,
        configured_variant_count,
        executable_variant_count: None,
        execution_status: None,
        default_guidance: TrainingPlanGuidanceValues::default(),
        set_drop_percent: None,
        variants,
    }
}

fn plan_with(exercises: Vec<TrainingPlanDetailExercise>) -> TrainingPlanDetail {
    TrainingPlanDetail {
        exercises,
        ..detail_with(Some("gym-id"))
    }
}

// @verifies REQ-0383
#[test]
fn execution_metadata_needs_the_current_version_and_a_selected_gym() {
    let exercises = || {
        vec![exercise_detail(
            "e1",
            1,
            vec![variant_detail("v1", true, &["s1"])],
        )]
    };

    let mut historical = plan_with(exercises());
    historical.versions = vec![
        TrainingPlanVersionSummary {
            version_number: 1,
            is_current: false,
        },
        TrainingPlanVersionSummary {
            version_number: 2,
            is_current: true,
        },
    ];
    let mut without_gym = plan_with(exercises());
    without_gym.selected_gym_id = None;

    for plan in [historical, without_gym] {
        let plan = apply_training_plan_execution_metadata(plan);
        assert_eq!(plan.is_executable, None);
        assert_eq!(plan.execution_status, None);
        assert_eq!(plan.execution_summary, None);
        assert_eq!(plan.exercises[0].executable_variant_count, None);
        assert_eq!(plan.exercises[0].execution_status, None);
        assert_eq!(plan.exercises[0].variants[0].availability, None);
        assert_eq!(
            plan.exercises[0].variants[0].compatible_stations,
            Vec::new()
        );
    }
}

// @verifies REQ-0384
#[test]
fn variant_availability_follows_station_compatibility() {
    let plan = apply_training_plan_execution_metadata(plan_with(vec![exercise_detail(
        "e1",
        3,
        vec![
            variant_detail("stationless", false, &["ignored"]),
            variant_detail("with-station", true, &["s1"]),
            variant_detail("without-station", true, &[]),
        ],
    )]));
    let variants = &plan.exercises[0].variants;

    assert_eq!(
        variants[0].availability,
        Some(TrainingPlanVariantAvailability::Available)
    );
    assert_eq!(variants[0].compatible_stations, Vec::new());
    assert_eq!(
        variants[1].availability,
        Some(TrainingPlanVariantAvailability::Available)
    );
    assert_eq!(variants[1].compatible_stations.len(), 1);
    assert_eq!(
        variants[2].availability,
        Some(TrainingPlanVariantAvailability::NotAvailable)
    );
    assert_eq!(variants[2].compatible_stations, Vec::new());
}

// @verifies REQ-0385
#[test]
fn exercise_status_is_green_yellow_or_red() {
    let plan = apply_training_plan_execution_metadata(plan_with(vec![
        exercise_detail(
            "all",
            2,
            vec![
                variant_detail("a", false, &[]),
                variant_detail("b", true, &["s1"]),
            ],
        ),
        exercise_detail(
            "some",
            2,
            vec![
                variant_detail("c", false, &[]),
                variant_detail("d", true, &[]),
            ],
        ),
        exercise_detail("none", 1, vec![variant_detail("e", true, &[])]),
        exercise_detail("unconfigured", 0, vec![]),
    ]));
    let statuses: Vec<_> = plan
        .exercises
        .iter()
        .map(|exercise| exercise.execution_status)
        .collect();
    let counts: Vec<_> = plan
        .exercises
        .iter()
        .map(|exercise| exercise.executable_variant_count)
        .collect();

    assert_eq!(
        statuses,
        vec![
            Some(TrainingPlanExecutionStatus::Green),
            Some(TrainingPlanExecutionStatus::Yellow),
            Some(TrainingPlanExecutionStatus::Red),
            Some(TrainingPlanExecutionStatus::Red),
        ]
    );
    assert_eq!(counts, vec![Some(2), Some(1), Some(0), Some(0)]);
}

// @verifies REQ-0386
#[test]
fn a_plan_is_executable_only_when_every_exercise_has_an_executable_variant() {
    let executable = |id: &str| exercise_detail(id, 1, vec![variant_detail(id, false, &[])]);
    let blocked = |id: &str| exercise_detail(id, 1, vec![variant_detail(id, true, &[])]);

    let green =
        apply_training_plan_execution_metadata(plan_with(vec![executable("a"), executable("b")]));
    assert_eq!(green.is_executable, Some(true));
    assert_eq!(
        green.execution_status,
        Some(TrainingPlanExecutionStatus::Green)
    );
    assert_eq!(
        green.execution_summary.as_deref(),
        Some("All 2 exercises have at least one executable variant.")
    );

    let single = apply_training_plan_execution_metadata(plan_with(vec![executable("a")]));
    assert_eq!(
        single.execution_summary.as_deref(),
        Some("All 1 exercise has at least one executable variant.")
    );

    let red =
        apply_training_plan_execution_metadata(plan_with(vec![executable("a"), blocked("b")]));
    assert_eq!(red.is_executable, Some(false));
    assert_eq!(red.execution_status, Some(TrainingPlanExecutionStatus::Red));
    assert_eq!(
        red.execution_summary.as_deref(),
        Some("1 of 2 exercises has no executable variant.")
    );

    let empty = apply_training_plan_execution_metadata(plan_with(vec![]));
    assert_eq!(empty.is_executable, Some(false));
    assert_eq!(
        empty.execution_status,
        Some(TrainingPlanExecutionStatus::Red)
    );
}

// @verifies REQ-0387
#[test]
fn live_guidance_overlays_defaults_and_variant_overrides() {
    let plan = plan_with(vec![
        exercise_detail(
            "e1",
            2,
            vec![
                variant_detail("v1", false, &[]),
                variant_detail("v2", false, &[]),
            ],
        ),
        exercise_detail("e2", 1, vec![variant_detail("v3", false, &[])]),
    ]);
    let mut guidance = guidance_for("e1", values(Some(8), Some(12), Some(3)));
    guidance.exercises[0].variant_overrides = vec![TrainingPlanExerciseVariantGuidanceOverride {
        variant_id: "v2".into(),
        guidance: values(Some(6), Some(10), Some(4)),
    }];

    let plan = apply_live_guidance(plan, &guidance);
    let first = &plan.exercises[0];

    assert_eq!(first.default_guidance, values(Some(8), Some(12), Some(3)));
    assert_eq!(first.variants[0].guidance_override, None);
    assert_eq!(
        first.variants[0].effective_guidance,
        values(Some(8), Some(12), Some(3))
    );
    assert_eq!(first.variants[0].rep_min, Some(8));
    assert_eq!(first.variants[0].rep_max, Some(12));
    assert_eq!(first.variants[0].target_sets, Some(3));
    assert_eq!(
        first.variants[1].guidance_override,
        Some(values(Some(6), Some(10), Some(4)))
    );
    assert_eq!(
        first.variants[1].effective_guidance,
        values(Some(6), Some(10), Some(4))
    );
    assert_eq!(first.variants[1].rep_min, Some(6));
    assert_eq!(first.variants[1].target_sets, Some(4));
    assert_eq!(
        plan.exercises[1].default_guidance,
        TrainingPlanGuidanceValues::default()
    );
    assert_eq!(plan.exercises[1].variants[0].target_sets, None);
}

// @verifies REQ-0388
#[tokio::test]
async fn blank_active_workout_ids_select_the_latest_plan_version() {
    let repository = FakeTrainingPlanRepository::new(vec![summary("visible-plan")], None);

    for active_workout_id in [None, Some("   ")] {
        list_training_plan_exercise_variants(
            &repository,
            "visible-plan",
            "gym-id",
            active_workout_id,
            "user-id",
        )
        .await
        .expect("latest options should load");
    }

    assert_eq!(repository.latest_options_calls.load(Ordering::SeqCst), 2);
    assert_eq!(
        repository
            .active_workout_options_calls
            .load(Ordering::SeqCst),
        0
    );
}
