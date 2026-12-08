"""SQL-витрины на маленьком примере из tests/fixtures/: тесты проходят, когда запросы в sql/ верны."""
from pathlib import Path

import duckdb
import pandas as pd
import pytest

from src.build_mart import build

FIX = Path(__file__).parent / "fixtures"


@pytest.fixture()
def con():
    con = duckdb.connect()
    for name in ["users", "products", "orders", "order_items"]:
        path = (FIX / f"{name}.csv").as_posix()
        con.execute(f"CREATE TABLE {name} AS SELECT * FROM read_csv('{path}', header = true)")
    yield con
    con.close()


def table(con, name, order_by):
    return con.sql(f"SELECT * FROM {name} ORDER BY {order_by}").df()


def days(col):
    return pd.to_datetime(col).dt.strftime("%Y-%m-%d").tolist()


def test_sales_lines(con):
    build(con, ["sales_lines"])
    df = table(con, "sales_lines", "order_id, product_id")
    need = {"order_id", "order_ts", "order_date", "status", "payment_type", "delivery_type",
            "user_id", "city", "platform", "acquisition_channel",
            "product_id", "category", "subcategory", "seller_id", "qty", "price", "amount"}
    assert need <= set(df.columns), f"нет колонок: {sorted(need - set(df.columns))}"
    assert len(df) == 8, "строк должно быть столько же, сколько в order_items"
    assert df["amount"].tolist() == pytest.approx([200, 60, 50, 200, 100, 45, 30, 190])
    assert df["price"].tolist() == pytest.approx([200, 30, 50, 200, 50, 45, 30, 190])
    assert days(df["order_date"]) == ["2025-03-01"] * 4 + ["2025-03-02"] + ["2025-04-05"] * 3
    assert df.loc[df.order_id == 4, "city"].tolist() == ["Almaty"]
    assert df.loc[df.order_id == 5, "category"].tolist() == ["Fashion", "Electronics"]


def test_kpi_daily(con):
    build(con, ["sales_lines", "kpi_daily"])
    df = table(con, "kpi_daily", "order_date")
    assert days(df["order_date"]) == ["2025-03-01", "2025-03-02", "2025-04-05"]
    assert df["orders"].tolist() == [3, 1, 2]
    assert df["paid_orders"].tolist() == [2, 0, 2]
    assert df["cancelled_orders"].tolist() == [1, 0, 0]
    assert df["returned_orders"].tolist() == [0, 1, 0]
    assert df["buyers"].tolist() == [2, 0, 2]
    assert df["gmv"].tolist() == pytest.approx([510, 100, 265])
    assert df["revenue"].tolist() == pytest.approx([310, 0, 265])
    assert df["aov"][0] == pytest.approx(155)
    assert pd.isna(df["aov"][1]), "aov — NULL в день без оплаченных заказов"
    assert df["aov"][2] == pytest.approx(132.5)
    assert df["cancel_rate"].tolist() == pytest.approx([1 / 3, 0, 0])
    assert df["return_rate"].tolist() == pytest.approx([0, 1, 0])


def test_category_monthly(con):
    build(con, ["sales_lines", "category_monthly"])
    df = table(con, "category_monthly", "month, category")
    assert pd.to_datetime(df["month"]).dt.strftime("%Y-%m").tolist() == ["2025-03", "2025-03", "2025-04", "2025-04"]
    assert df["category"].tolist() == ["Electronics", "Fashion", "Electronics", "Fashion"]
    assert df["paid_orders"].tolist() == [1, 1, 2, 1]
    assert df["items"].tolist() == [3, 1, 2, 1]
    assert df["revenue"].tolist() == pytest.approx([260, 50, 220, 45])
    assert df["revenue_share"].tolist() == pytest.approx([260 / 310, 50 / 310, 220 / 265, 45 / 265])
