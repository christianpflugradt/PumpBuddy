mod test_runtime {
    pub use crate::test_runtime::{
        TESTCONTAINERS_POSTGRES_IMAGE_NAME, TESTCONTAINERS_POSTGRES_IMAGE_TAG,
    };
}

mod persistence {
    pub use crate::persistence::migrate;
}

#[path = "test_support/postgres.rs"]
mod postgres;

pub use postgres::{
    TestDatabase, TestDatabaseError, connect_with_retry, initialize_test_schema,
    initialize_test_seed, reset_test_database, test_db_lock,
};

pub async fn resolve_test_database_url() -> String {
    match postgres::ensure_testcontainer_database_url().await {
        Ok(url) => url,
        Err(err) => panic!(
            "PostgreSQL-backed tests require a usable Docker runtime for Testcontainers; external database URLs are not supported: {err}"
        ),
    }
}
