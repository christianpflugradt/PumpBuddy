use super::*;

fn plan_definition(
    exercises: Vec<(&str, Vec<&str>)>,
) -> pumpbuddy_backend::domain::TrainingPlanDefinition {
    pumpbuddy_backend::domain::TrainingPlanDefinition {
        name: "Mutable Plan".to_owned(),
        exercises: exercises
            .into_iter()
            .map(|(exercise_id, variants)| {
                pumpbuddy_backend::domain::TrainingPlanExerciseDefinition {
                    exercise_id: exercise_id.to_owned(),
                    allowed_variant_ids: variants.into_iter().map(str::to_owned).collect(),
                }
            })
            .collect(),
    }
}

// @verifies REQ-0423, REQ-0424, REQ-0426, REQ-0376
// @verifies REQ-1201
#[tokio::test]
async fn training_plan_guidance_is_live_sparse_and_excluded_from_versions() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    let initial = plan_definition(vec![(
        "10000000-0000-0000-0000-000000000003",
        vec![
            "20000000-0000-0000-0000-000000000003",
            "20000000-0000-0000-0000-000000000017",
        ],
    )]);
    let created = repository
        .create_training_plan_for_user(DEV_USER_ID, &initial)
        .await
        .expect("initial plan should persist");
    assert_eq!(created.version_number, 1);

    let guidance = pumpbuddy_backend::domain::TrainingPlanGuidance {
        exercises: vec![pumpbuddy_backend::domain::TrainingPlanExerciseGuidance {
            set_drop_percent: Some(Some(30)),
            exercise_id: "10000000-0000-0000-0000-000000000003".to_owned(),
            defaults: pumpbuddy_backend::domain::TrainingPlanGuidanceValues {
                rep_min: Some(8),
                rep_max: Some(12),
                target_sets: Some(3),
            },
            variant_overrides: vec![
                pumpbuddy_backend::domain::TrainingPlanExerciseVariantGuidanceOverride {
                    variant_id: "20000000-0000-0000-0000-000000000017".to_owned(),
                    guidance: pumpbuddy_backend::domain::TrainingPlanGuidanceValues::default(),
                },
            ],
        }],
    };
    repository
        .replace_training_plan_guidance_for_user(&created.training_plan_id, DEV_USER_ID, &guidance)
        .await
        .expect("live guidance should persist");
    assert_eq!(
        repository
            .fetch_training_plan_guidance_for_user(&created.training_plan_id, DEV_USER_ID)
            .await
            .expect("guidance read should succeed"),
        Some(guidance.clone())
    );

    let structural = plan_definition(vec![
        (
            "10000000-0000-0000-0000-000000000003",
            vec![
                "20000000-0000-0000-0000-000000000003",
                "20000000-0000-0000-0000-000000000017",
            ],
        ),
        (
            "10000000-0000-0000-0000-000000000004",
            vec!["20000000-0000-0000-0000-000000000004"],
        ),
    ]);
    let saved = repository
        .save_training_plan_for_user(&created.training_plan_id, DEV_USER_ID, &structural, true)
        .await
        .expect("structural save should create a version");
    assert_eq!(saved.version_number, 2);
    assert!(saved.created_new_version);

    assert_eq!(
        repository
            .fetch_training_plan_guidance_for_user(&created.training_plan_id, DEV_USER_ID)
            .await
            .expect("guidance read should succeed"),
        Some(guidance.clone())
    );

    let inherited = pumpbuddy_backend::domain::TrainingPlanGuidance {
        exercises: vec![pumpbuddy_backend::domain::TrainingPlanExerciseGuidance {
            set_drop_percent: None,
            exercise_id: "10000000-0000-0000-0000-000000000003".to_owned(),
            defaults: guidance.exercises[0].defaults.clone(),
            variant_overrides: vec![
                pumpbuddy_backend::domain::TrainingPlanExerciseVariantGuidanceOverride {
                    variant_id: "20000000-0000-0000-0000-000000000017".to_owned(),
                    guidance: guidance.exercises[0].defaults.clone(),
                },
            ],
        }],
    };
    repository
        .replace_training_plan_guidance_for_user(&created.training_plan_id, DEV_USER_ID, &inherited)
        .await
        .expect("returning to inherited guidance should persist");
    let stored = repository
        .fetch_training_plan_guidance_for_user(&created.training_plan_id, DEV_USER_ID)
        .await
        .expect("guidance read should succeed")
        .expect("plan should exist");
    assert_eq!(
        stored.exercises[0].variant_overrides,
        [] as [pumpbuddy_backend::domain::TrainingPlanExerciseVariantGuidanceOverride; 0]
    );
    assert_eq!(stored.exercises[0].set_drop_percent, Some(Some(30)));
    let override_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM training_plan_exercise_variant_guidance_overrides
         WHERE training_plan_id = $1::uuid",
    )
    .bind(&created.training_plan_id)
    .fetch_one(&db.pool)
    .await
    .expect("override cleanup should be readable");
    assert_eq!(override_count, 0);

    let renamed_with_addition = pumpbuddy_backend::domain::TrainingPlanDefinition {
        name: "Renamed Plan".to_owned(),
        exercises: vec![
            pumpbuddy_backend::domain::TrainingPlanExerciseDefinition {
                exercise_id: "10000000-0000-0000-0000-000000000003".to_owned(),
                allowed_variant_ids: vec![
                    "20000000-0000-0000-0000-000000000003".to_owned(),
                    "20000000-0000-0000-0000-000000000017".to_owned(),
                ],
            },
            pumpbuddy_backend::domain::TrainingPlanExerciseDefinition {
                exercise_id: "10000000-0000-0000-0000-000000000004".to_owned(),
                allowed_variant_ids: vec!["20000000-0000-0000-0000-000000000004".to_owned()],
            },
        ],
    };
    let in_place = repository
        .save_training_plan_for_user(
            &created.training_plan_id,
            DEV_USER_ID,
            &renamed_with_addition,
            false,
        )
        .await
        .expect("rename and variant addition should update in place");
    assert_eq!(in_place.version_number, 2);
    assert!(!in_place.created_new_version);
    let version_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM training_plan_versions WHERE training_plan_id = $1::uuid",
    )
    .bind(&created.training_plan_id)
    .fetch_one(&db.pool)
    .await
    .expect("version count should be readable");
    assert_eq!(version_count, 2);

    let rejected = repository
        .save_training_plan_for_user(
            &created.training_plan_id,
            DEV_USER_ID,
            &plan_definition(vec![("10000000-0000-0000-0000-000000000003", vec![])]),
            false,
        )
        .await;
    assert!(matches!(rejected, Err(PersistenceError::Conflict(_))));
}

// @verifies REQ-0425
#[tokio::test]
async fn training_plan_guidance_rejects_invalid_values_before_persistence() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    let created = repository
        .create_training_plan_for_user(
            DEV_USER_ID,
            &plan_definition(vec![(
                "10000000-0000-0000-0000-000000000003",
                vec!["20000000-0000-0000-0000-000000000003"],
            )]),
        )
        .await
        .expect("plan should persist");

    for values in [
        pumpbuddy_backend::domain::TrainingPlanGuidanceValues {
            rep_min: Some(0),
            rep_max: Some(12),
            target_sets: Some(3),
        },
        pumpbuddy_backend::domain::TrainingPlanGuidanceValues {
            rep_min: Some(12),
            rep_max: Some(8),
            target_sets: Some(3),
        },
    ] {
        let invalid = pumpbuddy_backend::domain::TrainingPlanGuidance {
            exercises: vec![pumpbuddy_backend::domain::TrainingPlanExerciseGuidance {
                set_drop_percent: None,
                exercise_id: "10000000-0000-0000-0000-000000000003".to_owned(),
                defaults: values,
                variant_overrides: Vec::new(),
            }],
        };
        assert!(matches!(
            repository
                .replace_training_plan_guidance_for_user(
                    &created.training_plan_id,
                    DEV_USER_ID,
                    &invalid,
                )
                .await,
            Err(PersistenceError::Conflict(_))
        ));
    }
}

// @verifies REQ-0421
#[tokio::test]
async fn reordered_training_plan_save_creates_an_immutable_ordered_version() {
    let _guard = test_lock().lock().await;
    let db = TestDatabase::require().await;
    let repository = DomainRepository::new(db.pool.clone());
    let initial = plan_definition(vec![
        (
            "10000000-0000-0000-0000-000000000003",
            vec!["20000000-0000-0000-0000-000000000003"],
        ),
        (
            "10000000-0000-0000-0000-000000000004",
            vec!["20000000-0000-0000-0000-000000000004"],
        ),
    ]);
    let created = repository
        .create_training_plan_for_user(DEV_USER_ID, &initial)
        .await
        .expect("initial plan should persist");

    let reordered = plan_definition(vec![
        (
            "10000000-0000-0000-0000-000000000004",
            vec!["20000000-0000-0000-0000-000000000004"],
        ),
        (
            "10000000-0000-0000-0000-000000000003",
            vec!["20000000-0000-0000-0000-000000000003"],
        ),
    ]);
    let saved = repository
        .save_training_plan_for_user(&created.training_plan_id, DEV_USER_ID, &reordered, true)
        .await
        .expect("reordered save should create a version");
    assert_eq!(saved.version_number, 2);
    assert!(saved.created_new_version);

    let orders: Vec<(i32, Vec<String>)> = sqlx::query(
        "SELECT tpv.version_number, tpe.position, tpe.exercise_id::text AS exercise_id
         FROM training_plan_versions tpv
         JOIN training_plan_exercises tpe ON tpe.training_plan_version_id = tpv.id
         WHERE tpv.training_plan_id = $1::uuid
         ORDER BY tpv.version_number, tpe.position",
    )
    .bind(&created.training_plan_id)
    .fetch_all(&db.pool)
    .await
    .expect("version exercise order should be readable")
    .into_iter()
    .fold(Vec::new(), |mut versions, row| {
        let version_number = row.get::<i32, _>("version_number");
        let exercise_id = row.get::<String, _>("exercise_id");
        match versions.last_mut() {
            Some((current_version, exercise_ids)) if *current_version == version_number => {
                exercise_ids.push(exercise_id);
            }
            _ => versions.push((version_number, vec![exercise_id])),
        }
        versions
    });
    assert_eq!(
        orders,
        vec![
            (
                1,
                vec![
                    "10000000-0000-0000-0000-000000000003".to_owned(),
                    "10000000-0000-0000-0000-000000000004".to_owned(),
                ],
            ),
            (
                2,
                vec![
                    "10000000-0000-0000-0000-000000000004".to_owned(),
                    "10000000-0000-0000-0000-000000000003".to_owned(),
                ],
            ),
        ]
    );
}
