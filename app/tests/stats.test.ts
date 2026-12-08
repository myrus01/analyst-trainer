/**
 * Статистика приложения против эталонов scipy / statsmodels
 * (fixtures/stats-reference.json создаёт data-gen/stats_reference.py).
 */
import { describe, expect, it } from 'vitest';
import {
  binomCdf,
  binomPmf,
  chi2Cdf,
  chi2Sf,
  comb,
  geomPmf,
  hyperCdf,
  hyperPmf,
  normCdf,
  normPpf,
  normSf,
  poisCdf,
  poisPmf,
  tCdf,
  tPpf,
} from '../src/lib/stats/distributions';
import {
  cohensH,
  mdeForN1,
  normalIndPower,
  sampleSize,
  sampleSizeClassic,
  solveN1,
} from '../src/lib/stats/power';
import { mulberry32, randBinomial, randNormal } from '../src/lib/stats/random';
import { betaInc, gammaP, gammaQ, lgamma } from '../src/lib/stats/special';
import {
  bootstrapMeanDiff,
  chiSquareGOF,
  mannWhitneyU,
  summarize,
  twoPropZTest,
  welchTTest,
} from '../src/lib/stats/tests';
import ref from './fixtures/stats-reference.json';

/** Сравнение с относительным допуском (и абсолютным около нуля). */
function close(actual: number, expected: number, rel = 1e-9, abs = 1e-14) {
  const ok = Math.abs(actual - expected) <= Math.max(abs, rel * Math.abs(expected));
  if (!ok) throw new Error(`ожидалось ${expected}, получено ${actual}`);
}

describe('специальные функции', () => {
  it('ln Γ', () => {
    for (const [x, y] of ref.gammaln) close(lgamma(x), y, 1e-12, 1e-13);
  });
  it('неполная гамма P и Q', () => {
    for (const [a, x, p, q] of ref.gammainc) {
      close(gammaP(a, x), p, 1e-11, 1e-15);
      close(gammaQ(a, x), q, 1e-11, 1e-15);
    }
  });
  it('неполная бета', () => {
    for (const [a, b, x, y] of ref.betainc) close(betaInc(a, b, x), y, 1e-11, 1e-15);
  });
});

describe('распределения', () => {
  it('нормальное: cdf, sf (включая хвосты), квантиль', () => {
    for (const [x, y] of ref.norm_cdf) close(normCdf(x), y, 1e-11, 1e-300);
    for (const [x, y] of ref.norm_sf) close(normSf(x), y, 1e-11, 1e-300);
    for (const [p, x] of ref.norm_ppf) close(normPpf(p), x, 1e-11);
    expect(normPpf(0)).toBe(-Infinity);
    expect(normPpf(1)).toBe(Infinity);
  });
  it('t: cdf и квантиль', () => {
    for (const [t, df, y] of ref.t_cdf) close(tCdf(t, df), y, 1e-10, 1e-15);
    for (const [p, df, t] of ref.t_ppf) close(tPpf(p, df), t, 1e-9);
  });
  it('χ²', () => {
    for (const [x, k, y] of ref.chi2_sf) close(chi2Sf(x, k), y, 1e-10, 1e-15);
    for (const [x, k, y] of ref.chi2_cdf) close(chi2Cdf(x, k), y, 1e-10, 1e-15);
  });
  it('биномиальное', () => {
    for (const [k, n, p, y] of ref.binom_pmf) close(binomPmf(k, n, p), y, 1e-10);
    for (const [k, n, p, y] of ref.binom_cdf) close(binomCdf(k, n, p), y, 1e-10);
  });
  it('Пуассон, геометрическое, гипергеометрическое', () => {
    for (const [k, lam, y] of ref.poisson_pmf) close(poisPmf(k, lam), y, 1e-10);
    for (const [k, lam, y] of ref.poisson_cdf) close(poisCdf(k, lam), y, 1e-10);
    for (const [k, p, y] of ref.geom_pmf) close(geomPmf(k, p), y, 1e-12);
    for (const [k, N, K, n, y] of ref.hypergeom_pmf) close(hyperPmf(k, N, K, n), y, 1e-10);
    for (const [k, N, K, n, y] of ref.hypergeom_cdf) close(hyperCdf(k, N, K, n), y, 1e-10);
  });
  it('сочетания', () => {
    for (const [n, k, y] of ref.comb) close(comb(n, k), y, 1e-12);
    expect(comb(10, 3)).toBe(120);
    expect(comb(5, 7)).toBe(0);
  });
});

describe('тесты и интервалы', () => {
  it('z-тест для двух долей и ДИ разницы', () => {
    for (const r of ref.prop_ztest) {
      const res = twoPropZTest(r.x1, r.n1, r.x2, r.n2);
      close(res.z, -r.z_1minus2, 1e-10);
      close(res.p, r.p, 1e-9);
      close(res.ci[0], r.ci_2minus1[0], 1e-8, 1e-12);
      close(res.ci[1], r.ci_2minus1[1], 1e-8, 1e-12);
    }
  });
  it('χ²-критерий согласия (SRM)', () => {
    for (const r of ref.chisquare) {
      const res = chiSquareGOF(r.obs);
      close(res.chi2, r.chi2, 1e-12);
      close(res.p, r.p, 1e-9, 1e-300);
    }
  });
  it('t-тест Уэлча', () => {
    for (const r of ref.welch) {
      const res = welchTTest(
        { n: r.n1, mean: r.m1, variance: r.v1 },
        { n: r.n2, mean: r.m2, variance: r.v2 },
      );
      close(res.t, r.t, 1e-10);
      close(res.df, r.df, 1e-10);
      close(res.p, r.p, 1e-8);
      close(res.ci[0], r.ci[0], 1e-8);
      close(res.ci[1], r.ci[1], 1e-8);
    }
  });
  it('Манн — Уитни (асимптотика, связи)', () => {
    for (const r of ref.mannwhitney) {
      const res = mannWhitneyU(r.control, r.test);
      close(res.u, r.u, 1e-12);
      close(res.p, r.p, 1e-9);
    }
  });
  it('summarize — среднее и несмещённая дисперсия', () => {
    const s = summarize([2, 4, 4, 4, 5, 5, 7, 9]);
    close(s.mean, 5);
    close(s.variance, 32 / 7);
  });
  it('бутстрап-ДИ близок к интервалу Уэлча на нормальных данных', () => {
    const rng = mulberry32(42);
    const a = Array.from({ length: 2000 }, () => 100 + 15 * randNormal(rng));
    const b = Array.from({ length: 2000 }, () => 103 + 15 * randNormal(rng));
    const w = welchTTest(summarize(a), summarize(b));
    const bs = bootstrapMeanDiff(a, b, mulberry32(7), 2000);
    close(bs.diff, w.diff, 1e-12);
    expect(Math.abs(bs.ci[0] - w.ci[0])).toBeLessThan(0.15);
    expect(Math.abs(bs.ci[1] - w.ci[1])).toBeLessThan(0.15);
  });
});

describe('мощность и размер выборки = statsmodels', () => {
  it('Cohen h и мощность NormalIndPower', () => {
    for (const r of ref.sample_size) close(cohensH(r.p1, r.p0), r.h, 1e-12);
    for (const r of ref.power) {
      close(
        normalIndPower(r.h, r.n1, r.alpha, r.ratio, r.alternative as 'two-sided' | 'larger'),
        r.power,
        1e-10,
      );
    }
  });
  it('размер выборки совпадает с solve_power (критерий фазы: до 1%, фактически 1e-6)', () => {
    for (const r of ref.sample_size) {
      const alt = r.alternative as 'two-sided' | 'larger';
      close(solveN1(r.h, r.alpha, r.power, r.ratio, alt), r.n1, 1e-6);
      const res = sampleSize({
        p0: r.p0,
        p1: r.p1,
        alpha: r.alpha,
        power: r.power,
        ratio: r.ratio,
        alternative: alt === 'larger' ? 'one-sided' : 'two-sided',
      });
      expect(Math.abs(res.n1Exact / r.n1 - 1)).toBeLessThan(0.01);
      expect(res.n1).toBe(Math.ceil(r.n1));
    }
  });
  it('классическая формула отличается от метода Коэна меньше чем на 2%', () => {
    const classic = sampleSizeClassic(0.1, 0.11, 0.05, 0.8);
    const h = sampleSize({ p0: 0.1, p1: 0.11, alpha: 0.05, power: 0.8 }).n1Exact;
    expect(classic).toBeGreaterThan(14_700);
    expect(Math.abs(classic / h - 1)).toBeLessThan(0.02);
  });
  it('MDE при заданном n обратен размеру выборки', () => {
    const n1 = sampleSize({ p0: 0.1, p1: 0.11, alpha: 0.05, power: 0.8 }).n1Exact;
    close(mdeForN1(0.1, n1, 0.05, 0.8), 0.01, 1e-6);
    expect(Number.isNaN(mdeForN1(0.5, 3, 0.05, 0.99))).toBe(true);
  });
});

describe('генератор случайных чисел', () => {
  it('mulberry32 воспроизводим', () => {
    const a = mulberry32(123);
    const b = mulberry32(123);
    for (let i = 0; i < 10; i++) expect(a()).toBe(b());
  });
  it('биномиальный семплер: среднее и дисперсия', () => {
    for (const [n, p] of [
      [20, 0.1],
      [1000, 0.1],
      [5000, 0.62],
      [30, 0.97],
    ]) {
      const rng = mulberry32(n);
      const xs = Array.from({ length: 20_000 }, () => randBinomial(rng, n, p));
      const s = summarize(xs);
      const sd = Math.sqrt(n * p * (1 - p));
      expect(Math.abs(s.mean - n * p)).toBeLessThan((4 * sd) / Math.sqrt(xs.length));
      expect(Math.abs(s.variance / (n * p * (1 - p)) - 1)).toBeLessThan(0.05);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...xs)).toBeLessThanOrEqual(n);
    }
  });
});
