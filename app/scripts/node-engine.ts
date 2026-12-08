/**
 * DuckDB-WASM для Node (blocking-бандл) — тот же движок, что и в браузере.
 * Используется тестами и скриптом запечатывания эталонов.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { arrowToResult, type ArrowTableLike } from '../src/lib/sql/arrow';
import {
  createTableSql,
  DUCKDB_QUERY_CONFIG,
  parquetFile,
  SCHEMA_TABLES,
} from '../src/lib/sql/setup';
import { splitStatements } from '../src/lib/sql/split';
import type { QueryResult, SqlEngine } from '../src/lib/sql/types';

const require = createRequire(import.meta.url);
const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.join(APP_DIR, 'public', 'data');

interface BlockingConn {
  query(sql: string): ArrowTableLike;
}

export class NodeEngine implements SqlEngine {
  private constructor(private conn: BlockingConn) {}

  static async create(): Promise<NodeEngine> {
    const dist = path.dirname(require.resolve('@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs'));
    const duckdb = require('@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs');
    const db = await duckdb.createDuckDB(
      {
        mvp: {
          mainModule: path.join(dist, 'duckdb-mvp.wasm'),
          mainWorker: path.join(dist, 'duckdb-node-mvp.worker.cjs'),
        },
        eh: {
          mainModule: path.join(dist, 'duckdb-eh.wasm'),
          mainWorker: path.join(dist, 'duckdb-node-eh.worker.cjs'),
        },
      },
      new duckdb.VoidLogger(),
      duckdb.NODE_RUNTIME,
    );
    await db.instantiate(() => {});
    db.open({ query: DUCKDB_QUERY_CONFIG });
    const conn: BlockingConn = db.connect();
    for (const t of SCHEMA_TABLES) {
      const file = path.join(DATA_DIR, parquetFile(t.name));
      db.registerFileBuffer(parquetFile(t.name), new Uint8Array(readFileSync(file)));
      conn.query(createTableSql(t.name));
    }
    return new NodeEngine(conn);
  }

  async query(sql: string): Promise<QueryResult> {
    const t0 = performance.now();
    this.conn.query('BEGIN TRANSACTION');
    try {
      const statements = splitStatements(sql);
      if (statements.length === 0) throw new Error('Пустой запрос');
      let table: ArrowTableLike | undefined;
      for (const st of statements) table = this.conn.query(st);
      return arrowToResult(table as ArrowTableLike, performance.now() - t0);
    } finally {
      this.conn.query('ROLLBACK');
    }
  }
}
