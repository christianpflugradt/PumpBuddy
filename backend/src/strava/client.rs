use std::{future::Future, pin::Pin, sync::Arc, time::Duration};

use serde::Deserialize;

const AUTHORIZE_URL: &str = "https://www.strava.com/oauth/authorize";
const TOKEN_URL: &str = "https://www.strava.com/oauth/token";
const DEAUTHORIZE_URL: &str = "https://www.strava.com/oauth/deauthorize";
const ACTIVITIES_URL: &str = "https://www.strava.com/api/v3/activities";
const UPLOADS_URL: &str = "https://www.strava.com/api/v3/uploads";
const SCOPE: &str = "activity:write";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);
const ACTIVITY_TIMEOUT: Duration = Duration::from_secs(10);
const ACTIVITY_SPORT_TYPE: &str = "WeightTraining";

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

#[derive(Debug, PartialEq, Eq)]
pub enum StravaClientError {
    /// Strava refused the credentials, code or token.
    Rejected,
    /// Strava could not be reached or answered something unusable.
    Unavailable,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ActivityError {
    /// Strava refused the access token.
    Unauthorized,
    RateLimited,
    /// Strava refused the activity itself.
    Rejected,
    /// Strava could not be reached, failed or answered something unusable.
    Unavailable,
}

/// A manual activity as Strava's `POST /activities` takes it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewActivity {
    pub name: String,
    /// ISO 8601 local start time, for example `2026-12-09T18:30:00Z`.
    pub start_date_local: String,
    pub elapsed_seconds: i64,
    pub description: String,
}

/// A structured workout as Strava's `POST /uploads` takes it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewUpload {
    pub name: String,
    pub description: String,
    pub external_id: String,
    /// The JSON file with the recorded sets.
    pub file: String,
}

/// How far Strava got with an upload.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UploadProgress {
    Processing,
    /// The activity exists.
    Ready(i64),
    /// Strava found the activity already; it names the existing one.
    Duplicate(i64),
    Rejected,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct UploadReceipt {
    pub upload_id: i64,
    pub progress: UploadProgress,
}

pub struct ClientCredentials<'a> {
    pub client_id: &'a str,
    pub client_secret: &'a str,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Athlete {
    pub id: i64,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TokenGrant {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at_unix: i64,
    pub athlete: Option<Athlete>,
}

pub trait StravaClient: Send + Sync {
    fn exchange_code<'a>(
        &'a self,
        credentials: &'a ClientCredentials<'a>,
        code: &'a str,
    ) -> BoxFuture<'a, Result<TokenGrant, StravaClientError>>;

    fn refresh<'a>(
        &'a self,
        credentials: &'a ClientCredentials<'a>,
        refresh_token: &'a str,
    ) -> BoxFuture<'a, Result<TokenGrant, StravaClientError>>;

    fn deauthorize<'a>(
        &'a self,
        access_token: &'a str,
    ) -> BoxFuture<'a, Result<(), StravaClientError>>;

    /// Returns the ID of the created activity.
    fn create_activity<'a>(
        &'a self,
        access_token: &'a str,
        activity: &'a NewActivity,
    ) -> BoxFuture<'a, Result<i64, ActivityError>>;

    /// Starts the processing of a structured workout. Strava processes it asynchronously.
    fn upload_activity<'a>(
        &'a self,
        access_token: &'a str,
        upload: &'a NewUpload,
    ) -> BoxFuture<'a, Result<UploadReceipt, ActivityError>>;

    fn upload_progress<'a>(
        &'a self,
        access_token: &'a str,
        upload_id: i64,
    ) -> BoxFuture<'a, Result<UploadProgress, ActivityError>>;
}

pub fn authorize_url(client_id: &str, redirect_uri: &str, state: &str) -> Option<String> {
    reqwest::Url::parse_with_params(
        AUTHORIZE_URL,
        [
            ("client_id", client_id),
            ("redirect_uri", redirect_uri),
            ("response_type", "code"),
            ("approval_prompt", "auto"),
            ("scope", SCOPE),
            ("state", state),
        ],
    )
    .ok()
    .map(String::from)
}

pub struct HttpStravaClient {
    http: reqwest::Client,
}

impl HttpStravaClient {
    /// Uses the aws-lc-rs provider and the webpki roots, like the database connection.
    pub fn new() -> Result<Arc<Self>, StravaClientError> {
        let roots = rustls::RootCertStore {
            roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
        };
        let tls = rustls::ClientConfig::builder_with_provider(Arc::new(
            rustls::crypto::aws_lc_rs::default_provider(),
        ))
        .with_safe_default_protocol_versions()
        .map_err(|_| StravaClientError::Unavailable)?
        .with_root_certificates(roots)
        .with_no_client_auth();
        let http = reqwest::Client::builder()
            .use_preconfigured_tls(tls)
            .timeout(REQUEST_TIMEOUT)
            .build()
            .map_err(|_| StravaClientError::Unavailable)?;
        Ok(Arc::new(Self { http }))
    }

    async fn token_request(&self, form: &[(&str, &str)]) -> Result<TokenGrant, StravaClientError> {
        let response = self
            .http
            .post(TOKEN_URL)
            .form(form)
            .send()
            .await
            .map_err(|_| StravaClientError::Unavailable)?;
        let status = response.status();
        if status.is_client_error() {
            return Err(StravaClientError::Rejected);
        }
        if !status.is_success() {
            return Err(StravaClientError::Unavailable);
        }
        let body = response
            .text()
            .await
            .map_err(|_| StravaClientError::Unavailable)?;
        parse_token_response(&body)
    }
}

impl StravaClient for HttpStravaClient {
    fn exchange_code<'a>(
        &'a self,
        credentials: &'a ClientCredentials<'a>,
        code: &'a str,
    ) -> BoxFuture<'a, Result<TokenGrant, StravaClientError>> {
        Box::pin(async move {
            self.token_request(&[
                ("client_id", credentials.client_id),
                ("client_secret", credentials.client_secret),
                ("code", code),
                ("grant_type", "authorization_code"),
            ])
            .await
        })
    }

    fn refresh<'a>(
        &'a self,
        credentials: &'a ClientCredentials<'a>,
        refresh_token: &'a str,
    ) -> BoxFuture<'a, Result<TokenGrant, StravaClientError>> {
        Box::pin(async move {
            self.token_request(&[
                ("client_id", credentials.client_id),
                ("client_secret", credentials.client_secret),
                ("refresh_token", refresh_token),
                ("grant_type", "refresh_token"),
            ])
            .await
        })
    }

    fn deauthorize<'a>(
        &'a self,
        access_token: &'a str,
    ) -> BoxFuture<'a, Result<(), StravaClientError>> {
        Box::pin(async move {
            let response = self
                .http
                .post(DEAUTHORIZE_URL)
                .form(&[("access_token", access_token)])
                .send()
                .await
                .map_err(|_| StravaClientError::Unavailable)?;
            let status = response.status();
            if status.is_success() {
                Ok(())
            } else if status.is_client_error() {
                Err(StravaClientError::Rejected)
            } else {
                Err(StravaClientError::Unavailable)
            }
        })
    }

    fn create_activity<'a>(
        &'a self,
        access_token: &'a str,
        activity: &'a NewActivity,
    ) -> BoxFuture<'a, Result<i64, ActivityError>> {
        Box::pin(async move {
            let response = self
                .http
                .post(ACTIVITIES_URL)
                .bearer_auth(access_token)
                .timeout(ACTIVITY_TIMEOUT)
                .form(&[
                    ("name", activity.name.as_str()),
                    ("sport_type", ACTIVITY_SPORT_TYPE),
                    ("start_date_local", activity.start_date_local.as_str()),
                    ("elapsed_time", &activity.elapsed_seconds.to_string()),
                    ("description", activity.description.as_str()),
                ])
                .send()
                .await
                .map_err(|_| ActivityError::Unavailable)?;
            let status = response.status();
            if !status.is_success() {
                return Err(activity_error_for_status(status.as_u16()));
            }
            // The body can carry tokens of the athlete, so it is parsed and never logged.
            let body = response
                .text()
                .await
                .map_err(|_| ActivityError::Unavailable)?;
            parse_activity_response(&body)
        })
    }

    fn upload_activity<'a>(
        &'a self,
        access_token: &'a str,
        upload: &'a NewUpload,
    ) -> BoxFuture<'a, Result<UploadReceipt, ActivityError>> {
        Box::pin(async move {
            let boundary = format!("pumpbuddy-{}", uuid::Uuid::new_v4().simple());
            let response = self
                .http
                .post(UPLOADS_URL)
                .bearer_auth(access_token)
                .timeout(ACTIVITY_TIMEOUT)
                .header(
                    reqwest::header::CONTENT_TYPE,
                    format!("multipart/form-data; boundary={boundary}"),
                )
                .body(multipart_body(&boundary, upload))
                .send()
                .await
                .map_err(|_| ActivityError::Unavailable)?;
            read_upload_response(response).await
        })
    }

    fn upload_progress<'a>(
        &'a self,
        access_token: &'a str,
        upload_id: i64,
    ) -> BoxFuture<'a, Result<UploadProgress, ActivityError>> {
        Box::pin(async move {
            let response = self
                .http
                .get(format!("{UPLOADS_URL}/{upload_id}"))
                .bearer_auth(access_token)
                .timeout(ACTIVITY_TIMEOUT)
                .send()
                .await
                .map_err(|_| ActivityError::Unavailable)?;
            read_upload_response(response)
                .await
                .map(|receipt| receipt.progress)
        })
    }
}

async fn read_upload_response(response: reqwest::Response) -> Result<UploadReceipt, ActivityError> {
    let status = response.status();
    if !status.is_success() {
        return Err(activity_error_for_status(status.as_u16()));
    }
    // The body is parsed and never logged.
    let body = response
        .text()
        .await
        .map_err(|_| ActivityError::Unavailable)?;
    parse_upload_response(&body)
}

fn multipart_body(boundary: &str, upload: &NewUpload) -> Vec<u8> {
    let field = |name: &str, value: &str| {
        format!(
            "--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n"
        )
    };
    let file = format!(
        "--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"workout.json\"\r\n\
         Content-Type: application/json\r\n\r\n{}\r\n--{boundary}--\r\n",
        upload.file
    );
    [
        field("data_type", "json"),
        field("sport_type", ACTIVITY_SPORT_TYPE),
        field("name", &upload.name),
        field("description", &upload.description),
        field("external_id", &upload.external_id),
        file,
    ]
    .concat()
    .into_bytes()
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: String,
    expires_at: i64,
    athlete: Option<AthleteResponse>,
}

#[derive(Deserialize)]
struct AthleteResponse {
    id: i64,
    firstname: Option<String>,
    lastname: Option<String>,
}

fn parse_token_response(body: &str) -> Result<TokenGrant, StravaClientError> {
    let parsed: TokenResponse =
        serde_json::from_str(body).map_err(|_| StravaClientError::Unavailable)?;
    Ok(TokenGrant {
        access_token: parsed.access_token,
        refresh_token: parsed.refresh_token,
        expires_at_unix: parsed.expires_at,
        athlete: parsed.athlete.map(|athlete| Athlete {
            id: athlete.id,
            name: [athlete.firstname, athlete.lastname]
                .into_iter()
                .flatten()
                .map(|part| part.trim().to_owned())
                .filter(|part| !part.is_empty())
                .collect::<Vec<_>>()
                .join(" "),
        }),
    })
}

fn activity_error_for_status(status: u16) -> ActivityError {
    match status {
        401 => ActivityError::Unauthorized,
        429 => ActivityError::RateLimited,
        400..=499 => ActivityError::Rejected,
        _ => ActivityError::Unavailable,
    }
}

#[derive(Deserialize)]
struct ActivityResponse {
    id: i64,
}

fn parse_activity_response(body: &str) -> Result<i64, ActivityError> {
    serde_json::from_str::<ActivityResponse>(body)
        .map(|activity| activity.id)
        .map_err(|_| ActivityError::Unavailable)
}

#[derive(Deserialize)]
struct UploadResponse {
    id: i64,
    error: Option<String>,
    activity_id: Option<i64>,
}

fn parse_upload_response(body: &str) -> Result<UploadReceipt, ActivityError> {
    let parsed: UploadResponse =
        serde_json::from_str(body).map_err(|_| ActivityError::Unavailable)?;
    let progress = match (parsed.activity_id, parsed.error.as_deref()) {
        (Some(activity_id), _) => UploadProgress::Ready(activity_id),
        (None, Some(error)) if !error.trim().is_empty() => {
            duplicate_activity_id(error).map_or(UploadProgress::Rejected, UploadProgress::Duplicate)
        }
        (None, _) => UploadProgress::Processing,
    };
    Ok(UploadReceipt {
        upload_id: parsed.id,
        progress,
    })
}

/// Strava words a duplicate as "<file> duplicate of activity <id>".
fn duplicate_activity_id(error: &str) -> Option<i64> {
    let (_, rest) = error.split_once("duplicate of activity")?;
    let digits: String = rest
        .trim_start()
        .chars()
        .take_while(char::is_ascii_digit)
        .collect();
    digits.parse().ok()
}

#[cfg(test)]
mod tests;
