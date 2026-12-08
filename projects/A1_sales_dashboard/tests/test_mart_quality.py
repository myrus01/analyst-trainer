"""Сверка собранных витрин data/mart/ с исходными таблицами; тесты пропускаются, пока витрины не собраны."""
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]


def read(folder, name):
    path = ROOT / "data" / folder / f"{name}.parquet"
    if not path.exists():
        pytest.skip(f"нет {path.relative_to(ROOT).as_posix()} — сначала python src/build_mart.py")
    return pd.read_parquet(path)


def test_sales_lines_keep_all_rows():
    assert len(read("mart", "sales_lines")) == len(read("raw", "order_items"))


def test_kpi_daily_is_consistent():
    kpi = read("mart", "kpi_daily")
    assert kpi["order_date"].is_unique
    by_status = kpi["paid_orders"] + kpi["cancelled_orders"] + kpi["returned_orders"]
    assert (by_status == kpi["orders"]).all()
    assert (kpi["revenue"] <= kpi["gmv"] + 1e-6).all()
    assert kpi["cancel_rate"].between(0, 1).all() and kpi["return_rate"].between(0, 1).all()


def test_category_monthly_matches_kpi_daily():
    cat = read("mart", "category_monthly")
    kpi = read("mart", "kpi_daily")
    assert cat.groupby("month")["revenue_share"].sum().to_numpy() == pytest.approx(1.0)
    assert cat["revenue"].sum() == pytest.approx(kpi["revenue"].sum(), rel=1e-9)
