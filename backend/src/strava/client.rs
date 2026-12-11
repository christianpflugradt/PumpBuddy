use std::{future::Future, pin::Pin, sync::Arc, time::Duration};

use serde::Deserialize;

const AUTHORIZE_URL: &str = "https://www.strava.com/oauth/authorize";
const TOKEN_URL: &str = "https://www.strava.com/oauth/token";
const DEAUTHORIZE_URL: &str = "https://www.strava.com/oauth/deauthorize";
const ACTIVITIES_URL: &str = "https://www.strava.com/api/v3/activities";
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

#[cfg(test)]
mod tests;
