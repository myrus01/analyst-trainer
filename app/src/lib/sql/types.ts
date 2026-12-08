/** Значение ячейки результата после нормализации (даты — ISO-строки). */
export type Cell = string | number | boolean | null;

export interface ColumnInfo {
  name: string;
  type: string;
}

export interface QueryResult {
  columns: ColumnInfo[];
  rows: Cell[][];
  elapsedMs: number;
}

export interface SqlEngine {
  query(sql: string): Promise<QueryResult>;
}
