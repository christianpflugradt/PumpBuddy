from __future__ import annotations

from typing import Literal

from pydantic import Field, model_validator

from .common import Formatting, References, StrictModel


class DbLifecycleImplementation(StrictModel):
    id: str
    db_strategy: list[str]


class Decision(StrictModel):
    id: str
    decision: str
    rationale: str


class DomainRuleImplementation(StrictModel):
    rule: str
    implemented_by: list[str]


class Column(StrictModel):
    name: str
    type: str
    nullable: bool
    default: object = None


class ForeignKey(StrictModel):
    columns: list[str]
    references: str


class ConstraintColumns(StrictModel):
    columns: list[str] = Field(min_length=1)


class Table(StrictModel):
    name: str
    lifecycle_policy: str
    columns: list[Column]
    primary_key: list[str]
    foreign_keys: list[ForeignKey] | None = None
    unique_constraints: list[ConstraintColumns] | None = None
    indexes: list[ConstraintColumns] | None = None
    checks: list[str] | None = None


class PersistenceModelDoc(StrictModel):
    version: Literal[1]
    database: Literal["postgresql"]
    source_of_truth: Literal["persistence-layout"]
    references: References
    formatting: Formatting
    lifecycle_policy_implementation: list[DbLifecycleImplementation] = Field(min_length=1)
    principles: list[str] = Field(min_length=1)
    decisions: list[Decision] = Field(min_length=1)
    tables: list[Table] = Field(min_length=1)
    domain_rule_implementations: list[DomainRuleImplementation] | None = None

    @model_validator(mode="after")
    def ensure_unique_table_names(self) -> PersistenceModelDoc:
        names = [table.name for table in self.tables]
        if len(names) != len(set(names)):
            msg = "table names must be unique"
            raise ValueError(msg)
        return self
