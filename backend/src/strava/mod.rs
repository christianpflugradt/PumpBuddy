mod client;
mod crypto;
mod description;

pub use client::{
    ActivityError, Athlete, BoxFuture, ClientCredentials, HttpStravaClient, NewActivity,
    StravaClient, StravaClientError, TokenGrant, authorize_url,
};
pub use crypto::{CryptoError, StravaCipher};
pub use description::{
    ExerciseDigest, SetDigest, SetSide, WorkoutDigest, activity_name, describe_workout,
};

/// Everything the application layer needs to talk to Strava. Built from the
/// environment at startup; `None` in [`StravaRuntime`] means the feature is off.
#[derive(Clone)]
pub struct StravaRuntime {
    enabled: Option<Enabled>,
}

#[derive(Clone)]
struct Enabled {
    cipher: StravaCipher,
    client: std::sync::Arc<dyn StravaClient>,
}

impl StravaRuntime {
    #[must_use]
    pub fn disabled() -> Self {
        Self { enabled: None }
    }

    #[must_use]
    pub fn enabled(cipher: StravaCipher, client: std::sync::Arc<dyn StravaClient>) -> Self {
        Self {
            enabled: Some(Enabled { cipher, client }),
        }
    }

    #[must_use]
    pub fn cipher(&self) -> Option<&StravaCipher> {
        self.enabled.as_ref().map(|enabled| &enabled.cipher)
    }

    #[must_use]
    pub fn client(&self) -> Option<&dyn StravaClient> {
        self.enabled.as_ref().map(|enabled| &*enabled.client)
    }
}
