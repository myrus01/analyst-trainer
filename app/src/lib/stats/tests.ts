/** Статистические тесты и доверительные интервалы (сверены со scipy/statsmodels). */
import { chi2Sf, normCdf, normPpf, normSf, tPpf, tSf } from './distributions';
import type { Rng } from './random';

export type Alternative = 'two-sided' | 'larger' | 'smaller';

/** p-value для z-статистики. larger: H1 «эффект > 0». */
export function pValueZ(z: number, alternative: Alternative = 'two-sided'): number {
  if (alternative === 'larger') return normSf(z);
  if (alternative === 'smaller') return normCdf(z);
  return Math.min(1, 2 * normSf(Math.abs(z)));
}

export interface PropTestResult {
  p1: number;
  p2: number;
  /** p2 − p1 */
  diff: number;
  /** p2 / p1 − 1 */
  lift: number;
  z: number;
  p: number;
  /** Доверительный интервал разницы p2 − p1 (Вальд, без объединения). */
  ci: [number, number];
}

/**
 * z-тест для двух долей: группа 1 — контроль, группа 2 — тест.
 * Стандартная ошибка под H0 — по объединённой доле (как statsmodels.proportions_ztest).
 */
export function twoPropZTest(
  x1: number,
  n1: number,
  x2: number,
  n2: number,
  alpha = 0.05,
  alternative: Alternative = 'two-sided',
): PropTestResult {
  const p1 = x1 / n1;
  const p2 = x2 / n2;
  const pooled = (x1 + x2) / (n1 + n2);
  const se0 = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  const z = (p2 - p1) / se0;
  return {
    p1,
    p2,
    diff: p2 - p1,
    lift: p2 / p1 - 1,
    z,
    p: pValueZ(z, alternative),
    ci: propDiffCI(x1, n1, x2, n2, alpha),
  };
}

/** ДИ Вальда для разницы долей p2 − p1. */
export function propDiffCI(
  x1: number,
  n1: number,
  x2: number,
  n2: number,
  alpha = 0.05,
): [number, number] {
  const p1 = x1 / n1;
  const p2 = x2 / n2;
  const se = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
  const zc = normPpf(1 - alpha / 2);
  return [p2 - p1 - zc * se, p2 - p1 + zc * se];
}

/** ДИ Вальда для одной доли. */
export function propCI(x: number, n: number, alpha = 0.05): [number, number] {
  const p = x / n;
  const h = normPpf(1 - alpha / 2) * Math.sqrt((p * (1 - p)) / n);
  return [p - h, p + h];
}

export interface ChiSquareResult {
  chi2: number;
  df: number;
  p: number;
  expected: number[];
}

/** χ²-критерий согласия (по умолчанию — равные доли), например проверка SRM. */
export function chiSquareGOF(observed: number[], shares?: number[]): ChiSquareResult {
  const total = observed.reduce((s, x) => s + x, 0);
  const w = shares ?? observed.map(() => 1);
  const wSum = w.reduce((s, x) => s + x, 0);
  const expected = w.map((x) => (total * x) / wSum);
  const chi2 = observed.reduce((s, o, i) => s + (o - expected[i]) ** 2 / expected[i], 0);
  const df = observed.length - 1;
  return { chi2, df, p: chi2Sf(chi2, df), expected };
}

export interface Summary {
  n: number;
  mean: number;
  /** Несмещённая дисперсия (ddof = 1). */
  variance: number;
}

export function summarize(values: ArrayLike<number>): Summary {
  const n = values.length;
  let mean = 0;
  let m2 = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    mean += d / (i + 1);
    m2 += d * (values[i] - mean);
  }
  return { n, mean, variance: n > 1 ? m2 / (n - 1) : NaN };
}

export interface WelchResult {
  /** mean2 − mean1 */
  diff: number;
  lift: number;
  se: number;
  t: number;
  df: number;
  p: number;
  ci: [number, number];
}

/** t-тест Уэлча по сводным статистикам: группа 1 — контроль, группа 2 — тест. */
export function welchTTest(a: Summary, b: Summary, alpha = 0.05): WelchResult {
  const va = a.variance / a.n;
  const vb = b.variance / b.n;
  const se = Math.sqrt(va + vb);
  const diff = b.mean - a.mean;
  const t = diff / se;
  const df = (va + vb) ** 2 / (va ** 2 / (a.n - 1) + vb ** 2 / (b.n - 1));
  const tc = tPpf(1 - alpha / 2, df);
  return {
    diff,
    lift: b.mean / a.mean - 1,
    se,
    t,
    df,
    p: Math.min(1, 2 * tSf(Math.abs(t), df)),
    ci: [diff - tc * se, diff + tc * se],
  };
}

export interface MannWhitneyResult {
  /** U для второй выборки (теста), как scipy.stats.mannwhitneyu(test, control). */
  u: number;
  z: number;
  p: number;
}

/** U-критерий Манна — Уитни, асимптотика с поправкой на связи и непрерывность (двусторонний). */
export function mannWhitneyU(
  control: ArrayLike<number>,
  test: ArrayLike<number>,
): MannWhitneyResult {
  const n1 = test.length;
  const n2 = control.length;
  const all: { v: number; g: number }[] = [];
  for (let i = 0; i < n1; i++) all.push({ v: test[i], g: 1 });
  for (let i = 0; i < n2; i++) all.push({ v: control[i], g: 0 });
  all.sort((x, y) => x.v - y.v);
  const n = all.length;
  let r1 = 0;
  let tieTerm = 0;
  for (let i = 0; i < n;) {
    let j = i;
    while (j + 1 < n && all[j + 1].v === all[i].v) j++;
    const rank = (i + j + 2) / 2; // ранги с 1, средний для связей
    const t = j - i + 1;
    tieTerm += t ** 3 - t;
    for (let k = i; k <= j; k++) if (all[k].g === 1) r1 += rank;
    i = j + 1;
  }
  const u1 = r1 - (n1 * (n1 + 1)) / 2;
  const u2 = n1 * n2 - u1;
  const mu = (n1 * n2) / 2;
  const s = Math.sqrt(((n1 * n2) / 12) * (n + 1 - tieTerm / (n * (n - 1))));
  const z = (Math.max(u1, u2) - mu - 0.5) / s;
  return { u: u1, z, p: Math.min(1, 2 * normSf(z)) };
}

export interface BootstrapResult {
  diff: number;
  ci: [number, number];
  iterations: number;
}

/** Перцентильный бутстрап-ДИ для разницы средних mean(test) − mean(control). */
export function bootstrapMeanDiff(
  control: ArrayLike<number>,
  test: ArrayLike<number>,
  rng: Rng,
  iterations = 1000,
  alpha = 0.05,
): BootstrapResult {
  const resampleMean = (x: ArrayLike<number>) => {
    const n = x.length;
    let s = 0;
    for (let i = 0; i < n; i++) s += x[Math.floor(rng() * n)];
    return s / n;
  };
  const diffs = new Float64Array(iterations);
  for (let b = 0; b < iterations; b++) diffs[b] = resampleMean(test) - resampleMean(control);
  diffs.sort();
  const q = (p: number) => {
    const pos = p * (iterations - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(iterations - 1, lo + 1);
    return diffs[lo] + (diffs[hi] - diffs[lo]) * (pos - lo);
  };
  return {
    diff: summarize(test).mean - summarize(control).mean,
    ci: [q(alpha / 2), q(1 - alpha / 2)],
    iterations,
  };
}
