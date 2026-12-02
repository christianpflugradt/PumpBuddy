from __future__ import annotations

from typing import Literal

from .common import Formatting, StrictModel


class Authority(StrictModel):
    applies_to: list[str]


class TestCategory(StrictModel):
    required: list[str]
    optional_future: list[str]


class PurposeRulesBoundaries(StrictModel):
    purpose: list[str]
    rules: list[str]
    boundaries: list[str]


class PurposeRules(StrictModel):
    purpose: list[str]
    rules: list[str]


class ExpectedTools(StrictModel):
    unit_and_integration: list[str]
    end_to_end: list[str]


class Infrastructure(StrictModel):
    expected_tools: ExpectedTools
    rules: list[str]


class TestStrategyDoc(StrictModel):
    version: Literal[1]
    source_of_truth: Literal["test_strategy"]
    formatting: Formatting
    authority: Authority
    test_categories: TestCategory
    unit_testing: PurposeRulesBoundaries
    integration_testing: PurposeRulesBoundaries
    end_to_end_testing: PurposeRules
    infrastructure: Infrastructure
    when_tests_required: list[str]
    when_tests_may_be_omitted: list[str]
    review_expectations: list[str]
