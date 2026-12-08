/**
 * Проверка ответов в задачах на расчёт метрик.
 * Поля с «%» принимают проценты («7,06» и «7,06%» — одно и то же); деньги и коэффициенты — числа.
 * Допуск по умолчанию: ±0,05 п.п. для процентов, ±0,1% от эталона для остального.
 */
import { parseUserNumber } from '../../lib/expr';
import type { MetricAnswerField } from './types';

export const DEFAULT_PCT_TOL = 0.0005;
export const DEFAULT_REL_TOL = 0.001;

export function fieldTolerance(f: MetricAnswerField, expected: number): number {
  const abs = f.tol ?? (f.unit === '%' ? DEFAULT_PCT_TOL : 0);
  const rel = f.rel ?? (f.unit === '%' ? 0 : DEFAULT_REL_TOL);
  return Math.max(abs, rel * Math.abs(expected));
}

const pp = (x: number) => (x * 100).toLocaleString('ru-RU', { maximumFractionDigits: 3 });

/** «допуск ±0,05 п.п.» — показывается под полем. */
export function toleranceLabel(f: MetricAnswerField): string {
  const parts: string[] = [];
  const abs = f.tol ?? (f.unit === '%' ? DEFAULT_PCT_TOL : 0);
  const rel = f.rel ?? (f.unit === '%' ? 0 : DEFAULT_REL_TOL);
  if (abs > 0) parts.push(f.unit === '%' ? `±${pp(abs)} п.п.` : `±${abs.toLocaleString('ru-RU')}`);
  if (rel > 0) parts.push(`±${pp(rel)}%`);
  return parts.length ? `допуск ${parts.join(' или ')}` : 'точное значение';
}

export type ParsedAnswer = { ok: true; value: number } | { ok: false; error: string };

export function parseAnswer(raw: string, unit: MetricAnswerField['unit']): ParsedAnswer | null {
  const s = raw.trim();
  if (!s) return null;
  const r = parseUserNumber(s);
  if (!r.ok) return r;
  if (unit === '%') return { ok: true, value: r.percent ? r.value : r.value / 100 };
  if (r.percent) return { ok: false, error: 'Здесь ответ не в процентах — введи число' };
  return { ok: true, value: r.value };
}

export interface AnswerCheck {
  status: 'ok' | 'bad' | 'empty';
  error?: string;
  /** В поле с % ввели долю: 0,07 вместо 7%. */
  percentHint?: boolean;
  /** Мимо допуска, но рядом (до 5 допусков) — вероятно, округление или граница периода. */
  near?: boolean;
}

export function checkAnswer(f: MetricAnswerField, raw: string, expected: number): AnswerCheck {
  const r = parseAnswer(raw, f.unit);
  if (r === null) return { status: 'empty' };
  if (!r.ok) return { status: 'bad', error: r.error };
  const tol = fieldTolerance(f, expected) + 1e-12 * Math.max(1, Math.abs(expected));
  const diff = Math.abs(r.value - expected);
  if (diff <= tol) return { status: 'ok' };
  const res: AnswerCheck = { status: 'bad' };
  if (
    f.unit === '%' &&
    !raw.includes('%') &&
    Math.abs(r.value * 100 - expected) <= tol &&
    Math.abs(expected) > 1e-4
  ) {
    res.percentHint = true;
  } else if (diff <= 5 * tol) res.near = true;
  return res;
}

/** Эталон в том виде, в каком его показывают после решения. */
export function formatAnswer(f: MetricAnswerField, x: number): string {
  switch (f.unit) {
    case '%':
      return `${(x * 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 })}%`;
    case '₸':
      return `${x.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ₸`;
    case '$':
      return `$${x.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    default:
      return x.toLocaleString('ru-RU', { maximumFractionDigits: 3 });
  }
}
