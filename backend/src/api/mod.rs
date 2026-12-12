mod auth;
pub(crate) mod boundary;
pub(crate) mod error;
mod handlers;
mod middleware;
pub(crate) mod models;
mod ready;
mod router;
mod session;
mod strava;
mod strava_exercise_mappings;

use crate::persistence::DomainRepository;

pub use error::{ApiError, map_persistence_error};
pub use router::{app_router, app_router_with_strava};

#[derive(Clone)]
pub struct AppState {
    pub repository: DomainRepository,
}

pub fn print_help() {
    println!("PumpBuddy backend");
    println!();
    println!("Environment variables:");
    println!("  BACKEND_HOST  Host interface to bind (default: 0.0.0.0)");
    println!("  BACKEND_PORT  TCP port to bind (default: 8080)");
    println!("  DATABASE_URL  PostgreSQL connection string (required)");
    println!("  STRAVA_ENCRYPTION_KEY");
    println!(
        "                Base64 of 32 random bytes; enables the Strava integration (optional)"
    );
    println!();
    println!("Usage:");
    println!("  pumpbuddy-backend          Serve the HTTP API (never changes the schema)");
    println!("  pumpbuddy-backend migrate  Apply pending database migrations and exit");
    println!("  pumpbuddy-backend --help");
}
