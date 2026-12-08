/**
 * Мощность и размер выборки для сравнения двух конверсий.
 * Основной метод повторяет statsmodels: размер эффекта Коэна h + NormalIndPower.
 */
import { normCdf, normPpf, normSf } from './distributions';
import type { Alternative } from './tests';

/** Размер эффекта Коэна h = 2·arcsin√p1 − 2·arcsin√p0 (statsmodels.proportion_effectsize(p1, p0)). */
export function cohensH(p1: number, p0: number): number {
  return 2 * Math.asin(Math.sqrt(p1)) - 2 * Math.asin(Math.sqrt(p0));
}

/** Мощность z-теста при эффекте d и «эффективном» n (statsmodels.normal_power). */
export function normalPower(
  effect: number,
  nobs: number,
  alpha: number,
  alternative: Alternative = 'two-sided',
): number {
  const a = alternative === 'two-sided' ? alpha / 2 : alpha;
  const shift = effect * Math.sqrt(nobs);
  let power = 0;
  if (alternative !== 'smaller') power += normSf(normPpf(1 - a) - shift);
  if (alternative !== 'larger') power += normCdf(normPpf(a) - shift);
  return power;
}

/** Мощность для двух независимых групп: n1 в первой, n2 = ratio·n1 (statsmodels.NormalIndPower.power). */
export function normalIndPower(
  effect: number,
  n1: number,
  alpha: number,
  ratio = 1,
  alternative: Alternative = 'two-sided',
): number {
  const nobs = (n1 * ratio) / (1 + ratio);
  return normalPower(effect, nobs, alpha, alternative);
}

/** Минимальный n1, при котором мощность достигает power (как NormalIndPower.solve_power). */
export function solveN1(
  effect: number,
  alpha: number,
  power: number,
  ratio = 1,
  alternative: Alternative = 'two-sided',
): number {
  const f = (n: number) => normalIndPower(effect, n, alpha, ratio, alternative) - power;
  if (effect === 0 || f(1e12) < 0) return Infinity;
  let lo = 1e-6;
  let hi = 2;
  while (f(hi) < 0) {
    lo = hi;
    hi *= 2;
  }
  for (let i = 0; i < 200 && hi - lo > 1e-9 * hi; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) < 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export interface SampleSizeInput {
  /** базовая конверсия контроля */
  p0: number;
  /** ожидаемая конверсия теста */
  p1: number;
  alpha: number;
  power: number;
  /** n_test / n_control */
  ratio?: number;
  alternative?: 'two-sided' | 'one-sided';
}

export interface SampleSizeResult {
  h: number;
  /** n контроля, дробное (как statsmodels) */
  n1Exact: number;
  /** округлено вверх */
  n1: number;
  n2: number;
  /** то же по классической формуле через дисперсии долей — для сравнения */
  n1Classic: number;
}

export function sampleSize(input: SampleSizeInput): SampleSizeResult {
  const { p0, p1, alpha, power } = input;
  const ratio = input.ratio ?? 1;
  const twoSided = (input.alternative ?? 'two-sided') === 'two-sided';
  const h = cohensH(p1, p0);
  // односторонний тест проверяем в сторону ожидаемого эффекта
  const n1Exact = twoSided
    ? solveN1(h, alpha, power, ratio, 'two-sided')
    : solveN1(Math.abs(h), alpha, power, ratio, 'larger');
  const n1 = Math.ceil(n1Exact - 1e-9);
  return {
    h,
    n1Exact,
    n1,
    n2: Math.ceil(n1 * ratio - 1e-9),
    n1Classic: sampleSizeClassic(p0, p1, alpha, power, ratio, twoSided),
  };
}

/**
 * Классическая формула для двух долей:
 * n1 = (z₁₋α/₂·√(p̄q̄(1 + 1/r)) + z₁₋β·√(p0q0 + p1q1/r))² / (p1 − p0)².
 */
export function sampleSizeClassic(
  p0: number,
  p1: number,
  alpha: number,
  power: number,
  ratio = 1,
  twoSided = true,
): number {
  const za = normPpf(1 - (twoSided ? alpha / 2 : alpha));
  const zb = normPpf(power);
  const pbar = (p0 + ratio * p1) / (1 + ratio);
  const num =
    za * Math.sqrt(pbar * (1 - pbar) * (1 + 1 / ratio)) +
    zb * Math.sqrt(p0 * (1 - p0) + (p1 * (1 - p1)) / ratio);
  return (num * num) / (p1 - p0) ** 2;
}

/**
 * Минимальный обнаружимый эффект (абсолютный, в сторону роста) при заданном n1:
 * такой p1 > p0, что мощность равна power. NaN — если недостижимо при p1 ≤ 1.
 */
export function mdeForN1(
  p0: number,
  n1: number,
  alpha: number,
  power: number,
  ratio = 1,
  twoSided = true,
): number {
  const alt: Alternative = twoSided ? 'two-sided' : 'larger';
  const hMax = Math.PI - 2 * Math.asin(Math.sqrt(p0)); // p1 = 1
  if (normalIndPower(hMax, n1, alpha, ratio, alt) < power) return NaN;
  let lo = 0;
  let hi = hMax;
  for (let i = 0; i < 200 && hi - lo > 1e-13; i++) {
    const mid = 0.5 * (lo + hi);
    if (normalIndPower(mid, n1, alpha, ratio, alt) < power) lo = mid;
    else hi = mid;
  }
  const h = 0.5 * (lo + hi);
  const p1 = Math.sin(Math.asin(Math.sqrt(p0)) + h / 2) ** 2;
  return p1 - p0;
}
