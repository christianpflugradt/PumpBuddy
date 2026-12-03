# Specifications

Models that guide the deliberate evolution of the product's data and API. Behavior,
decisions and engineering rules live in [Why](../why/README.md). Pydantic models in
`validation/models` validate every YAML file; run `make check-framework`.

- `design/domain-model.yaml`: entities, value sets, invariants and lifecycle policies
- `design/persistence-model.yaml`: tables, constraints and how lifecycle policies are stored
- `design/api-contract.yaml`: OpenAPI contract, source for the generated API models

Change a model in the same commit as the behavior it describes. A change to the
backend API surface also changes the contract (`make check-api-contract`).
