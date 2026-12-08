/** Распределения: нормальное, t, χ², биномиальное, Пуассона, геометрическое, гипергеометрическое. */
import { betaInc, gammaP, gammaQ, lgamma } from './special';

// ------------------------------------------------------------------ комбинаторика

/** n! (для n > 170 — Infinity). */
export function fact(n: number): number {
  if (!Number.isInteger(n) || n < 0) return NaN;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

/** Число сочетаний C(n, k). Точно, пока результат < 2^53. */
export function comb(n: number, k: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(k)) return NaN;
  if (k < 0 || k > n) return 0;
  const kk = Math.min(k, n - k);
  if (kk > 300) return Math.round(Math.exp(logComb(n, kk)));
  let r = 1;
  for (let i = 1; i <= kk; i++) r = (r * (n - kk + i)) / i;
  return r > 2 ** 53 ? r : Math.round(r);
}

/** Число размещений A(n, k) = n! / (n − k)!. */
export function perm(n: number, k: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(k)) return NaN;
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r *= n - i;
  return r;
}

export function logComb(n: number, k: number): number {
  return lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);
}

/** Гармоническое число H_n = 1 + 1/2 + … + 1/n. */
export function harmonic(n: number): number {
  let s = 0;
  for (let i = 1; i <= n; i++) s += 1 / i;
  return s;
}

// ------------------------------------------------------------------ нормальное

const SQRT2PI = Math.sqrt(2 * Math.PI);

export function normPdf(x: number, mu = 0, sigma = 1): number {
  const z = (x - mu) / sigma;
  return Math.exp(-0.5 * z * z) / (SQRT2PI * sigma);
}

/** Φ(z) — функция распределения N(0, 1); точна и в хвостах. */
export function normCdf(x: number, mu = 0, sigma = 1): number {
  const z = (x - mu) / sigma;
  if (Number.isNaN(z)) return NaN;
  const tail = 0.5 * gammaQ(0.5, 0.5 * z * z);
  return z < 0 ? tail : 1 - tail;
}

/** 1 − Φ(z) без потери точности в правом хвосте. */
export function normSf(x: number, mu = 0, sigma = 1): number {
  return normCdf(-(x - mu) / sigma);
}

const A = [
  -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2,
  -3.066479806614716e1, 2.506628277459239,
];
const B = [
  -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1,
  -1.328068155288572e1,
];
const C = [
  -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734,
  4.374664141464968, 2.938163982698783,
];
const D = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];

/** Квантиль N(0, 1): Φ⁻¹(p). Приближение Акклама + уточнение Галлея. */
export function normPpf(p: number, mu = 0, sigma = 1): number {
  if (Number.isNaN(p) || p < 0 || p > 1) return NaN;
  if (p === 0) return -Infinity;
  if (p === 1) return Infinity;
  return mu + sigma * stdNormPpf(p);
}

function stdNormPpf(p: number): number {
  if (p > 0.5) return -stdNormPpf(1 - p); // 1 − p вычисляется точно для p ∈ [0.5, 1]
  let x: number;
  if (p < 0.02425) {
    const q = Math.sqrt(-2 * Math.log(p));
    x =
      (((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5]) /
      ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1);
  } else {
    const q = p - 0.5;
    const r = q * q;
    x =
      ((((((A[0] * r + A[1]) * r + A[2]) * r + A[3]) * r + A[4]) * r + A[5]) * q) /
      (((((B[0] * r + B[1]) * r + B[2]) * r + B[3]) * r + B[4]) * r + 1);
  }
  for (let i = 0; i < 3; i++) {
    const e = normCdf(x) - p;
    const u = e * SQRT2PI * Math.exp(0.5 * x * x);
    const dx = u / (1 + (x * u) / 2);
    x -= dx;
    if (Math.abs(dx) < 1e-15 * Math.max(1, Math.abs(x))) break;
  }
  return x;
}

// ------------------------------------------------------------------ t и χ²

export function tCdf(t: number, df: number): number {
  if (Number.isNaN(t) || !(df > 0)) return NaN;
  if (!Number.isFinite(t)) return t > 0 ? 1 : 0;
  if (!Number.isFinite(df)) return normCdf(t);
  const tail = 0.5 * betaInc(df / 2, 0.5, df / (df + t * t));
  return t > 0 ? 1 - tail : tail;
}

export function tSf(t: number, df: number): number {
  return tCdf(-t, df);
}

/** Квантиль t-распределения (бисекция по монотонной tCdf). */
export function tPpf(p: number, df: number): number {
  if (Number.isNaN(p) || p < 0 || p > 1 || !(df > 0)) return NaN;
  if (p === 0) return -Infinity;
  if (p === 1) return Infinity;
  if (p === 0.5) return 0;
  if (!Number.isFinite(df)) return normPpf(p);
  if (p > 0.5) return -tPpf(1 - p, df);
  let lo = Math.min(-1, normPpf(p) * 1.5);
  let hi = 0;
  while (tCdf(lo, df) > p) {
    hi = lo;
    lo *= 2;
    if (lo < -1e300) return -Infinity;
  }
  for (let i = 0; i < 300; i++) {
    const mid = 0.5 * (lo + hi);
    if (tCdf(mid, df) > p) hi = mid;
    else lo = mid;
    if (hi - lo <= 1e-15 * Math.max(1, Math.abs(mid))) break;
  }
  return 0.5 * (lo + hi);
}

export function chi2Cdf(x: number, k: number): number {
  return x <= 0 ? 0 : gammaP(k / 2, x / 2);
}

export function chi2Sf(x: number, k: number): number {
  return x <= 0 ? 1 : gammaQ(k / 2, x / 2);
}

// ------------------------------------------------------------------ дискретные

export function binomPmf(k: number, n: number, p: number): number {
  if (!Number.isInteger(k) || k < 0 || k > n) return 0;
  if (p <= 0) return k === 0 ? 1 : 0;
  if (p >= 1) return k === n ? 1 : 0;
  return Math.exp(logComb(n, k) + k * Math.log(p) + (n - k) * Math.log1p(-p));
}

/** P(X ≤ k), X ~ Bin(n, p). */
export function binomCdf(k: number, n: number, p: number): number {
  const kk = Math.floor(k);
  if (kk < 0) return 0;
  if (kk >= n) return 1;
  return betaInc(n - kk, kk + 1, 1 - p);
}

export function poisPmf(k: number, lambda: number): number {
  if (!Number.isInteger(k) || k < 0) return 0;
  if (lambda === 0) return k === 0 ? 1 : 0;
  return Math.exp(k * Math.log(lambda) - lambda - lgamma(k + 1));
}

/** P(X ≤ k), X ~ Poisson(λ). */
export function poisCdf(k: number, lambda: number): number {
  const kk = Math.floor(k);
  if (kk < 0) return 0;
  return gammaQ(kk + 1, lambda);
}

/** P(X = k), X — номер первого успеха (k ≥ 1), как scipy.stats.geom. */
export function geomPmf(k: number, p: number): number {
  if (!Number.isInteger(k) || k < 1) return 0;
  return (1 - p) ** (k - 1) * p;
}

/** P(X = k): k «успехов» в выборке n без возвращения из N, где K «успехов». */
export function hyperPmf(k: number, N: number, K: number, n: number): number {
  if (!Number.isInteger(k) || k < Math.max(0, n - (N - K)) || k > Math.min(n, K)) return 0;
  return Math.exp(logComb(K, k) + logComb(N - K, n - k) - logComb(N, n));
}

export function hyperCdf(k: number, N: number, K: number, n: number): number {
  let s = 0;
  for (let i = Math.max(0, n - (N - K)); i <= Math.min(Math.floor(k), n, K); i++) {
    s += hyperPmf(i, N, K, n);
  }
  return Math.min(1, s);
}
