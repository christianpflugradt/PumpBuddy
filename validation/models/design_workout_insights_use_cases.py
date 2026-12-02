from __future__ import annotations

from typing import Literal

from pydantic import Field, model_validator

from .common import Formatting, References, StrictModel


class ModeBehavior(StrictModel):
    configured_gym: list[str] | None = None
    free: list[str] | None = None


class Boundaries(StrictModel):
    in_scope: list[str]
    out_of_scope: list[str]


class UseCase(StrictModel):
    id: str
    name: str
    goal: str
    mode: Literal["configured_gym", "free", "configured_gym_and_free"]
    preconditions: list[str] = Field(min_length=1)
    main_flow: list[str] = Field(min_length=1)
    postconditions: list[str] = Field(min_length=1)
    mode_behavior: ModeBehavior | None = None


class WorkoutInsightsUseCasesDoc(StrictModel):
    version: Literal[1]
    area: Literal["workout_insights"]
    source_of_truth: Literal["use_cases"]
    references: References
    formatting: Formatting
    use_cases: list[UseCase] = Field(min_length=1)
    cross_cutting_rules: list[str] = Field(min_length=1)
    boundaries: Boundaries

    @model_validator(mode="after")
    def ensure_unique_use_case_ids(self) -> WorkoutInsightsUseCasesDoc:
        ids = [use_case.id for use_case in self.use_cases]
        if len(ids) != len(set(ids)):
            msg = "use case ids must be unique"
            raise ValueError(msg)
        return self
