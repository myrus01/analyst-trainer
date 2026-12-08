import schema from '../../content/schema.json';

export interface SchemaColumn {
  name: string;
  type: string;
  description: string;
}
export interface SchemaTable {
  name: string;
  dataset: 'marketplace' | 'subscriptions';
  description: string;
  columns: SchemaColumn[];
}

export const SCHEMA_TABLES = schema.tables as SchemaTable[];
export const DATASETS = schema.datasets;

export const parquetFile = (table: string) => `${table}.parquet`;

/** Таблицы материализуются в памяти DuckDB из зарегистрированных Parquet-буферов. */
export const createTableSql = (table: string) =>
  `CREATE OR REPLACE TABLE ${table} AS SELECT * FROM read_parquet('${parquetFile(table)}')`;

export const DUCKDB_QUERY_CONFIG = { castBigIntToDouble: true, castDecimalToDouble: true } as const;
