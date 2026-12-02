from __future__ import annotations

from typing import TYPE_CHECKING, cast

import yaml

from validation.models import MODEL_REGISTRY

if TYPE_CHECKING:
    from pathlib import Path

    from validation.models.common import StrictModel


def load_yaml(path: Path) -> dict[object, object]:
    with path.open("r", encoding="utf-8") as handle:
        data = cast("object", yaml.safe_load(handle))
    if not isinstance(data, dict):
        raise TypeError(f"{path} must contain a YAML object at root")
    return cast("dict[object, object]", data)


def resolve_model(path: Path) -> type[StrictModel]:
    normalized = path.as_posix()
    if normalized not in MODEL_REGISTRY:
        raise KeyError(f"No model registered for {normalized}")
    return MODEL_REGISTRY[normalized]
