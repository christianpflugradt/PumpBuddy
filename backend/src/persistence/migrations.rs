use super::DomainRepository;
use sqlx::{PgPool, migrate::Migrator};
use std::collections::HashSet;

pub static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppliedMigration {
    pub version: i64,
    pub description: String,
}

pub async fn migrate(pool: &PgPool) -> Result<Vec<AppliedMigration>, sqlx::migrate::MigrateError> {
    let applied_before = applied_versions(pool).await?;
    MIGRATOR.run(pool).await?;
    Ok(MIGRATOR
        .iter()
        .filter(|migration| !applied_before.contains(&migration.version))
        .map(|migration| AppliedMigration {
            version: migration.version,
            description: migration.description.to_string(),
        })
        .collect())
}

async fn applied_versions(pool: &PgPool) -> Result<HashSet<i64>, sqlx::Error> {
    let table_exists: bool =
        sqlx::query_scalar("SELECT to_regclass('_sqlx_migrations') IS NOT NULL")
            .fetch_one(pool)
            .await?;
    if !table_exists {
        return Ok(HashSet::new());
    }
    let versions: Vec<i64> =
        sqlx::query_scalar("SELECT version FROM _sqlx_migrations WHERE success")
            .fetch_all(pool)
            .await?;
    Ok(versions.into_iter().collect())
}

impl DomainRepository {
    pub async fn schema_is_current(&self) -> bool {
        match applied_versions(&self.pool).await {
            Ok(applied) => MIGRATOR
                .iter()
                .all(|migration| applied.contains(&migration.version)),
            Err(_) => false,
        }
    }
}
