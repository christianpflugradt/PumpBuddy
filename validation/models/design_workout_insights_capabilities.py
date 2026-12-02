from __future__ import annotations

from typing import Literal

from pydantic import Field, model_validator

from .common import Formatting, References, StrictModel


class Capability(StrictModel):
    id: str
    name: str
    description: str
    modes: list[Literal["configured_gym", "free"]] = Field(min_length=1)
    includes: list[str] = Field(min_length=1)
    guarantees: list[str] = Field(min_length=1)
    notes: list[str] | None = None


class Boundaries(StrictModel):
    in_scope: list[str]
    out_of_scope: list[str]


class WorkoutInsightsCapabilitiesDoc(StrictModel):
    version: Literal[1]
    area: Literal["workout_insights"]
    source_of_truth: Literal["capabilities"]
    references: References
    formatting: Formatting
    capabilities: list[Capability] = Field(min_length=1)
    principles: list[str] = Field(min_length=1)
    non_goals: list[str] = Field(min_length=1)
    referenced_domain_rules: list[str] = Field(min_length=1)
    boundaries: Boundaries

    @model_validator(mode="after")
    def ensure_unique_capability_ids(self) -> WorkoutInsightsCapabilitiesDoc:
        ids = [capability.id for capability in self.capabilities]
        if len(ids) != len(set(ids)):
            msg = "capability ids must be unique"
            raise ValueError(msg)
        return self
