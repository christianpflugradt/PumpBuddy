ALTER TABLE workout_sets
    ADD COLUMN suggested_load_canonical_kg NUMERIC(8, 3),
    ADD COLUMN suggested_repetition_value INTEGER,
    ADD COLUMN suggestion_basis TEXT,
    ADD COLUMN suggestion_progression_action TEXT,
    ADD CONSTRAINT workout_sets_suggested_load_non_negative_check
        CHECK (suggested_load_canonical_kg IS NULL OR suggested_load_canonical_kg >= 0),
    ADD CONSTRAINT workout_sets_suggested_repetition_value_positive_check
        CHECK (suggested_repetition_value IS NULL OR suggested_repetition_value > 0),
    ADD CONSTRAINT workout_sets_suggestion_basis_check
        CHECK (suggestion_basis IS NULL OR suggestion_basis IN ('NONE', 'REPEAT', 'PROGRESSION', 'ADAPTED')),
    ADD CONSTRAINT workout_sets_suggestion_progression_action_check
        CHECK (
            suggestion_progression_action IS NULL
            OR suggestion_progression_action IN (
                'RAISE_REPETITIONS', 'RAISE_LOAD', 'HOLD_ON_COARSE_PROFILE', 'TOP_OF_PROFILE', 'LOWER_LOAD'
            )
        );
