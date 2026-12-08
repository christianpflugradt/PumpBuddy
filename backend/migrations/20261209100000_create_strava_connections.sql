CREATE TABLE strava_connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    client_secret_enc BYTEA NOT NULL,
    access_token_enc BYTEA,
    refresh_token_enc BYTEA,
    access_token_expires_at TIMESTAMPTZ,
    athlete_id BIGINT,
    athlete_name TEXT,
    auto_share BOOLEAN NOT NULL DEFAULT FALSE,
    include_gym_name BOOLEAN NOT NULL DEFAULT TRUE,
    oauth_state_hash TEXT,
    oauth_state_expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT strava_connections_user_unique UNIQUE (user_id),
    CONSTRAINT strava_connections_client_id_not_blank_check CHECK (length(trim(client_id)) > 0)
);

CREATE TRIGGER strava_connections_set_row_timestamps
BEFORE INSERT OR UPDATE ON strava_connections
FOR EACH ROW
EXECUTE FUNCTION set_row_timestamps();
