import { sha256Hex } from '../crypto';
import type { Cell, QueryResult } from './types';

function canonCell(v: Cell): Cell {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return String(v);
    const x = Number(v.toPrecision(12));
    return Object.is(x, -0) ? 0 : x;
  }
  return v;
}

/** Каноническое представление результата: без имён колонок, строки отсортированы, если порядок не важен. */
export function canonicalResult(result: QueryResult, ordered: boolean): string {
  const rows = result.rows.map((r) => JSON.stringify(r.map(canonCell)));
  if (!ordered) rows.sort();
  return `${result.columns.length}|${rows.join('\n')}`;
}

export function resultHash(result: QueryResult, ordered: boolean): Promise<string> {
  return sha256Hex(canonicalResult(result, ordered));
}
