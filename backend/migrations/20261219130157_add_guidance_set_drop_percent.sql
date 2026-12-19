ALTER TABLE training_plan_exercise_guidance
    ADD COLUMN set_drop_percent INTEGER,
    ADD CONSTRAINT training_plan_exercise_guidance_set_drop_percent_check
        CHECK (set_drop_percent IS NULL OR set_drop_percent BETWEEN 0 AND 30);
