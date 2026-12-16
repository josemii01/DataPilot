"""Caso de uso: convertir el análisis calculado en el resumen que ve el modelo.

Junta el perfil, la calidad, los periodos y las anomalías en una lista de
evidencias con identificador, origen, etiqueta y valor. No hay filas de la
hoja ni texto redactado: todo lo que aquí se guarda procede de un cálculo
determinista.
"""

from __future__ import annotations

from datetime import date
from typing import Callable, Sequence

from src.application.compare_periods import SheetPeriodComparison
from src.application.detect_anomalies import SheetAnomalies
from src.application.diagnose_quality import SheetQuality
from src.application.profile_sheet import ColumnProfile, SheetProfile
from src.domain.anomaly_rules import ANOMALY_METHODS
from src.domain.insight_summary import Evidence, InsightSummary
from src.domain.quality_rules import QUALITY_ISSUE_TYPES

QUALITY_EVIDENCE_LABELS = {
    "empty-cell": "Celdas vacías",
    "duplicate-row": "Filas duplicadas",
    "excel-error": "Errores de Excel",
    "wrong-type": "Tipos incorrectos",
    "inconsistent-category": "Categorías inconsistentes",
}

ANOMALY_METHOD_LABELS = {
    "iqr": "IQR",
    "z-score": "Z-Score",
    "modified-z-score": "Modified Z-Score",
    "moving-average": "media móvil",
}

COMPARISON_LABELS = {
    "latest": {
        "current-value": "del último periodo",
        "previous-value": "del periodo anterior",
        "current-rows": "del último periodo",
        "previous-rows": "del periodo anterior",
        "absolute-change": "del último periodo",
        "percentage-change": "del último periodo",
    },
    "intervals": {
        "current-value": "del intervalo actual",
        "previous-value": "del intervalo anterior",
        "current-rows": "del intervalo actual",
        "previous-rows": "del intervalo anterior",
        "absolute-change": "entre los intervalos elegidos",
        "percentage-change": "entre los intervalos elegidos",
    },
}

NO_COLUMN_NAME = "sin encabezado"
MAX_LISTED_VALUES = 20

BuildSummary = Callable[
    [SheetProfile, SheetQuality, SheetPeriodComparison, SheetAnomalies, int, bool],
    InsightSummary,
]


def build_summary(
    profile: SheetProfile,
    quality: SheetQuality,
    comparison: SheetPeriodComparison,
    anomalies: SheetAnomalies,
    row_count: int,
    has_header: bool,
) -> InsightSummary:
    """Compone las evidencias de los cuatro análisis en orden estable."""
    header_row_count = 1 if has_header else 0
    evidence: list[Evidence] = []
    evidence.append(
        _number(
            "profile.row-count",
            "profile",
            "Filas de datos de la hoja",
            float(max(row_count - header_row_count, 0)),
        )
    )
    evidence.extend(_profile_evidence(profile.columns))
    evidence.extend(_quality_evidence(quality))
    evidence.extend(_periods_evidence(comparison))
    evidence.extend(_anomalies_evidence(anomalies))
    evidence.extend(
        _derived_evidence(
            profile,
            quality,
            comparison,
            data_row_count=max(row_count - header_row_count, 0),
        )
    )
    return InsightSummary(
        sheet_name=profile.sheet_name,
        address=profile.address,
        evidence=tuple(evidence),
    )


def _profile_evidence(columns: Sequence[ColumnProfile]) -> list[Evidence]:
    evidence: list[Evidence] = []
    for index, column in enumerate(columns):
        name = column.name or NO_COLUMN_NAME
        prefix = f"profile.column-{index}"
        evidence.append(
            _number(
                f"{prefix}.unique-count",
                "profile",
                f"Valores únicos de {name}",
                float(column.unique_count),
            )
        )
        if column.numeric is not None:
            statistics = (
                ("mean", "Media", "mean"),
                ("median", "Mediana", "median"),
                ("min", "Mínimo", "minimum"),
                ("max", "Máximo", "maximum"),
            )
            for suffix, label, field in statistics:
                evidence.append(
                    _number(
                        f"{prefix}.{suffix}",
                        "profile",
                        f"{label} de {name}",
                        float(getattr(column.numeric, field)),
                    )
                )
            if column.numeric.std is not None:
                evidence.append(
                    _number(
                        f"{prefix}.std",
                        "profile",
                        f"Desviación de {name}",
                        float(column.numeric.std),
                    )
                )
            evidence.append(
                _number(
                    f"{prefix}.total",
                    "profile",
                    f"Suma de {name} en toda la hoja",
                    float(column.numeric.total),
                )
            )
        if column.temporal is not None:
            for suffix, label, value in (
                ("min-date", "Fecha mínima de", column.temporal.min_date),
                ("max-date", "Fecha máxima de", column.temporal.max_date),
            ):
                if value is not None:
                    evidence.append(
                        Evidence(
                            id=f"{prefix}.{suffix}",
                            source="profile",
                            label=f"{label} {name}",
                            value=value.isoformat(),
                        )
                    )
            if column.unique_sample:
                evidence.append(
                    Evidence(
                        id=f"{prefix}.date-values",
                        source="profile",
                        label=f"Fechas de {name}",
                        value=_listed_values_text(
                            _distinct_iso_dates(column.unique_sample),
                            column.unique_count,
                        ),
                    )
                )
        if column.categorical:
            evidence.append(
                Evidence(
                    id=f"{prefix}.top-values",
                    source="profile",
                    label=f"Valores de {name}",
                    value=_listed_values_text(
                        [
                            f"{item.value} ({item.count})"
                            for item in column.categorical
                        ],
                        column.unique_count,
                    ),
                )
            )
    return evidence


def _listed_values_text(values: Sequence[str], unique_count: int) -> str:
    """Lista acotada de valores con el aviso de los que quedan fuera."""
    shown = list(values[:MAX_LISTED_VALUES])
    remaining = unique_count - len(shown)
    if remaining > 0:
        shown.append(f"y {remaining} más")
    return " · ".join(shown)


def _distinct_iso_dates(sample: Sequence[object]) -> list[str]:
    """Muestra de fechas como texto ISO, sin repetidos y en orden de aparición."""
    dates: list[str] = []
    seen: set[str] = set()
    for value in sample:
        text = value.isoformat() if isinstance(value, date) else str(value)
        if text and text not in seen:
            seen.add(text)
            dates.append(text)
    return dates


def _quality_evidence(quality: SheetQuality) -> list[Evidence]:
    return [
        _number(
            f"quality.{issue_type}",
            "quality",
            QUALITY_EVIDENCE_LABELS[issue_type],
            float(quality.summary[issue_type]),
        )
        for issue_type in QUALITY_ISSUE_TYPES
    ]


def _periods_evidence(comparison: SheetPeriodComparison) -> list[Evidence]:
    evidence: list[Evidence] = []
    measure = comparison.measure_column or ""
    measure_text = f" de {measure}" if measure else ""
    for item in comparison.comparisons:
        prefix = f"periods.{item.kind}"
        labels = COMPARISON_LABELS.get(item.kind, {})
        for side in ("current", "previous"):
            value = getattr(item, side)
            evidence.append(
                _number(
                    f"{prefix}.{side}-value",
                    "periods",
                    f"Suma{measure_text} {labels.get(f'{side}-value', '')} {value.period}",
                    value.value,
                    motor_label=value.period,
                )
            )
            evidence.append(
                _number(
                    f"{prefix}.{side}-rows",
                    "periods",
                    f"Filas {labels.get(f'{side}-rows', '')} {value.period}",
                    float(value.rows),
                    motor_label=value.period,
                )
            )
        for suffix, field, label in (
            ("absolute-change", "absolute_change", "Variación absoluta"),
            ("percentage-change", "percentage_change", "Variación porcentual"),
        ):
            value = getattr(item, field)
            if value is not None:
                evidence.append(
                    _number(
                        f"{prefix}.{suffix}",
                        "periods",
                        f"{label} {labels.get(suffix, '')}",
                        value,
                        motor_label=f"{item.current.period} y {item.previous.period}",
                    )
                )
    return evidence


def _anomalies_evidence(anomalies: SheetAnomalies) -> list[Evidence]:
    evidence = [
        _number(
            "anomalies.count",
            "anomalies",
            "Anomalías potenciales",
            float(len(anomalies.anomalies)),
        )
    ]
    for method in ANOMALY_METHODS:
        count = sum(1 for anomaly in anomalies.anomalies if anomaly.method == method)
        evidence.append(
            _number(
                f"anomalies.method.{method}",
                "anomalies",
                f"Anomalías por {ANOMALY_METHOD_LABELS[method]}",
                float(count),
            )
        )
    counts: dict[tuple[str, int], int] = {}
    columns: dict[int, str] = {}
    for anomaly in anomalies.anomalies:
        key = (anomaly.method, anomaly.column_index)
        counts[key] = counts.get(key, 0) + 1
        columns.setdefault(anomaly.column_index, anomaly.column or NO_COLUMN_NAME)
    for method in ANOMALY_METHODS:
        indexes = sorted(
            index for candidate_method, index in counts if candidate_method == method
        )
        for column_index in indexes:
            evidence.append(
                _number(
                    f"anomalies.method.{method}.column-{column_index}",
                    "anomalies",
                    f"Anomalías por {ANOMALY_METHOD_LABELS[method]} en "
                    f"{columns[column_index]}",
                    float(counts[(method, column_index)]),
                )
            )
    return evidence


def _derived_evidence(
    profile: SheetProfile,
    quality: SheetQuality,
    comparison: SheetPeriodComparison,
    data_row_count: int,
) -> list[Evidence]:
    """Cifras derivadas calculadas solo con evidencias ya presentes."""
    evidence: list[Evidence] = []
    column_count = len(profile.columns)
    if data_row_count > 0 and column_count > 0:
        empty_cells = float(quality.summary.get("empty-cell", 0))
        ratio = empty_cells / (data_row_count * column_count) * 100.0
        evidence.append(
            _number(
                "derived.empty-cell-ratio",
                "quality",
                "Porcentaje de celdas vacías",
                ratio,
            )
        )
    best = _best_period(comparison)
    if best is not None:
        period, value = best
        measure = comparison.measure_column or ""
        measure_text = f" de {measure}" if measure else ""
        evidence.append(
            _number(
                "derived.best-period",
                "periods",
                f"Mayor suma{measure_text} en el periodo {period}",
                value,
                motor_label=period,
            )
        )
    totals = [
        column.numeric.total
        for column in profile.columns
        if column.numeric is not None
    ]
    if totals:
        evidence.append(
            _number(
                "derived.numeric-total-sum",
                "profile",
                "Suma de todas las columnas numéricas",
                float(sum(totals)),
            )
        )
    return evidence


def _best_period(
    comparison: SheetPeriodComparison,
) -> tuple[str, float] | None:
    """Periodo con mayor valor entre los dos periodos del calendario.

    Los intervalos elegidos no se mezclan: RF-15 pide comparar el último
    periodo con el anterior, no una etiqueta de intervalo.
    """
    candidates: list[tuple[str, float]] = []
    for item in comparison.comparisons:
        if item.kind != "latest":
            continue
        for side in ("current", "previous"):
            period_value = getattr(item, side)
            if period_value.value is None:
                continue
            candidates.append((period_value.period, float(period_value.value)))
    if len(candidates) < 2:
        return None
    winner = candidates[0]
    for candidate in candidates[1:]:
        if candidate[1] > winner[1]:
            winner = candidate
    return winner


def _number(
    evidence_id: str,
    source: str,
    label: str,
    value: float | None,
    motor_label: str | None = None,
) -> Evidence:
    return Evidence(
        id=evidence_id,
        source=source,
        label=label,
        value=value,
        number=value,
        motor_label=motor_label,
    )
