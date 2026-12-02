from __future__ import annotations

from typing import Literal

from .common import ApprovedException, Formatting, StrictModel


class Authority(StrictModel):
    applies_to: list[str]


class SectionRules(StrictModel):
    required: list[str] | None = None
    forbidden: list[str] | None = None
    flexible: list[str] | None = None
    allowed_scopes: list[str] | None = None


class EngineeringGuardrailsDoc(StrictModel):
    version: Literal[1]
    source_of_truth: Literal["engineering_guardrails"]
    formatting: Formatting
    authority: Authority
    repository_rules: SectionRules
    maintainability_rules: SectionRules
    dependency_rules: SectionRules
    configuration_rules: SectionRules
    error_handling_rules: SectionRules
    logging_rules: SectionRules
    code_generation_rules: SectionRules
    persistence_rules: SectionRules
    api_rules: SectionRules
    runtime_container_rules: SectionRules
    approved_exceptions: list[ApprovedException] | None = None
    commit_versioning_rules: SectionRules
