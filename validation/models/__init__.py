from __future__ import annotations

from typing import TYPE_CHECKING

from .design_api_contract import ApiContractDoc
from .design_domain_model import DomainModelDoc
from .design_persistence_model import PersistenceModelDoc

if TYPE_CHECKING:
    from .common import StrictModel

MODEL_REGISTRY: dict[str, type[StrictModel]] = {
    "why/contracts/http/openapi.yaml": ApiContractDoc,
    "specs/design/domain-model.yaml": DomainModelDoc,
    "specs/design/persistence-model.yaml": PersistenceModelDoc,
}

__all__ = [
    "MODEL_REGISTRY",
    "ApiContractDoc",
    "DomainModelDoc",
    "PersistenceModelDoc",
]
