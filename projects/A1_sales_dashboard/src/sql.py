"""DuckDB поверх data/raw/*.parquet и запуск SQL-файлов из sql/."""
from __future__ import annotations

import re
from pathlib import Path

import duckdb
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
SQL_DIR = ROOT / "sql"


def connect_raw() -> duckdb.DuckDBPyConnection:
    """Подключение DuckDB, в котором каждая таблица из data/raw/ доступна по имени (orders, users, …)."""
    paths = sorted(RAW.glob("*.parquet"))
    if not paths:
        raise FileNotFoundError("data/raw/ пуст. Сначала выполните: python data/get_data.py")
    con = duckdb.connect()
    for path in paths:
        con.execute(f"CREATE VIEW {path.stem} AS SELECT * FROM read_parquet('{path.as_posix()}')")
    return con


def read_sql(name: str) -> str:
    """Текст запроса из sql/<NN>_<name>.sql; пока в файле только комментарии — NotImplementedError."""
    matches = sorted(SQL_DIR.glob(f"*_{name}.sql"))
    if not matches:
        raise FileNotFoundError(f"нет файла sql/*_{name}.sql")
    sql = matches[0].read_text(encoding="utf-8")
    body = re.sub(r"--[^\n]*", "", re.sub(r"/\*.*?\*/", "", sql, flags=re.S))
    if not body.strip().strip(";").strip():
        raise NotImplementedError(f"{matches[0].name}: запрос ещё не написан")
    return sql


def run_sql(con: duckdb.DuckDBPyConnection, name: str) -> pd.DataFrame:
    """Выполняет sql/<NN>_<name>.sql и возвращает результат как DataFrame."""
    return con.sql(read_sql(name)).df()


def materialize(con: duckdb.DuckDBPyConnection, name: str) -> None:
    """Сохраняет результат sql/<NN>_<name>.sql в таблицу name — следующие запросы могут на неё ссылаться."""
    relation = con.sql(read_sql(name))
    con.execute(f"DROP TABLE IF EXISTS {name}")
    relation.create(name)
