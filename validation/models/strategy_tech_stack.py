from __future__ import annotations

from typing import Literal

from .common import Formatting, StrictModel


class Status(StrictModel):
    lifecycle: str
    owner: str
    applies_to: list[str]


class ArchitectureIntent(StrictModel):
    goals: list[str]


class RuntimeTopology(StrictModel):
    public: list[str]
    internal: list[str]
    constraints: list[str]


class Contract(StrictModel):
    canonical_contract: str
    development_model: str


class TechnologyBaseline(StrictModel):
    languages: list[str]
    frontend: list[str]
    backend: list[str]
    data: list[str]
    contract: Contract
    infrastructure: list[str]


class RuleSet(StrictModel):
    forbidden: list[str]
    required: list[str]


class AccessModel(StrictModel):
    auth_direction: str
    expected_access_paths: list[str]
    constraints: list[str]


class TestingBaseline(StrictModel):
    unit_and_integration: list[str]
    end_to_end: list[str]
    strategy_constraints: list[str]


class VersionPolicy(StrictModel):
    rules: list[str]


class AgentUsageRules(StrictModel):
    must: list[str]
    may_skip_for: list[str]


class TechStackDoc(StrictModel):
    version: Literal[1]
    source_of_truth: Literal["tech_stack"]
    formatting: Formatting
    status: Status
    architecture_intent: ArchitectureIntent
    runtime_topology: RuntimeTopology
    technology_baseline: TechnologyBaseline
    hard_constraints: RuleSet
    access_model: AccessModel
    testing_baseline: TestingBaseline
    version_policy: VersionPolicy
    agent_usage_rules: AgentUsageRules
