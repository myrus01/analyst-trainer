/**
 * Монте-Карло для A/B-теста конверсий: фиксированный горизонт против ежедневного «подглядывания».
 * Каждый день в обе группы приходит nPerDay пользователей, после каждого дня считаем
 * двусторонний z-тест для двух долей (pooled) на накопленных данных.
 */
import { normPpf, normSf } from './distributions';
import { mulberry32, randBinomial, randNormal, type Rng } from './random';

export interface SimInput {
  /** конверсия контроля */
  p0: number;
  /** истинная конверсия теста */
  p1: number;
  /** пользователей в день в КАЖДОЙ группе */
  nPerDay: number;
  days: number;
  alpha: number;
  sims: number;
  seed: number;
  /** сколько траекторий p-value сохранить для графика */
  keepPaths?: number;
}

export interface SimPath {
  /** p-value на конец каждого дня */
  p: number[];
  /** день первой остановки при подглядывании (1..days) или null */
  stopDay: number | null;
}

export interface SimResult {
  sims: number;
  days: number;
  /** доля значимых, если смотреть только в день d (индекс d − 1) */
  sigOnDay: number[];
  /** доля симуляций, где p < α случилось хотя бы раз к дню d включительно */
  stoppedBy: number[];
  /** доля значимых в конце теста — мощность или FPR без подглядывания */
  fixedRate: number;
  /** доля «значимых» при остановке на первом p < α */
  peekRate: number;
  /** средний день остановки среди остановившихся */
  meanStopDay: number | null;
  /** средний наблюдаемый относительный лифт в момент остановки (подглядывание) */
  meanLiftPeek: number | null;
  /** средний модуль наблюдаемого лифта в момент остановки — «размер» ложных эффектов в A/A */
  meanAbsLiftPeek: number | null;
  /** средний наблюдаемый лифт среди значимых в конце теста */
  meanLiftFixed: number | null;
  paths: SimPath[];
}

/** Bin(n, p); при очень большом n·p·q — нормальное приближение (для z-теста разница пренебрежима). */
function drawBinomial(rng: Rng, n: number, p: number): number {
  const v = n * p * (1 - p);
  if (v > 10_000) {
    const x = Math.round(n * p + Math.sqrt(v) * randNormal(rng));
    return Math.min(n, Math.max(0, x));
  }
  return randBinomial(rng, n, p);
}

/** z-статистика pooled-теста двух долей; 0, если дисперсия нулевая. */
export function pooledZ(x0: number, n0: number, x1: number, n1: number): number {
  const pool = (x0 + x1) / (n0 + n1);
  const se = Math.sqrt(pool * (1 - pool) * (1 / n0 + 1 / n1));
  if (!(se > 0)) return 0;
  return (x1 / n1 - x0 / n0) / se;
}

export function simulateAB(input: SimInput): SimResult {
  const { p0, p1, nPerDay, days, alpha, sims, keepPaths = 0 } = input;
  const rng = mulberry32(input.seed);
  const zCrit = normPpf(1 - alpha / 2);
  const sigOnDay = new Array<number>(days).fill(0);
  const stoppedAt = new Array<number>(days).fill(0);
  let stopDaySum = 0;
  let stopped = 0;
  let liftPeekSum = 0;
  let liftPeekAbsSum = 0;
  let liftPeekN = 0;
  let liftFixedSum = 0;
  let liftFixedN = 0;
  const paths: SimPath[] = [];

  for (let s = 0; s < sims; s++) {
    let x0 = 0;
    let x1 = 0;
    let n = 0;
    let stopDay: number | null = null;
    const keep = s < keepPaths;
    const pPath: number[] = [];
    for (let d = 1; d <= days; d++) {
      x0 += drawBinomial(rng, nPerDay, p0);
      x1 += drawBinomial(rng, nPerDay, p1);
      n += nPerDay;
      const z = pooledZ(x0, n, x1, n);
      const sig = Math.abs(z) > zCrit;
      const lift = x0 > 0 ? x1 / x0 - 1 : 0;
      if (sig) sigOnDay[d - 1]++;
      if (sig && stopDay === null) {
        stopDay = d;
        stoppedAt[d - 1]++;
        stopDaySum += d;
        stopped++;
        if (x0 > 0) {
          liftPeekSum += lift;
          liftPeekAbsSum += Math.abs(lift);
          liftPeekN++;
        }
      }
      if (d === days && sig && x0 > 0) {
        liftFixedSum += lift;
        liftFixedN++;
      }
      if (keep) pPath.push(2 * normSf(Math.abs(z)));
    }
    if (keep) paths.push({ p: pPath, stopDay });
  }

  const stoppedBy: number[] = [];
  let acc = 0;
  for (let d = 0; d < days; d++) {
    acc += stoppedAt[d];
    stoppedBy.push(acc / sims);
  }
  const sig = sigOnDay.map((c) => c / sims);
  return {
    sims,
    days,
    sigOnDay: sig,
    stoppedBy,
    fixedRate: sig[days - 1],
    peekRate: stoppedBy[days - 1],
    meanStopDay: stopped ? stopDaySum / stopped : null,
    meanLiftPeek: liftPeekN ? liftPeekSum / liftPeekN : null,
    meanAbsLiftPeek: liftPeekN ? liftPeekAbsSum / liftPeekN : null,
    meanLiftFixed: liftFixedN ? liftFixedSum / liftFixedN : null,
    paths,
  };
}
