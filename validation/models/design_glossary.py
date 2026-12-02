from __future__ import annotations

from typing import Literal

from pydantic import Field, model_validator

from .common import Formatting, StrictModel


class GlossaryTokenSets(StrictModel):
    workout_mode: list[str] = Field(min_length=1)
    boundary_scope: list[str] = Field(min_length=1)
    shared_domain_rules: list[str] = Field(min_length=1)
    lifecycle_policy: list[str] = Field(min_length=1)
    capability_id: list[str] = Field(min_length=1)
    use_case_id: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_ids(self) -> GlossaryTokenSets:
        for capability in self.capability_id:
            if "." not in capability:
                msg = f"invalid capability id '{capability}': expected dotted format"
                raise ValueError(msg)
        for use_case in self.use_case_id:
            if not use_case.startswith("UC-"):
                msg = f"invalid use case id '{use_case}': expected UC-* format"
                raise ValueError(msg)
        return self


class GlossaryDoc(StrictModel):
    version: Literal[1]
    source_of_truth: Literal["shared_tokens"]
    formatting: Formatting
    token_sets: GlossaryTokenSets
    naming_rules: list[str] = Field(min_length=1)
