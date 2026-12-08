import { plural } from '../format';
import type { Cell, QueryResult } from './types';

export type CompareCode = 'ok' | 'columns' | 'rows' | 'values' | 'order';

export interface CompareOutcome {
  ok: boolean;
  code: CompareCode;
  message: string;
  /** Индексы строк пользователя (в исходном порядке), которых нет в эталоне. */
  wrongUserRows: number[];
  /** Сколько строк эталона не нашли пары. */
  missingCount: number;
  /** Числа отличаются чуть-чуть — похоже на округление. */
  nearMiss: boolean;
}

/** Абсолютный допуск для небольших чисел и относительный — для больших. */
export const BASE_TOLERANCE = 1e-6;
const MAX_DECIMALS = 6;

/** Сколько знаков после запятой у числа (Infinity, если больше MAX_DECIMALS). */
export function decimalsOf(x: number): number {
  if (!Number.isFinite(x)) return 0;
  for (let d = 0; d <= MAX_DECIMALS; d++) {
    const scaled = x * 10 ** d;
    if (Math.abs(scaled - Math.round(scaled)) <= 1e-9 * Math.max(1, Math.abs(scaled))) return d;
  }
  return Infinity;
}

/** Для каждой колонки эталона: до скольких знаков он округлён (Infinity — не округлён). */
export function columnPrecisions(rows: Cell[][], ncols: number): number[] {
  const prec = new Array<number>(ncols).fill(0);
  for (const row of rows) {
    for (let c = 0; c < ncols; c++) {
      const v = row[c];
      if (typeof v === 'number') prec[c] = Math.max(prec[c], decimalsOf(v));
    }
  }
  return prec;
}

/** Булевы значения сравниваем как 1/0, -0 приводим к 0. */
function canon(v: Cell): Cell {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' && Object.is(v, -0)) return 0;
  return v;
}

export function tolerance(ref: number, other: number, precision: number): number {
  const rel = BASE_TOLERANCE * Math.max(1, Math.abs(ref), Math.abs(other));
  if (!Number.isFinite(precision)) return rel;
  // эталон округлён до k знаков: принимаем значение, которое округляется так же
  return Math.max(rel, 0.5 * 10 ** -precision * (1 + 1e-9));
}

function rank(v: Cell): number {
  if (v === null) return 0;
  if (typeof v === 'number') return 1;
  return 2;
}

function cellCmp(a: Cell, b: Cell, precision: number): number {
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) || Number.isNaN(b)) {
      return Number.isNaN(a) && Number.isNaN(b) ? 0 : Number.isNaN(a) ? -1 : 1;
    }
    // целые (счётчики, суммы целых цен) сравниваем точно: их сумма в double не зависит от порядка
    if (Number.isInteger(a) && Number.isInteger(b)) return a === b ? 0 : a < b ? -1 : 1;
    if (Math.abs(a - b) <= tolerance(b, a, precision)) return 0;
    return a < b ? -1 : 1;
  }
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  return 0;
}

function rowCmp(a: Cell[], b: Cell[], prec: number[]): number {
  for (let c = 0; c < prec.length; c++) {
    const r = cellCmp(a[c], b[c], prec[c]);
    if (r !== 0) return r;
  }
  return 0;
}

interface Diff {
  wrongUser: number[];
  missing: number;
  nearMiss: boolean;
}

/** Сравнение как мультимножеств: сортируем и идём двумя указателями. */
function multisetDiff(user: Cell[][], ref: Cell[][], prec: number[]): Diff {
  const u = user.map((row, i) => ({ row, i })).sort((x, y) => rowCmp(x.row, y.row, prec));
  const r = [...ref].sort((x, y) => rowCmp(x, y, prec));
  const wrongUser: number[] = [];
  let missing = 0;
  let i = 0;
  let j = 0;
  while (i < u.length && j < r.length) {
    const c = rowCmp(u[i].row, r[j], prec);
    if (c === 0) {
      i++;
      j++;
    } else if (c < 0) {
      wrongUser.push(u[i++].i);
    } else {
      j++;
      missing++;
    }
  }
  while (i < u.length) wrongUser.push(u[i++].i);
  missing += r.length - j;
  return { wrongUser: wrongUser.sort((a, b) => a - b), missing, nearMiss: false };
}

/** Есть ли пара строк, где отличаются только числа и не больше чем на 1%. */
function detectNearMiss(user: Cell[][], ref: Cell[][], prec: number[]): boolean {
  const n = Math.min(user.length, ref.length, 200);
  for (let k = 0; k < n; k++) {
    const a = user[k];
    const b = ref[k];
    let numericDiff = false;
    let otherwiseEqual = true;
    for (let c = 0; c < prec.length; c++) {
      if (cellCmp(a[c], b[c], prec[c]) === 0) continue;
      const x = a[c];
      const y = b[c];
      if (
        typeof x === 'number' &&
        typeof y === 'number' &&
        Math.abs(x - y) <= 0.01 * Math.max(1e-9, Math.abs(y))
      ) {
        numericDiff = true;
      } else {
        otherwiseEqual = false;
        break;
      }
    }
    if (numericDiff && otherwiseEqual) return true;
  }
  return false;
}

export function rowsWord(n: number): string {
  return `${n} ${plural(n, 'строка', 'строки', 'строк')}`;
}

/**
 * Сравнивает результат пользователя с эталоном:
 * имена колонок игнорируются, порядок строк учитывается только при ordered,
 * числа — с допуском 1e-6 (относительным для больших чисел); если эталон округлён
 * до k знаков, принимается любое значение, которое округляется так же.
 */
export function compareResults(
  user: QueryResult,
  ref: QueryResult,
  ordered: boolean,
): CompareOutcome {
  const ncols = ref.columns.length;
  if (user.columns.length !== ncols) {
    return {
      ok: false,
      code: 'columns',
      message: `Неверное число колонок: у тебя ${user.columns.length}, ожидается ${ncols}.`,
      wrongUserRows: [],
      missingCount: 0,
      nearMiss: false,
    };
  }
  const prec = columnPrecisions(ref.rows, ncols);
  const u = user.rows.map((row) => row.map(canon));
  const r = ref.rows.map((row) => row.map(canon));
  const diff = multisetDiff(u, r, prec);
  const sameSet = diff.wrongUser.length === 0 && diff.missing === 0;

  if (u.length !== r.length) {
    return {
      ok: false,
      code: 'rows',
      message: `Неверное число строк: у тебя ${u.length}, ожидается ${r.length}.`,
      wrongUserRows: diff.wrongUser,
      missingCount: diff.missing,
      nearMiss: false,
    };
  }

  if (ordered) {
    const wrongPos: number[] = [];
    for (let k = 0; k < u.length; k++) if (rowCmp(u[k], r[k], prec) !== 0) wrongPos.push(k);
    if (wrongPos.length === 0) {
      return {
        ok: true,
        code: 'ok',
        message: 'Верно!',
        wrongUserRows: [],
        missingCount: 0,
        nearMiss: false,
      };
    }
    if (sameSet) {
      return {
        ok: false,
        code: 'order',
        message:
          'Строки верные, но порядок не тот — проверь ORDER BY и правило для равных значений.',
        wrongUserRows: wrongPos,
        missingCount: 0,
        nearMiss: false,
      };
    }
    const nearMiss = detectNearMiss(u, r, prec);
    return {
      ok: false,
      code: 'values',
      message: `${rowsWord(wrongPos.length)} из ${u.length} не совпадают с эталоном (подсвечены).`,
      wrongUserRows: wrongPos,
      missingCount: diff.missing,
      nearMiss,
    };
  }

  if (sameSet) {
    return {
      ok: true,
      code: 'ok',
      message: 'Верно!',
      wrongUserRows: [],
      missingCount: 0,
      nearMiss: false,
    };
  }
  const us = [...u].sort((x, y) => rowCmp(x, y, prec));
  const rs = [...r].sort((x, y) => rowCmp(x, y, prec));
  return {
    ok: false,
    code: 'values',
    message: `${rowsWord(diff.wrongUser.length)} из ${u.length} не совпадают с эталоном (подсвечены).`,
    wrongUserRows: diff.wrongUser,
    missingCount: diff.missing,
    nearMiss: detectNearMiss(us, rs, prec),
  };
}
