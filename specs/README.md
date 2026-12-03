# Specifications

Models that guide the deliberate evolution of the product's data. Behavior,
decisions, engineering rules and the HTTP contract live in [Why](../why/README.md).
Pydantic models in `validation/models` validate these files and the OpenAPI
contract at `why/contracts/http/openapi.yaml`; run `make check-framework`.

- `design/domain-model.yaml`: entities, value sets, invariants and lifecycle policies
- `design/persistence-model.yaml`: tables, constraints and how lifecycle policies are stored

Change a model in the same commit as the behavior it describes.
