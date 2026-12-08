import { useEffect, useState } from 'react';
import { parseUserNumber } from '../../lib/expr';
import { useIsDark } from '../../lib/settings';

// ------------------------------------------------------------------ форматирование

const nfCache = new Map<string, Intl.NumberFormat>();
function nf(opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = JSON.stringify(opts);
  let f = nfCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat('ru-RU', opts);
    nfCache.set(key, f);
  }
  return f;
}

const minus = (s: string) => s.replace('-', '−');

export const fmtInt = (x: number) => minus(nf({ maximumFractionDigits: 0 }).format(x));

export const fmtNum = (x: number, digits = 2) =>
  minus(nf({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x));

/** Доля → проценты: 0.0512 → «5,1%». */
export const fmtPct = (x: number, digits = 1) => `${fmtNum(100 * x, digits)}%`;

/** Знаковые проценты: 0.1 → «+10,0%». */
export const fmtSignedPct = (x: number, digits = 1) =>
  `${x > 0 ? '+' : ''}${fmtNum(100 * x, digits)}%`;

export const fmtCompact = (x: number) =>
  nf({ notation: 'compact', maximumFractionDigits: 1 }).format(x);

/** p-value: «< 0,0001» для очень маленьких. */
export function fmtP(p: number): string {
  if (p < 1e-4) return '< 0,0001';
  return fmtNum(p, p < 0.001 ? 4 : 3);
}

// ------------------------------------------------------------------ ввод

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

/** Число как есть: «0,05», «1/4», «12 500». */
export function parseNum(raw: string): Parsed {
  const r = parseUserNumber(raw);
  return r.ok ? { ok: true, value: r.value } : r;
}

/** Поле «в процентах»: «10» и «10%» → 0.1. */
export function parsePct(raw: string): Parsed {
  const r = parseUserNumber(raw);
  if (!r.ok) return r;
  return { ok: true, value: r.percent ? r.value : r.value / 100 };
}

export function check(p: Parsed, test: (v: number) => boolean, error: string): Parsed {
  if (!p.ok) return p;
  return test(p.value) ? p : { ok: false, error };
}

/** Состояние, которое переживает переход между вкладками и перезагрузку. */
export function usePersistentState<T extends object>(
  key: string,
  initial: T,
): [T, (patch: Partial<T>) => void] {
  const [state, setState] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return { ...initial, ...(JSON.parse(raw) as Partial<T>) };
    } catch {
      /* битая запись или приватный режим */
    }
    return initial;
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      /* приватный режим */
    }
  }, [key, state]);
  return [state, (patch) => setState((s) => ({ ...s, ...patch }))];
}

// ------------------------------------------------------------------ графики

export interface ChartColors {
  grid: string;
  axis: string;
  text: string;
  primary: string;
  secondary: string;
  accent: string;
  muted: string;
  tooltipBg: string;
  tooltipBorder: string;
}

export function useChartColors(): ChartColors {
  const dark = useIsDark();
  return dark
    ? {
        grid: '#1e293b',
        axis: '#475569',
        text: '#94a3b8',
        primary: '#818cf8',
        secondary: '#fbbf24',
        accent: '#f87171',
        muted: '#475569',
        tooltipBg: '#0f172a',
        tooltipBorder: '#334155',
      }
    : {
        grid: '#e2e8f0',
        axis: '#94a3b8',
        text: '#64748b',
        primary: '#4f46e5',
        secondary: '#d97706',
        accent: '#e11d48',
        muted: '#cbd5e1',
        tooltipBg: '#ffffff',
        tooltipBorder: '#e2e8f0',
      };
}

/** «Красивые» деления логарифмической оси: 1, 2, 5 × 10^k в пределах [min, max]. */
export function logTicks(min: number, max: number, mantissas = [1, 2, 5]): number[] {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) {
    for (const m of mantissas) {
      const v = m * 10 ** e;
      if (v >= min * 0.999 && v <= max * 1.001) out.push(v);
    }
  }
  return out;
}
