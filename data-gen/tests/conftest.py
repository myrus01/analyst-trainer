from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pandas as pd
import pytest

GEN = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(GEN))

from common import DATA_DIR  # noqa: E402

MARKET = ["users", "sellers", "products", "orders", "order_items", "events", "ab_assignments", "support_tickets"]
SUBS = ["campaigns", "ad_daily", "creatives", "funnel_events", "subscriptions", "payments", "sub_ab_assignments"]


def _ensure(tables: list[str], script: str) -> None:
    if not all((DATA_DIR / f"{t}.parquet").exists() for t in tables):
        subprocess.run([sys.executable, str(GEN / script)], check=True, cwd=GEN)


@pytest.fixture(scope="session")
def mp() -> dict[str, pd.DataFrame]:
    _ensure(MARKET, "generate_marketplace.py")
    return {t: pd.read_parquet(DATA_DIR / f"{t}.parquet") for t in MARKET}


@pytest.fixture(scope="session")
def sb() -> dict[str, pd.DataFrame]:
    _ensure(SUBS, "generate_subscriptions.py")
    return {t: pd.read_parquet(DATA_DIR / f"{t}.parquet") for t in SUBS}
