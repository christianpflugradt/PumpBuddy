from __future__ import annotations

from typing import Literal

from pydantic import Field, model_validator

from .common import Formatting, References, StrictModel


class PersistenceImpact(StrictModel):
    read: list[object] | None = None
    create: list[object] | None = None
    update: list[object] | None = None
    delete: list[object] | None = None
    keep: list[object] | None = None


class UseCaseDomainMappingItem(StrictModel):
    use_case_id: str
    use_case_name: str
    mode: Literal["configured_gym", "free", "configured_gym_and_free"]
    primary_entities: list[str] = Field(min_length=1)
    supporting_entities: list[str]
    key_rules: list[str] = Field(min_length=1)
    state_changes: list[str] = Field(min_length=1)
    persistence_impact: PersistenceImpact


class CrossCuttingFinding(StrictModel):
    id: str
    status: str
    description: str
    related_use_cases: list[str]


class WorkoutUseCasesToDomainModelDoc(StrictModel):
    version: Literal[1]
    area: Literal["workout"]
    source_of_truth: Literal["use_case_domain_mapping"]
    references: References
    formatting: Formatting
    mapping_conventions: dict[str, str]
    mappings: list[UseCaseDomainMappingItem] = Field(min_length=1)
    cross_cutting_findings: list[CrossCuttingFinding]
    summary: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def ensure_unique_mapping_ids(self) -> WorkoutUseCasesToDomainModelDoc:
        ids = [mapping.use_case_id for mapping in self.mappings]
        if len(ids) != len(set(ids)):
            msg = "mapping use_case_id values must be unique"
            raise ValueError(msg)
        return self
