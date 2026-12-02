from __future__ import annotations

import re
from pathlib import PurePosixPath
from typing import Annotated, ClassVar, cast

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator


class StrictModel(BaseModel):
    model_config: ClassVar[ConfigDict] = ConfigDict(extra="forbid")


class Formatting(StrictModel):
    indent_spaces: int = Field(ge=2, le=4)


def validate_repo_relative_path(value: object) -> str:
    if not isinstance(value, str):
        msg = "path reference must be a string"
        raise TypeError(msg)

    normalized = value.strip().replace("\\", "/")
    if not normalized:
        msg = "path reference must be a non-empty string"
        raise ValueError(msg)
    if normalized.startswith("/"):
        msg = "path reference must be relative, not absolute"
        raise ValueError(msg)
    if re.match(r"^[A-Za-z]:[\\/]", value):
        msg = "path reference must be relative, not absolute"
        raise ValueError(msg)

    path = PurePosixPath(normalized)
    if ".." in path.parts:
        msg = "path reference must stay inside the repository"
        raise ValueError(msg)

    return normalized


RepoRelativePath = Annotated[str, AfterValidator(validate_repo_relative_path)]


class References(StrictModel):
    model_config: ClassVar[ConfigDict] = ConfigDict(extra="allow")

    @model_validator(mode="after")
    def validate_reference_paths(self) -> References:
        extras = cast("dict[str, object] | None", self.model_extra)
        for key, value in (extras or {}).items():
            try:
                _ = validate_repo_relative_path(value)
            except (TypeError, ValueError) as exc:
                msg = f"references.{key} {exc}"
                raise ValueError(msg) from exc
        return self


class ApprovedException(StrictModel):
    id: str
    boundary: str | None = None
    applies_to: list[str] | None = None
    allowance: str
    constraints: list[str]
    review_focus: list[str] | None = None
