"""Общие утилиты генераторов: конфиг, запись Parquet, кодирование эталонных ответов."""
from __future__ import annotations

import base64
import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
import yaml

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
DATA_DIR = REPO / "app" / "public" / "data"
ANSWERS_PATH = ROOT / "answers.enc.json"


def load_config() -> dict[str, Any]:
    return yaml.safe_load((ROOT / "config.yaml").read_text(encoding="utf-8"))


def pick(rng: np.random.Generator, options: dict[str, float], n: int) -> np.ndarray:
    keys = list(options.keys())
    p = np.array(list(options.values()), dtype=float)
    return np.array(keys, dtype=object)[rng.choice(len(keys), size=n, p=p / p.sum())]


def write_parquet(df: pd.DataFrame, name: str) -> Path:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    path = DATA_DIR / f"{name}.parquet"
    table = pa.Table.from_pandas(df, preserve_index=False)
    pq.write_table(
        table,
        path,
        compression="zstd",
        compression_level=9,
        coerce_timestamps="ms",
        allow_truncated_timestamps=True,
    )
    return path


# ---------------------------------------------------------------------------
# Эталонные ответы. Это защита от случайного подглядывания, а не от взлома:
# JSON XOR-ится с потоком sha256(salt:i) и кодируется в base64.
# ---------------------------------------------------------------------------

def _keystream(salt: str, n: int) -> bytes:
    out = bytearray()
    i = 0
    while len(out) < n:
        out += hashlib.sha256(f"{salt}:{i}".encode()).digest()
        i += 1
    return bytes(out[:n])


def _to_builtin(o: Any) -> Any:
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.floating,)):
        return float(o)
    if isinstance(o, (pd.Timestamp,)):
        return o.isoformat()
    if isinstance(o, np.ndarray):
        return o.tolist()
    raise TypeError(f"not serializable: {type(o)}")


def encode_payload(obj: Any, salt: str) -> str:
    raw = json.dumps(obj, ensure_ascii=False, sort_keys=True, default=_to_builtin).encode()
    ks = _keystream(salt, len(raw))
    return base64.b64encode(bytes(a ^ b for a, b in zip(raw, ks))).decode()


def decode_payload(payload: str, salt: str) -> Any:
    raw = base64.b64decode(payload)
    ks = _keystream(salt, len(raw))
    return json.loads(bytes(a ^ b for a, b in zip(raw, ks)).decode())


def save_answers(section: str, obj: dict[str, Any], seed: int) -> None:
    if ANSWERS_PATH.exists():
        data = json.loads(ANSWERS_PATH.read_text(encoding="utf-8"))
    else:
        data = {
            "format": "xor-sha256-base64",
            "note": "Эталонные ответы закодированы, чтобы не подсмотреть случайно. Не расшифровывай до решения.",
            "sections": {},
        }
    salt = f"{section}-{seed}"
    data["sections"][section] = {"salt": salt, "payload": encode_payload(obj, salt)}
    ANSWERS_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def load_answers(section: str) -> dict[str, Any]:
    data = json.loads(ANSWERS_PATH.read_text(encoding="utf-8"))
    s = data["sections"][section]
    return decode_payload(s["payload"], s["salt"])


def sample_in_intervals(
    rng: np.random.Generator, cum_w: np.ndarray, a: np.ndarray, b: np.ndarray
) -> np.ndarray:
    """Сэмплирует индекс дня в [a, b] пропорционально весам дней (cum_w — cumsum весов)."""
    lo = np.where(a > 0, cum_w[np.maximum(a - 1, 0)], 0.0)
    hi = cum_w[b]
    u = lo + rng.random(len(a)) * (hi - lo)
    return np.minimum(np.searchsorted(cum_w, u, side="right"), b)
