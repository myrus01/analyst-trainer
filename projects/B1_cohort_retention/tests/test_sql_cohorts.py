"""Когорты на SQL на маленьком примере (tests/fixtures/orders.csv): отмены и возвраты не считаются."""
from pathlib import Path

import duckdb
import pandas as pd

from src.sql import run_sql

FIX = Path(__file__).parent / "fixtures"


def test_cohort_counts():
    con = duckdb.connect()
    path = (FIX / "orders.csv").as_posix()
    con.execute(f"CREATE TABLE orders AS SELECT * FROM read_csv('{path}', header = true)")
    df = run_sql(con, "cohort_counts")
    assert {"cohort_month", "month_number", "active_users"} <= set(df.columns)
    df = df.assign(cohort=pd.to_datetime(df["cohort_month"]).dt.strftime("%Y-%m"))
    got = sorted(zip(df["cohort"], df["month_number"].astype(int), df["active_users"].astype(int)))
    assert got == [
        ("2025-01", 0, 2), ("2025-01", 1, 1), ("2025-01", 3, 1),
        ("2025-02", 0, 2), ("2025-02", 1, 1),
        ("2025-03", 0, 1), ("2025-03", 1, 1),
        ("2025-04", 0, 1),
    ]
