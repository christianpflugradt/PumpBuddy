mod client;
mod crypto;
mod description;
mod exercise_types;
mod upload;

pub use client::{
    ActivityError, Athlete, BoxFuture, ClientCredentials, HttpStravaClient, NewActivity, NewUpload,
    StravaClient, StravaClientError, TokenGrant, UploadProgress, UploadReceipt, authorize_url,
};
pub use crypto::{CryptoError, StravaCipher};
pub use description::{
    ExerciseDigest, SetDigest, SetSide, WorkoutDigest, activity_name, describe_workout,
    upload_description,
};
pub use exercise_types::{
    ResolvedType, TypeSource, automatic_exercise_type, is_catalog_key, keys as exercise_type_keys,
    label as exercise_type_label, normalize as normalize_exercise_name, resolve_exercise,
    resolve_variant,
};
pub use upload::{
    UnmappedExercises, UploadExerciseInput, UploadSetInput, UploadWorkoutInput, build_upload_file,
};

/// Everything the application layer needs to talk to Strava. Built from the
/// environment at startup; `None` in [`StravaRuntime`] means the feature is off.
#[derive(Clone)]
pub struct StravaRuntime {
    enabled: Option<Enabled>,
    upload_polling: UploadPolling,
}

/// How long a share request waits for Strava to process an upload.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct UploadPolling {
    pub interval: std::time::Duration,
    pub attempts: u32,
}

impl Default for UploadPolling {
    fn default() -> Self {
        Self {
            interval: std::time::Duration::from_secs(1),
            attempts: 8,
        }
    }
}

#[derive(Clone)]
struct Enabled {
    cipher: StravaCipher,
    client: std::sync::Arc<dyn StravaClient>,
}

impl StravaRuntime {
    #[must_use]
    pub fn disabled() -> Self {
        Self {
            enabled: None,
            upload_polling: UploadPolling::default(),
        }
    }

    #[must_use]
    pub fn enabled(cipher: StravaCipher, client: std::sync::Arc<dyn StravaClient>) -> Self {
        Self {
            enabled: Some(Enabled { cipher, client }),
            upload_polling: UploadPolling::default(),
        }
    }

    #[must_use]
    pub fn with_upload_polling(mut self, upload_polling: UploadPolling) -> Self {
        self.upload_polling = upload_polling;
        self
    }

    #[must_use]
    pub fn upload_polling(&self) -> UploadPolling {
        self.upload_polling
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
