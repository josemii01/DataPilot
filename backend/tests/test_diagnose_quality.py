"""Caso de uso: diagnóstico de calidad de la hoja."""

from __future__ import annotations

from datetime import date

from src.application.diagnose_quality import SheetQuality, diagnose_quality
from src.application.sheet_payload import SheetPayload
from src.domain.quality_rules import QUALITY_ISSUE_TYPES

PARSED_TEXTS = {"03/01/2026": date(2026, 1, 3), "10/01/2026": date(2026, 1, 10)}


class StubDateText:
    def parse(self, text: str) -> date | None:
        return PARSED_TEXTS.get(text)


def make_payload(
    values: list[list[object]],
    text: list[list[object]] | None = None,
    has_header: bool = True,
) -> SheetPayload:
    if text is None:
        text = [["" if cell is None else str(cell) for cell in row] for row in values]
    return SheetPayload(
        sheet_name="Hoja",
        address="A1:B4",
        values=tuple(tuple(row) for row in values),
        formulas=tuple(tuple("" for _ in row) for row in values),
        text=tuple(tuple("" if cell is None else str(cell) for cell in row) for row in text),
        row_count=len(values),
        column_count=len(values[0]) if values else 0,
        has_header=has_header,
    )


def diagnose(
    values: list[list[object]],
    text: list[list[object]] | None = None,
    has_header: bool = True,
) -> SheetQuality:
    return diagnose_quality(make_payload(values, text, has_header), StubDateText())


def test_summary_always_has_the_five_types_at_zero() -> None:
    quality = diagnose([["importe"]])

    assert tuple(quality.summary) == QUALITY_ISSUE_TYPES
    assert all(count == 0 for count in quality.summary.values())
    assert quality.issues == ()


def test_a_sheet_without_cells_has_no_issues() -> None:
    quality = diagnose([])

    assert quality.issues == ()
    assert quality.summary == {issue_type: 0 for issue_type in QUALITY_ISSUE_TYPES}


def test_each_empty_cell_reports_its_column_and_its_one_based_row() -> None:
    quality = diagnose([["producto", "provincia"], [None, "Madrid"], ["Teclado", "   "]])

    assert [(issue.type, issue.column, issue.row) for issue in quality.issues] == [
        ("empty-cell", "producto", 2),
        ("empty-cell", "provincia", 3),
    ]
    assert quality.summary["empty-cell"] == 2


def test_the_header_row_is_never_diagnosed() -> None:
    quality = diagnose([[None, ""], ["Teclado", "Madrid"]])

    assert all(issue.row > 1 for issue in quality.issues)
    assert quality.issues == ()


def test_an_excel_error_reports_the_literal_and_no_other_issue() -> None:
    quality = diagnose(
        [["unidades", "facturación"], [10, "#N/A"], [5, 20.0]],
        [["unidades", "facturación"], ["10", "#N/A"], ["5", "20"]],
    )

    assert [(issue.type, issue.column, issue.row) for issue in quality.issues] == [
        ("excel-error", "facturación", 2)
    ]
    assert "#N/A" in quality.issues[0].reason


def test_an_excel_error_in_the_text_wins_over_the_empty_value() -> None:
    quality = diagnose(
        [["ciudad"], [None], ["Madrid"]],
        [["ciudad"], ["#REF!"], ["Madrid"]],
    )

    assert [issue.type for issue in quality.issues] == ["excel-error"]
    assert "#REF!" in quality.issues[0].reason


def test_a_number_written_as_text_in_a_numeric_column_is_a_wrong_type() -> None:
    quality = diagnose([["unidades"], [10], [5], ["45,5"]])

    assert [(issue.type, issue.column, issue.row) for issue in quality.issues] == [
        ("wrong-type", "unidades", 4)
    ]


def test_a_text_that_is_not_a_number_does_not_produce_wrong_type() -> None:
    quality = diagnose([["unidades"], [10], [5], ["n/d"]])

    assert quality.summary["wrong-type"] == 0


def test_a_categorical_column_does_not_produce_wrong_type() -> None:
    quality = diagnose([["provincia"], ["Madrid"], ["45,5"]])

    assert quality.summary["wrong-type"] == 0


def test_a_row_that_repeats_names_the_original_row_and_has_no_column() -> None:
    quality = diagnose([["producto"], ["Teclado"], ["Ratón"], ["Teclado"]])

    issues = [issue for issue in quality.issues if issue.type == "duplicate-row"]

    assert [(issue.column, issue.row) for issue in issues] == [("", 4)]
    assert "2" in issues[0].reason
    assert quality.summary["duplicate-row"] == 1


def test_empty_values_compare_as_the_same_empty_when_detecting_duplicates() -> None:
    quality = diagnose([["producto", "provincia"], ["Teclado", None], ["Teclado", "   "]])

    assert quality.summary["duplicate-row"] == 1


def test_each_label_after_the_canonical_one_reports_its_first_row() -> None:
    quality = diagnose(
        [
            ["provincia"],
            ["Ciudad Real"],
            ["C. Real"],
            ["Madrid"],
            ["CIUDAD REAL"],
        ]
    )

    assert [(issue.type, issue.column, issue.row) for issue in quality.issues] == [
        ("inconsistent-category", "provincia", 3),
        ("inconsistent-category", "provincia", 5),
    ]
    assert all("CIUDAD REAL" in issue.reason for issue in quality.issues)


def test_a_categorical_column_without_repeated_categories_has_no_issues() -> None:
    quality = diagnose([["provincia"], ["Madrid"], ["Barcelona"], ["Madrid"]])

    assert quality.summary["inconsistent-category"] == 0


def test_issues_are_ordered_by_row_then_column_then_type() -> None:
    quality = diagnose([["producto", "provincia"], ["Teclado", None], ["Teclado", None]])

    assert [(issue.row, issue.column, issue.type) for issue in quality.issues] == [
        (2, "provincia", "empty-cell"),
        (3, "", "duplicate-row"),
        (3, "provincia", "empty-cell"),
    ]


def test_an_excel_error_in_the_text_wins_over_a_wrong_type() -> None:
    quality = diagnose(
        [["unidades"], [10], [5], ["45,5"]],
        [["unidades"], ["10"], ["5"], ["#N/A"]],
    )

    assert [(issue.type, issue.column, issue.row) for issue in quality.issues] == [
        ("excel-error", "unidades", 4)
    ]
    assert quality.summary["wrong-type"] == 0


def test_an_excel_error_cell_produces_only_the_error_issue() -> None:
    quality = diagnose([["provincia"], ["Madrid"], ["#N/A"], ["Barcelona"]])

    assert [(issue.type, issue.row) for issue in quality.issues] == [("excel-error", 3)]
    assert quality.summary["empty-cell"] == 0
    assert quality.summary["inconsistent-category"] == 0


def test_an_excel_error_in_the_header_row_is_not_diagnosed() -> None:
    quality = diagnose([["#N/A", "producto"], ["Teclado", "Ratón"]])

    assert quality.issues == ()


def test_a_temporal_column_does_not_produce_wrong_type() -> None:
    quality = diagnose(
        [["fecha"], [46025], [46032], ["45,5"]],
        [["fecha"], ["03/01/2026"], ["10/01/2026"], ["45,5"]],
    )

    assert quality.issues == ()
    assert quality.summary["wrong-type"] == 0


def test_a_numeric_column_with_real_numbers_has_no_issues() -> None:
    quality = diagnose([["unidades"], [10], [5], [7]])

    assert quality.issues == ()


def test_the_alias_label_first_still_names_the_canonical_category() -> None:
    quality = diagnose(
        [["provincia"], ["C. Real"], ["Madrid"], ["CIUDAD REAL"], ["Ciudad Real"]],
    )

    issues = [issue for issue in quality.issues if issue.type == "inconsistent-category"]

    assert [issue.row for issue in issues] == [4, 5]
    assert all("CIUDAD REAL" in issue.reason for issue in issues)


def test_the_summary_keeps_the_catalog_order_with_counts() -> None:
    quality = diagnose([["producto"], ["Teclado"], ["Teclado"], [None]])

    assert tuple(quality.summary) == QUALITY_ISSUE_TYPES
    assert quality.summary["duplicate-row"] == 1
    assert quality.summary["empty-cell"] == 1


def test_the_same_payload_produces_the_same_diagnosis() -> None:
    values = [["producto", "provincia"], ["Teclado", None], ["Teclado", None]]

    assert diagnose(values) == diagnose(values)


def test_without_header_uses_generated_names_and_diagnoses_the_first_row() -> None:
    quality = diagnose(
        [["Teclado", None], ["Ratón", "Madrid"], ["Monitor", "Barcelona"]],
        has_header=False,
    )

    assert [(issue.type, issue.column, issue.row) for issue in quality.issues] == [
        ("empty-cell", "Columna 2", 1),
    ]
