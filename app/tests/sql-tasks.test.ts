/**
 * Все эталоны SQL-задач проходят собственную проверку на реальных данных
 * в том же движке (DuckDB-WASM), что и приложение.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { NodeEngine } from '../scripts/node-engine';
import { unsealText } from '../src/lib/crypto';
import { compareResults } from '../src/lib/sql/compare';
import { resultHash } from '../src/lib/sql/hash';
import type { Cell, QueryResult } from '../src/lib/sql/types';
import { SQL_TASKS } from '../src/modules/sql/tasks';
import { solutionSalt } from '../src/modules/sql/types';
import { validateTask } from '../src/modules/sql/validate';

let engine: NodeEngine;
const refs = new Map<string, QueryResult>();

beforeAll(async () => {
  engine = await NodeEngine.create();
  for (const t of SQL_TASKS) {
    refs.set(t.id, await engine.query(await unsealText(t.solution_enc, solutionSalt(t.id))));
  }
});

describe('набор задач', () => {
  it('40 задач: 10 A, 18 B, 12 C', () => {
    const by = (l: string) => SQL_TASKS.filter((t) => t.level === l).length;
    expect(SQL_TASKS.length).toBe(40);
    expect([by('A'), by('B'), by('C')]).toEqual([10, 18, 12]);
  });

  it('уникальные id и корректная структура', () => {
    expect(new Set(SQL_TASKS.map((t) => t.id)).size).toBe(SQL_TASKS.length);
    for (const t of SQL_TASKS) expect(validateTask(t), t.id).toEqual([]);
  });

  it('в файлах нет открытых эталонов', () => {
    for (const t of SQL_TASKS) {
      expect(t.solution, t.id).toBeUndefined();
      expect(t.solution_enc, t.id).not.toMatch(/SELECT|FROM/i);
    }
  });
});

describe.each(SQL_TASKS.map((t) => [t.id, t] as const))('эталон %s', (id, task) => {
  const ref = () => refs.get(id) as QueryResult;

  it('совпадает с expected_result_hash', async () => {
    expect(await resultHash(ref(), task.ordered)).toBe(task.expected_result_hash);
    expect(ref().columns.length).toBe(task.expected_columns.length);
    expect(ref().rows.length).toBeGreaterThan(0);
  });

  it('проходит собственную проверку и устойчив к именам колонок', () => {
    const renamed: QueryResult = {
      ...ref(),
      columns: ref().columns.map((c, i) => ({ ...c, name: `col_${i}` })),
    };
    expect(compareResults(renamed, ref(), task.ordered).ok).toBe(true);
  });

  it('порядок строк учитывается только при ordered', () => {
    const reversed: QueryResult = { ...ref(), rows: [...ref().rows].reverse() };
    const out = compareResults(reversed, ref(), task.ordered);
    const distinct = new Set(ref().rows.map((r) => JSON.stringify(r))).size > 1;
    if (!task.ordered || !distinct) expect(out.ok).toBe(true);
    else expect(out.code).toBe('order');
  });

  it('ловит потерю строки, лишнюю колонку и искажённое число', () => {
    const rows = ref().rows;
    expect(compareResults({ ...ref(), rows: rows.slice(0, -1) }, ref(), task.ordered).ok).toBe(
      false,
    );
    const wide: QueryResult = {
      ...ref(),
      columns: [...ref().columns, { name: 'extra', type: 'x' }],
      rows: rows.map((r) => [...r, 1]),
    };
    expect(compareResults(wide, ref(), task.ordered).code).toBe('columns');
    const ci = rows[0].findIndex((v) => typeof v === 'number' && v !== 0);
    if (ci >= 0) {
      const bad: Cell[][] = rows.map((r, k) =>
        k === 0 ? r.map((v, j) => (j === ci ? (v as number) * 1.05 + 1 : v)) : r,
      );
      expect(compareResults({ ...ref(), rows: bad }, ref(), task.ordered).ok).toBe(false);
    }
  });
});

describe('движок', () => {
  it('изменения схемы из пользовательского запроса откатываются', async () => {
    await engine.query('DROP TABLE users');
    const r = await engine.query('SELECT COUNT(*) FROM users');
    expect(r.rows[0][0]).toBe(50000);
  });

  it('при нескольких операторах возвращается результат последнего', async () => {
    const r = await engine.query('CREATE TEMP TABLE t AS SELECT 41 AS x; SELECT x + 1 FROM t;');
    expect(r.rows).toEqual([[42]]);
  });
});
