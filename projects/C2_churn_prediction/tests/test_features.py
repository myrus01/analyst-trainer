"""Признаки: проверяются форма, типы и отсутствие утечки из будущего (сами признаки — свои)."""
from datetime import date

import pandas as pd
import pytest

from src.features import build_features

CUTOFF = pd.Timestamp("2025-07-01")
USERS = pd.Index([3, 1, 2], name="user_id")


def make_tables():
    users = pd.DataFrame({
        "user_id": [1, 2, 3],
        "signup_date": [date(2024, 5, 1), date(2025, 1, 10), date(2025, 3, 3)],
        "city": ["Almaty", "Astana", "Almaty"],
        "platform": ["android", "ios", "web"],
        "age_group": ["25-34", "18-24", "35-44"],
        "acquisition_channel": ["organic", "meta_ads", "referral"],
    })
    orders = pd.DataFrame({
        "order_id": [1, 2, 3, 4, 5],
        "user_id": [1, 1, 2, 3, 3],
        "order_ts": pd.to_datetime(["2025-04-01 00:00", "2025-06-20 00:00", "2025-05-05 00:00", "2025-06-01 00:00",
                                "2025-06-30 22:00"]),
        "status": ["paid", "paid", "cancelled", "paid", "returned"],
        "payment_type": ["card", "red", "card", "installment", "card"],
        "delivery_type": ["courier", "pickup", "courier", "postomat", "courier"],
    })
    order_items = pd.DataFrame({
        "order_id": [1, 1, 2, 3, 4, 5],
        "product_id": [10, 11, 12, 10, 13, 11],
        "qty": [1, 2, 1, 1, 1, 3],
        "price": [200.0, 50.0, 30.0, 200.0, 75.0, 50.0],
    })
    events = pd.DataFrame({
        "event_id": [1, 2, 3, 4, 5, 6],
        "user_id": [1, 1, 2, 3, 3, 3],
        "event_ts": pd.to_datetime(["2025-06-19", "2025-06-20", "2025-05-05", "2025-06-01", "2025-06-15", "2025-06-30"]),
        "event_name": ["app_open", "purchase", "checkout", "purchase", "view_item", "add_to_cart"],
        "platform": ["android", "android", "ios", "web", "web", "web"],
        "app_version": ["5.1", "5.1", "5.2", "web", "web", "web"],
    })
    tickets = pd.DataFrame({
        "ticket_id": [1, 2],
        "user_id": [2, 3],
        "created_ts": pd.to_datetime(["2025-05-06", "2025-06-29"]),
        "topic": ["payment", "delivery"],
        "csat": [2, 4],
        "resolved_hours": [30.0, 5.5],
    })
    return {"users": users, "orders": orders, "order_items": order_items,
            "events": events, "support_tickets": tickets}


def with_future(tables):
    """Те же таблицы плюс строки не раньше CUTOFF и новый пользователь, пришедший после среза."""
    t = {k: v.copy() for k, v in tables.items()}
    t["users"] = pd.concat([t["users"], pd.DataFrame({
        "user_id": [4], "signup_date": [date(2025, 8, 1)], "city": ["Almaty"], "platform": ["android"],
        "age_group": ["25-34"], "acquisition_channel": ["organic"]})], ignore_index=True)
    t["orders"] = pd.concat([t["orders"], pd.DataFrame({
        "order_id": [6, 7, 8], "user_id": [1, 2, 4],
        "order_ts": pd.to_datetime(["2025-07-01", "2025-07-20", "2025-08-02"]),
        "status": ["paid", "paid", "paid"], "payment_type": ["card"] * 3,
        "delivery_type": ["courier"] * 3})], ignore_index=True)
    t["order_items"] = pd.concat([t["order_items"], pd.DataFrame({
        "order_id": [6, 7, 8], "product_id": [10, 12, 10], "qty": [5, 1, 2],
        "price": [200.0, 30.0, 200.0]})], ignore_index=True)
    t["events"] = pd.concat([t["events"], pd.DataFrame({
        "event_id": [7, 8, 9], "user_id": [1, 3, 4],
        "event_ts": pd.to_datetime(["2025-07-01", "2025-07-03", "2025-08-02"]),
        "event_name": ["app_open", "app_open", "purchase"], "platform": ["android", "web", "android"],
        "app_version": ["5.2", "web", "5.2"]})], ignore_index=True)
    t["support_tickets"] = pd.concat([t["support_tickets"], pd.DataFrame({
        "ticket_id": [3, 4], "user_id": [1, 4],
        "created_ts": pd.to_datetime(["2025-07-02", "2025-08-03"]), "topic": ["return", "app"],
        "csat": [1, 5], "resolved_hours": [80.0, 1.0]})], ignore_index=True)
    return t


@pytest.fixture()
def tables():
    return make_tables()


def test_shape_and_index(tables):
    f = build_features(tables, CUTOFF, USERS)
    assert list(f.index) == list(USERS), "индекс — users в том же порядке"
    assert f.shape[1] >= 1


def test_column_types(tables):
    f = build_features(tables, CUTOFF, USERS)
    for col, dtype in f.dtypes.items():
        ok = (pd.api.types.is_numeric_dtype(dtype) or pd.api.types.is_bool_dtype(dtype)
              or isinstance(dtype, pd.CategoricalDtype))
        assert ok, f"{col}: {dtype} — нужен числовой, булев или категориальный тип"


def test_no_leakage_from_future(tables):
    now = build_features(tables, CUTOFF, USERS)
    later = build_features(with_future(tables), CUTOFF, USERS)
    pd.testing.assert_frame_equal(now, later, check_categorical=False)
