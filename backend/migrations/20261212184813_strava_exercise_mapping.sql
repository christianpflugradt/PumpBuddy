CREATE TABLE strava_exercise_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id UUID,
    exercise_variant_id UUID,
    exercise_type TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT strava_exercise_mappings_target_check CHECK (num_nonnulls(exercise_id, exercise_variant_id) = 1),
    CONSTRAINT strava_exercise_mappings_type_check CHECK (exercise_type ~ '^[A-Z0-9_]+$'),
    CONSTRAINT strava_exercise_mappings_exercise_unique UNIQUE (user_id, exercise_id),
    CONSTRAINT strava_exercise_mappings_variant_unique UNIQUE (user_id, exercise_variant_id),
    CONSTRAINT strava_exercise_mappings_exercise_user_fk FOREIGN KEY (exercise_id, user_id)
        REFERENCES exercises (id, user_id) ON DELETE CASCADE,
    CONSTRAINT strava_exercise_mappings_variant_user_fk FOREIGN KEY (exercise_variant_id, user_id)
        REFERENCES exercise_variants (id, user_id) ON DELETE CASCADE
);

CREATE TRIGGER strava_exercise_mappings_set_row_timestamps
BEFORE INSERT OR UPDATE ON strava_exercise_mappings
FOR EACH ROW
EXECUTE FUNCTION set_row_timestamps();

ALTER TABLE strava_connections ADD COLUMN share_exercises BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE strava_shares ADD COLUMN upload_id BIGINT;
