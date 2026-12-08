/**
 * Модуль «Метрики»: колода карточек, задачи на расчёт (эталонный SQL пересчитывается в DuckDB
 * и сверяется с запечатанными ответами), деревья метрик.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { NodeEngine } from '../scripts/node-engine';
import { CARD_GROUPS } from '../src/modules/metrics/types';
import {
  CARD_IDS,
  CARDS,
  loadSolution,
  METRIC_TASKS,
  TREE_BY_ID,
  TREES,
} from '../src/modules/metrics/content';
import { checkAnswer } from '../src/modules/metrics/grading';
import { baseLeafValues, evaluateTree, isolatedEffects } from '../src/modules/metrics/tree';
import {
  answersFromResult,
  validateDeck,
  validateMetricTask,
  validateSolution,
  validateTree,
} from '../src/modules/metrics/validate';

/** Метрики, которые ТЗ (§6) требует видеть в колоде. */
const SPEC_TERMS = [
  'DAU', 'MAU', 'stickiness', 'CR', 'CTR', 'CPM', 'CPC', 'CPI', 'CPA', 'CAC', 'LTV', 'LTV/CAC',
  'payback', 'ARPU', 'ARPPU', 'AOV', 'GMV', 'ROAS', 'ROI', 'retention', 'churn', 'trial→paid',
  'renewal rate', 'refund rate', 'NPS', 'CSAT', 'CES', 'MDE', 'SRM', 'CUPED',
]; // prettier-ignore

const TASK_DIR = path.resolve(__dirname, '../src/content/metrics/tasks');

describe('колода карточек', () => {
  it('не меньше 40 карточек, структура и связи корректны', () => {
    expect(CARDS.length).toBeGreaterThanOrEqual(40);
    expect(validateDeck(CARDS)).toEqual([]);
    expect(new Set(CARD_IDS).size).toBe(CARDS.length);
  });

  it('есть все метрики из ТЗ', () => {
    const terms = CARDS.map((c) => c.term.toLowerCase());
    const missing = SPEC_TERMS.filter((t) => {
      const x = t.toLowerCase();
      return !terms.some((term) => term === x || term.startsWith(`${x} `));
    });
    expect(missing).toEqual([]);
  });

  it('в каждой группе есть карточки', () => {
    for (const g of CARD_GROUPS) {
      expect(CARDS.filter((c) => c.group === g.id).length, g.label).toBeGreaterThan(0);
    }
  });
});

describe('задачи на расчёт', () => {
  let engine: NodeEngine;
  beforeAll(async () => {
    engine = await NodeEngine.create();
  }, 120_000);

  it('12 задач: 4 A, 5 B, 3 C; структура корректна', () => {
    const by = (l: string) => METRIC_TASKS.filter((t) => t.level === l).length;
    expect(METRIC_TASKS.length).toBe(12);
    expect([by('A'), by('B'), by('C')]).toEqual([4, 5, 3]);
    const cardIds = new Set(CARD_IDS);
    for (const t of METRIC_TASKS) expect(validateMetricTask(t, { cardIds }), t.id).toEqual([]);
  });

  it('в файлах нет открытых эталонов', () => {
    for (const t of METRIC_TASKS) {
      const raw = readFileSync(path.join(TASK_DIR, `${t.id}.json`), 'utf8');
      expect(t.solution, t.id).toBeUndefined();
      expect(raw, t.id).not.toMatch(/"solution"\s*:/);
      expect(t.solution_enc, t.id).not.toMatch(/SELECT|FROM/i);
    }
  });

  it.each(METRIC_TASKS.map((t) => [t.id, t] as const))(
    '%s: эталонный SQL на данных даёт запечатанные ответы, ответ принимается',
    async (_id, t) => {
      const sol = await loadSolution(t);
      expect(validateSolution(t, sol)).toEqual([]);
      const fresh = answersFromResult(t, await engine.query(sol.sql));
      for (const f of t.answers) {
        const want = sol.answers[f.key];
        expect(Math.abs(fresh[f.key] - want), f.key).toBeLessThanOrEqual(
          1e-9 * Math.max(1, Math.abs(want)),
        );
        // так ответ вводит человек: проценты — в процентах, с запятой
        const typed = (f.unit === '%' ? want * 100 : want).toFixed(4).replace('.', ',');
        expect(checkAnswer(f, typed, want).status, `${f.key} = ${typed}`).toBe('ok');
      }
    },
  );
});

describe('деревья метрик', () => {
  it('структура корректна, формулы считаются на базе и пресетах', () => {
    expect(TREES.length).toBeGreaterThanOrEqual(2);
    for (const t of TREES) expect(validateTree(t), t.id).toEqual([]);
  });

  it('Revenue = Users × CR × AOV', () => {
    const t = TREE_BY_ID.get('revenue')!;
    const v = evaluateTree(t, baseLeafValues(t));
    expect(v.revenue).toBeCloseTo(120_000 * 0.035 * 18_000, 6);
    expect(v.orders).toBeCloseTo(4200, 9);
  });

  it('CAC = CPM / (1000 × CTR × CR)', () => {
    const t = TREE_BY_ID.get('cac')!;
    const base = baseLeafValues(t);
    const v = evaluateTree(t, base);
    expect(v.cac).toBeCloseTo(12 / (1000 * 0.015 * 0.1 * 0.4), 9);
    expect(v.cac).toBeCloseTo(20, 9);
    // выгорание креатива: CTR 1,5% → 0,9% — CAC растёт обратно пропорционально
    const burnt = evaluateTree(t, { ...base, ctr: 0.009 });
    expect(burnt.cac).toBeCloseTo((20 * 0.015) / 0.009, 9);
  });

  it('LTV/CAC и вклад изменений', () => {
    const t = TREE_BY_ID.get('ltv-cac')!;
    const base = baseLeafValues(t);
    const v = evaluateTree(t, base);
    expect(v.ratio).toBeCloseTo((30 * (1 - 0.08)) / (1 - 0.55) / 20, 9);
    expect(v.ratio).toBeCloseTo(3.0667, 4);
    // меняем один лист — его изолированный вклад равен всему изменению
    const cur = { ...base, cac: 25 };
    const eff = isolatedEffects(t, base, cur);
    const total = evaluateTree(t, cur).ratio / v.ratio - 1;
    expect(eff.cac).toBeCloseTo(total, 9);
  });
});
