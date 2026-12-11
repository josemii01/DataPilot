"""Reglas puras del diagnóstico de calidad."""

from __future__ import annotations

import pytest

from src.domain.quality_rules import (
    EXCEL_ERROR_LITERALS,
    category_key,
    is_excel_error,
    normalize_label,
    rows_are_equal,
    text_represents_number,
)


@pytest.mark.parametrize("literal", EXCEL_ERROR_LITERALS)
def test_every_excel_error_literal_is_recognised(literal: str) -> None:
    assert is_excel_error(literal)


@pytest.mark.parametrize("cell", ["#n/a", " #Ref! ", "#div/0!"])
def test_excel_error_ignores_case_and_surrounding_spaces(cell: str) -> None:
    assert is_excel_error(cell)


@pytest.mark.parametrize("cell", [None, "", "N/A", "#N/A extra", 45.5, True])
def test_a_cell_that_is_not_a_literal_is_not_an_excel_error(cell: object) -> None:
    assert not is_excel_error(cell)


@pytest.mark.parametrize("text", ["45,5", "1234.5", "-7", "+7", " 12 "])
def test_texts_that_represent_a_number(text: str) -> None:
    assert text_represents_number(text)


@pytest.mark.parametrize("text", ["n/d", "1.234,5", "45 5", "", "45.", "1e5", "12,34,56"])
def test_texts_that_do_not_represent_a_number(text: str) -> None:
    assert not text_represents_number(text)


def test_normalize_label_uppercases_without_accents_nor_punctuation() -> None:
    assert normalize_label("  Ciudad   Real ") == "CIUDAD REAL"
    assert normalize_label("A Coruña") == "A CORUNA"
    assert normalize_label("C. Real") == "C REAL"
    assert normalize_label("San Sebastián-de los Reyes") == "SAN SEBASTIAN DE LOS REYES"


def test_category_key_resolves_the_fixed_alias() -> None:
    assert category_key("C. Real") == "CIUDAD REAL"
    assert category_key("Ciudad Real") == "CIUDAD REAL"
    assert category_key("CIUDAD REAL") == "CIUDAD REAL"


def test_distinct_labels_do_not_collapse_into_one_category() -> None:
    assert category_key("Ciudad Real Norte") != category_key("Ciudad Real")


@pytest.mark.parametrize("empty", [None, "", "   "])
def test_null_empty_text_and_spaces_are_the_same_empty_value(empty: object) -> None:
    assert rows_are_equal([1, empty], [1, None])
    assert rows_are_equal([empty, "Madrid"], ["", "Madrid"])


def test_rows_with_different_values_are_not_equal() -> None:
    assert not rows_are_equal([1, "Madrid"], [1, "Barcelona"])
    assert not rows_are_equal([1, "Madrid"], [2, "Madrid"])


def test_rows_of_different_length_compare_missing_cells_as_empty() -> None:
    assert rows_are_equal([1], [1, ""])
    assert not rows_are_equal([1], [1, 2])


@pytest.mark.parametrize("literal", EXCEL_ERROR_LITERALS)
def test_every_excel_error_literal_is_recognised_in_lowercase(literal: str) -> None:
    assert is_excel_error(literal.lower())


@pytest.mark.parametrize("cell", ["#N/A!", "#N/A #VALUE!", "#REF"])
def test_a_text_that_only_looks_like_a_literal_is_not_an_excel_error(cell: str) -> None:
    assert not is_excel_error(cell)


@pytest.mark.parametrize("text", ["1,2.3", "4.5.6", "12,34.5"])
def test_texts_with_two_decimal_separators_do_not_represent_a_number(text: str) -> None:
    assert not text_represents_number(text)


def test_normalize_label_keeps_distinct_labels_apart() -> None:
    assert normalize_label("C. Real Norte") != normalize_label("C. Real")
    assert normalize_label("Madrid Sur") != normalize_label("Madrid")


def test_category_key_resolves_the_alias_in_any_case() -> None:
    assert category_key("c. real") == "CIUDAD REAL"
    assert category_key("C REAL") == "CIUDAD REAL"


def test_the_alias_does_not_reach_longer_labels() -> None:
    assert category_key("C. Real Norte") != "CIUDAD REAL"


def test_rows_with_a_number_and_its_text_are_not_equal() -> None:
    assert not rows_are_equal([1, "Madrid"], ["1", "Madrid"])


def test_rows_with_a_boolean_and_a_number_are_not_equal() -> None:
    assert not rows_are_equal([True, "Madrid"], [1, "Madrid"])
    assert not rows_are_equal([False], [0])
    assert rows_are_equal([True], [True])
