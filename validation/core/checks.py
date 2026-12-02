from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, cast

from validation.models import (
    DomainModelDoc,
    GlossaryDoc,
    PersistenceModelDoc,
    WorkoutCapabilitiesDoc,
    WorkoutInsightsCapabilitiesDoc,
    WorkoutInsightsUseCasesDoc,
    WorkoutInsightsUseCasesToDomainModelDoc,
    WorkoutUseCasesDoc,
    WorkoutUseCasesToDomainModelDoc,
)

if TYPE_CHECKING:
    from validation.models.common import StrictModel
    from validation.models.design_workout_insights_use_cases_to_domain_model import UseCaseDomainMappingItem as InsightsMapping
    from validation.models.design_workout_use_cases_to_domain_model import UseCaseDomainMappingItem as WorkoutMapping


@dataclass
class ValidationIssue:
    severity: str
    message: str


def _get_doc[Doc: StrictModel](docs: dict[str, StrictModel], path: str, model: type[Doc]) -> Doc | None:
    doc = docs.get(path)
    return doc if isinstance(doc, model) else None


def cross_file_checks(validated_docs: dict[str, StrictModel]) -> list[ValidationIssue]:
    glossary = _get_doc(validated_docs, "specs/design/glossary.yaml", GlossaryDoc)
    domain = _get_doc(validated_docs, "specs/design/domain-model.yaml", DomainModelDoc)
    persistence = _get_doc(validated_docs, "specs/design/persistence-model.yaml", PersistenceModelDoc)
    capabilities = _get_doc(validated_docs, "specs/design/workout-capabilities.yaml", WorkoutCapabilitiesDoc)
    use_cases = _get_doc(validated_docs, "specs/design/workout-use-cases.yaml", WorkoutUseCasesDoc)
    mapping = _get_doc(validated_docs, "specs/design/workout-use-cases-to-domain-model.yaml", WorkoutUseCasesToDomainModelDoc)
    if glossary is None or domain is None or persistence is None or capabilities is None or use_cases is None or mapping is None:
        return [
            ValidationIssue(
                severity="error",
                message="cross checks skipped because one or more core design documents failed earlier",
            ),
        ]

    insights_capabilities = _get_doc(validated_docs, "specs/design/workout-insights-capabilities.yaml", WorkoutInsightsCapabilitiesDoc)
    insights_use_cases = _get_doc(validated_docs, "specs/design/workout-insights-use-cases.yaml", WorkoutInsightsUseCasesDoc)
    insights_mapping = _get_doc(
        validated_docs, "specs/design/workout-insights-use-cases-to-domain-model.yaml", WorkoutInsightsUseCasesToDomainModelDoc
    )

    capability_items = [*capabilities.capabilities, *(insights_capabilities.capabilities if insights_capabilities else [])]
    use_case_items = [*use_cases.use_cases, *(insights_use_cases.use_cases if insights_use_cases else [])]
    mappings = [*mapping.mappings, *(insights_mapping.mappings if insights_mapping else [])]
    glossary_modes = set(glossary.token_sets.workout_mode)
    allowed_modes = glossary_modes | {"configured_gym_and_free"}
    use_case_ids = {item.id for item in use_case_items}

    return [
        *_check_glossary(glossary, domain, persistence),
        *_check_workout_ids(glossary, {item.id for item in capability_items}, use_case_ids),
        *(
            ValidationIssue(severity="error", message=f"capability {item.id} uses unknown modes: {sorted(unknown_modes)}")
            for item in capability_items
            if (unknown_modes := set(item.modes) - glossary_modes)
        ),
        *(
            ValidationIssue(severity="error", message=f"use case {item.id} has unknown mode '{item.mode}'")
            for item in use_case_items
            if item.mode not in allowed_modes
        ),
        *_check_mappings(mappings, use_case_ids, {entity.name for entity in domain.entities}, allowed_modes),
        *_check_persistence_targets(mappings, {table.name for table in persistence.tables}),
    ]


def _check_glossary(glossary: GlossaryDoc, domain: DomainModelDoc, persistence: PersistenceModelDoc) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    glossary_lifecycle = set(glossary.token_sets.lifecycle_policy)
    domain_lifecycle = {item.id for item in domain.lifecycle_policies}
    persistence_lifecycle = {item.id for item in persistence.lifecycle_policy_implementation}

    if glossary_lifecycle != domain_lifecycle:
        issues.append(
            ValidationIssue(
                severity="error",
                message=(
                    "lifecycle policy drift between glossary and domain-model: "
                    f"glossary={sorted(glossary_lifecycle)}, domain={sorted(domain_lifecycle)}"
                ),
            )
        )

    if glossary_lifecycle != persistence_lifecycle:
        issues.append(
            ValidationIssue(
                severity="error",
                message=(
                    "lifecycle policy drift between glossary and persistence-model: "
                    f"glossary={sorted(glossary_lifecycle)}, persistence={sorted(persistence_lifecycle)}"
                ),
            )
        )

    glossary_modes = set(glossary.token_sets.workout_mode)
    domain_mode_values: set[str] = set()
    for value_set in domain.value_sets:
        if value_set.id == "WORKOUT_MODE":
            domain_mode_values.update(value_set.values)
    if domain_mode_values and domain_mode_values != glossary_modes:
        issues.append(
            ValidationIssue(
                severity="error",
                message=(
                    "workout_mode drift between glossary and domain-model value set: "
                    f"glossary={sorted(glossary_modes)}, domain={sorted(domain_mode_values)}"
                ),
            )
        )

    return issues


def _check_workout_ids(glossary: GlossaryDoc, capability_ids: set[str], use_case_ids: set[str]) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    glossary_capability_ids = set(glossary.token_sets.capability_id)
    if capability_ids != glossary_capability_ids:
        issues.append(
            ValidationIssue(
                severity="error",
                message=(
                    "capability_id drift between glossary and workout capabilities authorities: "
                    f"glossary={sorted(glossary_capability_ids)}, capabilities={sorted(capability_ids)}"
                ),
            )
        )

    glossary_use_case_ids = set(glossary.token_sets.use_case_id)
    if use_case_ids != glossary_use_case_ids:
        issues.append(
            ValidationIssue(
                severity="error",
                message=(
                    "use_case_id drift between glossary and workout use-case authorities: "
                    f"glossary={sorted(glossary_use_case_ids)}, use_cases={sorted(use_case_ids)}"
                ),
            )
        )

    return issues


def _check_mappings(
    mappings: list[WorkoutMapping | InsightsMapping], use_case_ids: set[str], domain_entity_names: set[str], allowed_modes: set[str]
) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    mapping_use_case_ids = {item.use_case_id for item in mappings}
    if mapping_use_case_ids != use_case_ids:
        issues.append(
            ValidationIssue(
                severity="error",
                message=(
                    "use-case mapping drift: mapping IDs differ from workout use-case authorities: "
                    f"mapping={sorted(mapping_use_case_ids)}, use_cases={sorted(use_case_ids)}"
                ),
            )
        )

    for item in mappings:
        issues.extend(
            ValidationIssue(severity="error", message=f"mapping {item.use_case_id} references unknown domain entity '{entity_name}'")
            for entity_name in item.primary_entities + item.supporting_entities
            if entity_name not in domain_entity_names
        )
        if item.mode not in allowed_modes:
            issues.append(
                ValidationIssue(
                    severity="error",
                    message=f"mapping {item.use_case_id} has unknown mode '{item.mode}'",
                )
            )

    return issues


def _check_persistence_targets(mappings: list[WorkoutMapping | InsightsMapping], table_names: set[str]) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    for item in mappings:
        impact = cast("dict[str, list[object]]", item.persistence_impact.model_dump(exclude_none=True))
        for operation, targets in impact.items():
            for target in targets:
                issues.extend(_unknown_table_targets(target, table_names, use_case_id=item.use_case_id, operation=operation))
    return issues


def _unknown_table_targets(target: object, table_names: set[str], *, use_case_id: str, operation: str) -> list[ValidationIssue]:
    if isinstance(target, str):
        root = target.split("_by_")[0]
        if root not in table_names and f"{root}s" not in table_names:
            return [
                ValidationIssue(
                    severity="warning",
                    message=f"mapping {use_case_id} {operation} target '{target}' does not map cleanly to a persistence table",
                ),
            ]
    elif isinstance(target, dict):
        return [
            ValidationIssue(
                severity="warning", message=f"mapping {use_case_id} {operation} target '{key}' does not map to a persistence table"
            )
            for key in cast("dict[object, object]", target)
            if key not in table_names
        ]
    return []
