from __future__ import annotations

from typing import Literal

from pydantic import Field

from .common import StrictModel


class QualityGateRule(StrictModel):
    id: str
    path_any: list[str] = Field(min_length=1)
    commands: list[str] = Field(min_length=1)


class QualityGatesDoc(StrictModel):
    version: Literal[1]
    source_of_truth: Literal["quality_gates"]
    rules: list[QualityGateRule] = Field(min_length=1)
