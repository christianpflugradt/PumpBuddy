CREATE TABLE strava_shares (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workout_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    strava_activity_id BIGINT,
    error_code TEXT,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    shared_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT strava_shares_workout_unique UNIQUE (workout_id),
    CONSTRAINT strava_shares_workout_user_fk FOREIGN KEY (workout_id, user_id)
        REFERENCES workouts (id, user_id) ON DELETE CASCADE,
    CONSTRAINT strava_shares_status_check CHECK (status IN ('PENDING', 'SHARED', 'FAILED'))
);

CREATE TRIGGER strava_shares_set_row_timestamps
BEFORE INSERT OR UPDATE ON strava_shares
FOR EACH ROW
EXECUTE FUNCTION set_row_timestamps();
