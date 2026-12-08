import { describe, expect, it } from 'vitest';
import { cohensH, normalIndPower, sampleSize } from '../src/lib/stats/power';
import { pooledZ, simulateAB } from '../src/lib/stats/simulate';

describe('симулятор A/B', () => {
  it('pooled z совпадает с ручным расчётом', () => {
    // 100/1000 против 130/1000: p̄ = 0,115, se = √(0,115·0,885·0,002)
    const se = Math.sqrt(0.115 * 0.885 * 0.002);
    expect(pooledZ(100, 1000, 130, 1000)).toBeCloseTo(0.03 / se, 10);
    expect(pooledZ(0, 10, 0, 10)).toBe(0);
  });

  it('A/A: без подглядывания ложных срабатываний ≈ α, с подглядыванием — в разы больше', () => {
    const r = simulateAB({
      p0: 0.1,
      p1: 0.1,
      nPerDay: 500,
      days: 14,
      alpha: 0.05,
      sims: 3000,
      seed: 7,
      keepPaths: 20,
    });
    expect(r.fixedRate).toBeGreaterThan(0.035);
    expect(r.fixedRate).toBeLessThan(0.065);
    // теория для 14 равных «взглядов» — около 0,2
    expect(r.peekRate).toBeGreaterThan(0.15);
    expect(r.peekRate).toBeLessThan(0.3);
    // каждый день в отдельности — около α
    for (const s of r.sigOnDay) expect(s).toBeLessThan(0.08);
    // накопленная доля остановок не убывает и не меньше дневной
    for (let d = 1; d < r.days; d++)
      expect(r.stoppedBy[d]).toBeGreaterThanOrEqual(r.stoppedBy[d - 1]);
    r.sigOnDay.forEach((s, d) => expect(r.stoppedBy[d]).toBeGreaterThanOrEqual(s - 1e-12));
    expect(r.paths).toHaveLength(20);
    expect(r.paths[0].p).toHaveLength(14);
    for (const path of r.paths) {
      const first = path.p.findIndex((p) => p < 0.05);
      expect(path.stopDay).toBe(first === -1 ? null : first + 1);
    }
  });

  it('мощность при расчётном размере выборки ≈ заданной (80%)', () => {
    const { n1 } = sampleSize({ p0: 0.1, p1: 0.11, alpha: 0.05, power: 0.8 });
    const days = 10;
    const nPerDay = Math.ceil(n1 / days);
    const r = simulateAB({ p0: 0.1, p1: 0.11, nPerDay, days, alpha: 0.05, sims: 2000, seed: 3 });
    const theory = normalIndPower(cohensH(0.11, 0.1), nPerDay * days, 0.05);
    expect(theory).toBeGreaterThan(0.8);
    expect(Math.abs(r.fixedRate - theory)).toBeLessThan(0.04);
    // при подглядывании «значимых» больше, а наблюдаемый лифт у рано остановленных завышен
    expect(r.peekRate).toBeGreaterThan(r.fixedRate);
    expect(r.meanLiftPeek!).toBeGreaterThan(0.1);
  });

  it('детерминирован при одинаковом зерне', () => {
    const input = { p0: 0.2, p1: 0.22, nPerDay: 300, days: 7, alpha: 0.05, sims: 200, seed: 42 };
    expect(simulateAB(input)).toEqual(simulateAB(input));
    expect(simulateAB({ ...input, seed: 43 }).sigOnDay).not.toEqual(simulateAB(input).sigOnDay);
  });

  it('огромный трафик считается быстро (нормальное приближение)', () => {
    const t0 = performance.now();
    const r = simulateAB({
      p0: 0.3,
      p1: 0.3,
      nPerDay: 200_000,
      days: 30,
      alpha: 0.05,
      sims: 1000,
      seed: 1,
    });
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(r.fixedRate).toBeLessThan(0.08);
  });
});
