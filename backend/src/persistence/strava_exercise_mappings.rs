use sqlx::Row;

use super::{DomainRepository, PersistenceError};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StravaVariantMappingRecord {
    pub id: String,
    pub name: String,
    pub status: String,
    pub manual_type: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StravaExerciseMappingRecord {
    pub id: String,
    pub name: String,
    pub status: String,
    pub manual_type: Option<String>,
    pub variants: Vec<StravaVariantMappingRecord>,
}

pub trait StravaExerciseMappingRepository {
    /// Every exercise of the user with its variants and the stored manual types.
    fn list_strava_exercise_mappings(
        &self,
        user_id: &str,
    ) -> impl std::future::Future<
        Output = Result<Vec<StravaExerciseMappingRecord>, PersistenceError>,
    > + Send;

    /// Returns `false` when the exercise does not exist for the user.
    fn set_strava_exercise_mapping(
        &self,
        user_id: &str,
        exercise_id: &str,
        exercise_type: &str,
    ) -> impl std::future::Future<Output = Result<bool, PersistenceError>> + Send;

    /// Returns `false` when the variant does not exist for the user.
    fn set_strava_variant_mapping(
        &self,
        user_id: &str,
        variant_id: &str,
        exercise_type: &str,
    ) -> impl std::future::Future<Output = Result<bool, PersistenceError>> + Send;

    fn delete_strava_exercise_mapping(
        &self,
        user_id: &str,
        exercise_id: &str,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;

    fn delete_strava_variant_mapping(
        &self,
        user_id: &str,
        variant_id: &str,
    ) -> impl std::future::Future<Output = Result<(), PersistenceError>> + Send;
}

impl StravaExerciseMappingRepository for DomainRepository {
    async fn list_strava_exercise_mappings(
        &self,
        user_id: &str,
    ) -> Result<Vec<StravaExerciseMappingRecord>, PersistenceError> {
        let exercises = sqlx::query(
            "SELECT e.id::text AS id, e.name, e.status, m.exercise_type AS manual_type
             FROM exercises e
             LEFT JOIN strava_exercise_mappings m
               ON m.exercise_id = e.id AND m.user_id = e.user_id
             WHERE e.user_id = $1::uuid
             ORDER BY lower(e.name), e.name, e.id",
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;
        let variants = sqlx::query(
            "SELECT v.id::text AS id, v.exercise_id::text AS exercise_id, v.name, v.status,
                    m.exercise_type AS manual_type
             FROM exercise_variants v
             LEFT JOIN strava_exercise_mappings m
               ON m.exercise_variant_id = v.id AND m.user_id = v.user_id
             WHERE v.user_id = $1::uuid
             ORDER BY lower(v.name), v.name, v.id",
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;

        Ok(exercises
            .iter()
            .map(|exercise| {
                let id: String = exercise.get("id");
                let variants = variants
                    .iter()
                    .filter(|variant| variant.get::<String, _>("exercise_id") == id)
                    .map(|variant| StravaVariantMappingRecord {
                        id: variant.get("id"),
                        name: variant.get("name"),
                        status: variant.get("status"),
                        manual_type: variant.get("manual_type"),
                    })
                    .collect();
                StravaExerciseMappingRecord {
                    id,
                    name: exercise.get("name"),
                    status: exercise.get("status"),
                    manual_type: exercise.get("manual_type"),
                    variants,
                }
            })
            .collect())
    }

    async fn set_strava_exercise_mapping(
        &self,
        user_id: &str,
        exercise_id: &str,
        exercise_type: &str,
    ) -> Result<bool, PersistenceError> {
        let result = sqlx::query(
            "INSERT INTO strava_exercise_mappings (user_id, exercise_id, exercise_type)
             SELECT user_id, id, $3 FROM exercises WHERE id = $2::uuid AND user_id = $1::uuid
             ON CONFLICT (user_id, exercise_id)
             DO UPDATE SET exercise_type = EXCLUDED.exercise_type",
        )
        .bind(user_id)
        .bind(exercise_id)
        .bind(exercise_type)
        .execute(&self.pool)
        .await?;
        Ok(result.rows_affected() > 0)
    }

    async fn set_strava_variant_mapping(
        &self,
        user_id: &str,
        variant_id: &str,
        exercise_type: &str,
    ) -> Result<bool, PersistenceError> {
        let result = sqlx::query(
            "INSERT INTO strava_exercise_mappings (user_id, exercise_variant_id, exercise_type)
             SELECT user_id, id, $3 FROM exercise_variants
             WHERE id = $2::uuid AND user_id = $1::uuid
             ON CONFLICT (user_id, exercise_variant_id)
             DO UPDATE SET exercise_type = EXCLUDED.exercise_type",
        )
        .bind(user_id)
        .bind(variant_id)
        .bind(exercise_type)
        .execute(&self.pool)
        .await?;
        Ok(result.rows_affected() > 0)
    }

    async fn delete_strava_exercise_mapping(
        &self,
        user_id: &str,
        exercise_id: &str,
    ) -> Result<(), PersistenceError> {
        sqlx::query(
            "DELETE FROM strava_exercise_mappings
             WHERE user_id = $1::uuid AND exercise_id = $2::uuid",
        )
        .bind(user_id)
        .bind(exercise_id)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn delete_strava_variant_mapping(
        &self,
        user_id: &str,
        variant_id: &str,
    ) -> Result<(), PersistenceError> {
        sqlx::query(
            "DELETE FROM strava_exercise_mappings
             WHERE user_id = $1::uuid AND exercise_variant_id = $2::uuid",
        )
        .bind(user_id)
        .bind(variant_id)
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}
