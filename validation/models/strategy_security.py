from __future__ import annotations

from typing import Literal

from .common import ApprovedException, Formatting, StrictModel


class Scope(StrictModel):
    level: str
    compliance_frameworks_required_by_default: bool


class RuntimeTopology(StrictModel):
    public: list[str]
    internal: list[str]
    privileged_local: list[str] | None = None
    constraints: list[str] | None = None


class BoundaryRule(StrictModel):
    reachable_components: list[str] | None = None
    allowed_paths: list[str] | None = None
    maintenance_execution: list[str] | None = None
    constraints: list[str]


class TrustBoundaries(StrictModel):
    public_boundary: BoundaryRule
    private_service_boundary: BoundaryRule
    privileged_local_boundary: BoundaryRule


class AuthenticationAccessModel(StrictModel):
    authentication_type: str
    token_storage: str
    required_access_paths: list[str]
    constraints: list[str]


class TokenModel(StrictModel):
    required_token_purposes: list[str]
    constraints: list[str]


class SecurityDoc(StrictModel):
    version: Literal[1]
    source_of_truth: Literal["security"]
    formatting: Formatting
    scope: Scope
    runtime_topology: RuntimeTopology
    trust_boundaries: TrustBoundaries
    approved_exceptions: list[ApprovedException] | None = None
    authentication_access_model: AuthenticationAccessModel
    token_model: TokenModel
    secret_handling_rules: list[str]
    service_exposure_rules: dict[str, str]
    security_invariants: list[str]
    review_security_focus: list[str]
    out_of_scope_by_default: list[str]
