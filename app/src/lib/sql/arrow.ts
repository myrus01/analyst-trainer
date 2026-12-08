import type { Cell, ColumnInfo, QueryResult } from './types';

/** Номера типов Apache Arrow (enum Type) — сравниваем по typeId, без instanceof. */
const T = {
  Int: 2,
  Float: 3,
  Binary: 4,
  Utf8: 5,
  Bool: 6,
  Decimal: 7,
  Date: 8,
  Time: 9,
  Timestamp: 10,
  Interval: 11,
  List: 12,
  Struct: 13,
  FixedSizeList: 16,
  Map: 17,
  Duration: 18,
  LargeUtf8: 20,
} as const;

interface ArrowFieldLike {
  name: string;
  type: { typeId: number; toString(): string; scale?: number };
}
interface ArrowVectorLike {
  get(i: number): unknown;
}
export interface ArrowTableLike {
  numRows: number;
  schema: { fields: ArrowFieldLike[] };
  getChildAt(i: number): ArrowVectorLike | null;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Дата/время из миллисекунд UTC: '2025-01-02' или '2025-01-02 03:04:05[.123]'. */
export function formatTemporal(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return String(ms);
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const s = d.getUTCSeconds();
  const msPart = d.getUTCMilliseconds();
  if (h === 0 && m === 0 && s === 0 && msPart === 0) return date;
  return `${date} ${pad(h)}:${pad(m)}:${pad(s)}${msPart ? '.' + pad(msPart, 3) : ''}`;
}

function jsonSafe(v: unknown): string {
  const plain =
    v && typeof v === 'object' && 'toJSON' in v && typeof v.toJSON === 'function' ? v.toJSON() : v;
  return JSON.stringify(plain, (_k, x) => {
    if (typeof x === 'bigint') return Number(x);
    if (ArrayBuffer.isView(x)) return Array.from(x as unknown as ArrayLike<number>);
    return x;
  });
}

export function normalizeValue(v: unknown, typeId: number): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return Number(v);
  switch (typeId) {
    case T.Date:
    case T.Timestamp: {
      if (v instanceof Date) return formatTemporal(v.getTime());
      if (typeof v === 'number') return formatTemporal(v);
      return String(v);
    }
    case T.Interval:
    case T.Duration:
    case T.Time:
      return typeof v === 'number' ? v : `interval:${jsonSafe(v)}`;
    case T.List:
    case T.Struct:
    case T.FixedSizeList:
    case T.Map:
      return jsonSafe(v);
    case T.Binary:
      return jsonSafe(v);
    default:
      break;
  }
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  return jsonSafe(v);
}

export function hasUnsupportedTypes(table: ArrowTableLike): boolean {
  return table.schema.fields.some((f) =>
    [T.Interval, T.Duration, T.Time].includes(f.type.typeId as 9 | 11 | 18),
  );
}

/** Arrow-таблица из DuckDB -> строки с примитивами. */
export function arrowToResult(table: ArrowTableLike, elapsedMs: number): QueryResult {
  const fields = table.schema.fields;
  const columns: ColumnInfo[] = fields.map((f) => ({ name: f.name, type: String(f.type) }));
  const vectors = fields.map((_, i) => table.getChildAt(i));
  const rows: Cell[][] = new Array(table.numRows);
  for (let r = 0; r < table.numRows; r++) {
    const row: Cell[] = new Array(fields.length);
    for (let c = 0; c < fields.length; c++) {
      row[c] = normalizeValue(vectors[c]?.get(r), fields[c].type.typeId);
    }
    rows[r] = row;
  }
  return { columns, rows, elapsedMs };
}
