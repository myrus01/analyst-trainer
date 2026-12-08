/** Воспроизводимый генератор случайных чисел и семплеры для симулятора и задач. */
import { binomPmf } from './distributions';

export type Rng = () => number;

/** mulberry32: быстрый 32-битный PRNG с зерном; значения в [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Случайное зерно из криптографического источника (если есть). */
export function randomSeed(): number {
  const c = globalThis.crypto;
  if (c?.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0];
  return Math.floor(Math.random() * 2 ** 32);
}

/** Целое из [min, max] включительно. */
export function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Стандартное нормальное (Бокс — Мюллер). */
export function randNormal(rng: Rng): number {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/**
 * Точный семплер Bin(n, p): обратная функция распределения.
 * При малом n·p — поиск от нуля, иначе — поочерёдно в обе стороны от моды (O(√npq)).
 */
export function randBinomial(rng: Rng, n: number, p: number): number {
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  if (p > 0.5) return n - randBinomial(rng, n, 1 - p);
  const s = p / (1 - p);
  let u = rng();
  if (n * p < 25) {
    let pk = Math.exp(n * Math.log1p(-p));
    let k = 0;
    while (u > pk && k < n) {
      u -= pk;
      pk *= (s * (n - k)) / (k + 1);
      k++;
    }
    return k;
  }
  const mode = Math.floor((n + 1) * p);
  const pm = binomPmf(mode, n, p);
  u -= pm;
  if (u <= 0) return mode;
  let lo = mode;
  let hi = mode;
  let plo = pm;
  let phi = pm;
  for (;;) {
    if (lo > 0) {
      plo *= lo / ((n - lo + 1) * s);
      lo--;
      u -= plo;
      if (u <= 0) return lo;
    }
    if (hi < n) {
      phi *= ((n - hi) * s) / (hi + 1);
      hi++;
      u -= phi;
      if (u <= 0) return hi;
    }
    if ((lo === 0 || plo < 1e-300) && (hi === n || phi < 1e-300)) return mode;
  }
}
