from __future__ import annotations

from pydantic import field_validator, model_validator

from .common import StrictModel


class OpenApiInfo(StrictModel):
    title: str
    version: str
    description: str | None = None


class ApiContractDoc(StrictModel):
    openapi: str
    info: OpenApiInfo
    paths: dict[str, dict[str, object]]
    components: dict[str, object]

    @field_validator("openapi")
    @classmethod
    def validate_openapi_version(cls, value: str) -> str:
        if not value.startswith("3."):
            msg = "openapi version must be 3.x"
            raise ValueError(msg)
        return value

    @model_validator(mode="after")
    def ensure_non_empty_paths(self) -> ApiContractDoc:
        if not self.paths:
            msg = "paths must not be empty"
            raise ValueError(msg)
        return self
