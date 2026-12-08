"""Собирает витрины из sql/ и сохраняет их в data/mart/: parquet — для Python, csv — для BI."""
from __future__ import annotations

import sys
from pathlib import Path

import duckdb

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.sql import ROOT, connect_raw, materialize  # noqa: E402

MART = ROOT / "data" / "mart"
MARTS = ["sales_lines", "kpi_daily", "category_monthly"]  # порядок важен: следующие видят предыдущие


def build(con: duckdb.DuckDBPyConnection, names: list[str] = MARTS) -> None:
    """Выполняет sql/01…03 по порядку и сохраняет каждую витрину таблицей в con."""
    for name in names:
        materialize(con, name)


def main() -> None:
    con = connect_raw()
    build(con)
    MART.mkdir(parents=True, exist_ok=True)
    for name in MARTS:
        base = (MART / name).as_posix()
        con.execute(f"COPY {name} TO '{base}.parquet' (FORMAT parquet)")
        con.execute(f"COPY {name} TO '{base}.csv' (HEADER, DELIMITER ',')")
        rows = con.execute(f"SELECT count(*) FROM {name}").fetchone()[0]
        print(f"{name:<18} {rows:>9,} строк -> data/mart/{name}.parquet, .csv")


if __name__ == "__main__":
    main()
