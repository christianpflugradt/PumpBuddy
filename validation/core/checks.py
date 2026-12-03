from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING

from validation.models import DomainModelDoc, PersistenceModelDoc

if TYPE_CHECKING:
    from validation.models.common import StrictModel


@dataclass
class ValidationIssue:
    severity: str
    message: str


def cross_file_checks(validated_docs: dict[str, StrictModel]) -> list[ValidationIssue]:
    domain = validated_docs.get("specs/design/domain-model.yaml")
    persistence = validated_docs.get("specs/design/persistence-model.yaml")
    if not isinstance(domain, DomainModelDoc) or not isinstance(persistence, PersistenceModelDoc):
        return []

    domain_lifecycle = {item.id for item in domain.lifecycle_policies}
    persistence_lifecycle = {item.id for item in persistence.lifecycle_policy_implementation}
    if domain_lifecycle == persistence_lifecycle:
        return []
    return [
        ValidationIssue(
            severity="error",
            message=(
                "lifecycle policy drift between domain-model and persistence-model: "
                f"domain={sorted(domain_lifecycle)}, persistence={sorted(persistence_lifecycle)}"
            ),
        )
    ]
