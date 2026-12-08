import * as duckdb from '@duckdb/duckdb-wasm';
import ehWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';
import ehWasm from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import { useSyncExternalStore } from 'react';
import { arrowToResult } from '../sql/arrow';
import { createTableSql, DUCKDB_QUERY_CONFIG, parquetFile, SCHEMA_TABLES } from '../sql/setup';
import { splitStatements } from '../sql/split';
import type { QueryResult, SqlEngine } from '../sql/types';

export type EngineState =
  | { kind: 'idle' }
  | { kind: 'loading'; step: string; progress: number }
  | { kind: 'ready'; version: string; loadMs: number }
  | { kind: 'error'; message: string };

/**
 * DuckDB-WASM в браузере (eh-бандл; все файлы локальные — работает офлайн).
 * Parquet из public/data загружаются целиком и материализуются в таблицы в памяти.
 * Каждый запрос выполняется в транзакции с откатом: случайный DROP не сломает данные.
 */
export class BrowserEngine implements SqlEngine {
  state: EngineState = { kind: 'idle' };
  private worker?: Worker;
  private conn?: duckdb.AsyncDuckDBConnection;
  private initPromise?: Promise<void>;
  private queue: Promise<unknown> = Promise.resolve();
  private pendingReject?: (e: Error) => void;
  private listeners = new Set<() => void>();

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };

  private setState(s: EngineState) {
    this.state = s;
    this.listeners.forEach((l) => l());
  }

  ensure(): Promise<void> {
    this.initPromise ??= this.init().catch((e: unknown) => {
      this.initPromise = undefined;
      this.setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
      throw e;
    });
    return this.initPromise;
  }

  private async init(): Promise<void> {
    const t0 = performance.now();
    this.setState({ kind: 'loading', step: 'Запускаю DuckDB…', progress: 0.03 });
    const worker = new Worker(ehWorker);
    const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
    await db.instantiate(ehWasm);
    await db.open({ query: DUCKDB_QUERY_CONFIG });
    const conn = await db.connect();

    const total = SCHEMA_TABLES.length;
    let loaded = 0;
    const base = import.meta.env.BASE_URL;
    this.setState({ kind: 'loading', step: `Загружаю данные (0/${total})`, progress: 0.1 });
    await Promise.all(
      SCHEMA_TABLES.map(async (t) => {
        const file = parquetFile(t.name);
        const res = await fetch(`${base}data/${file}`);
        if (!res.ok) {
          throw new Error(
            `Не удалось загрузить ${file} (HTTP ${res.status}). Сгенерируй данные: make data`,
          );
        }
        await db.registerFileBuffer(file, new Uint8Array(await res.arrayBuffer()));
        loaded++;
        this.setState({
          kind: 'loading',
          step: `Загружаю данные (${loaded}/${total})`,
          progress: 0.1 + 0.5 * (loaded / total),
        });
      }),
    );
    let created = 0;
    for (const t of SCHEMA_TABLES) {
      this.setState({
        kind: 'loading',
        step: `Готовлю таблицу ${t.name}`,
        progress: 0.6 + 0.4 * (created / total),
      });
      await conn.query(createTableSql(t.name));
      await db.dropFile(parquetFile(t.name));
      created++;
    }
    this.worker = worker;
    this.conn = conn;
    this.setState({
      kind: 'ready',
      version: await db.getVersion(),
      loadMs: performance.now() - t0,
    });
  }

  query(sql: string): Promise<QueryResult> {
    const run = async (): Promise<QueryResult> => {
      await this.ensure();
      const conn = this.conn;
      if (!conn) throw new Error('Движок не готов');
      const statements = splitStatements(sql);
      if (statements.length === 0) throw new Error('Пустой запрос: напиши SELECT …');
      const t0 = performance.now();
      await conn.query('BEGIN TRANSACTION');
      try {
        let table: Awaited<ReturnType<typeof conn.query>> | undefined;
        for (const st of statements) table = await conn.query(st);
        if (!table) throw new Error('Пустой запрос');
        return arrowToResult(table, performance.now() - t0);
      } finally {
        await conn.query('ROLLBACK').catch(() => undefined);
      }
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return new Promise<QueryResult>((resolve, reject) => {
      this.pendingReject = reject;
      p.then(resolve, reject);
    });
  }

  /** Остановить долгий запрос: убиваем воркер и поднимаем движок заново. */
  async restart(): Promise<void> {
    this.pendingReject?.(new Error('Выполнение остановлено, движок перезапущен'));
    this.worker?.terminate();
    this.worker = undefined;
    this.conn = undefined;
    this.initPromise = undefined;
    this.queue = Promise.resolve();
    this.setState({ kind: 'idle' });
    await this.ensure();
  }
}

export const engine = new BrowserEngine();

export function useEngineState(): EngineState {
  return useSyncExternalStore(engine.subscribe, () => engine.state);
}
