/**
 * A/B-эксперименты: запечатанные эталоны пересчитываются с нуля —
 * эталонный SQL в DuckDB (как в браузере) + своя статистика на JS — и сверяются
 * с числами, которые посчитал Python (scipy) при сборке. Плюс проверка чек-листа.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { NodeEngine } from '../scripts/node-engine';
import { chiSquareGOF, twoPropZTest, welchTTest } from '../src/lib/stats/tests';
import { EXPERIMENTS, loadRef } from '../src/modules/abtest/experiments';
import { gradeExperiment, gradeScore, TOL } from '../src/modules/abtest/grading';
import {
  EMPTY_FORM,
  type ExpForm,
  type Experiment,
  type ExperimentRef,
} from '../src/modules/abtest/types';
import type { QueryResult } from '../src/lib/sql/types';

let engine: NodeEngine;
const refs = new Map<string, ExperimentRef>();

beforeAll(async () => {
  engine = await NodeEngine.create();
  for (const e of EXPERIMENTS) refs.set(e.id, await loadRef(e));
}, 120_000);

const close = (a: number, b: number, rel = 1e-6) =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(rel * Math.max(1, Math.abs(b)));

/** Строки результата по variant: control, test. */
function byVariant(r: QueryResult): Record<'control' | 'test', number[]> {
  const v = r.columns.findIndex((c) => c.name === 'variant');
  const out = {} as Record<'control' | 'test', number[]>;
  for (const row of r.rows) {
    out[row[v] as 'control' | 'test'] = row.filter((_, i) => i !== v).map(Number);
  }
  return out;
}

async function run(ref: ExperimentRef, key: 'srm' | 'primary' | 'counter') {
  const q = ref.sql.find((s) => s.key === key)!;
  return byVariant(await engine.query(q.sql));
}

/** Идеальный чек-лист, собранный из эталона (так, как ввёл бы человек). */
function perfectForm(e: Experiment, ref: ExperimentRef): ExpForm {
  const fmt = (x: number, kind: 'prop' | 'mean') =>
    kind === 'prop' ? `${(100 * x).toFixed(3).replace('.', ',')}` : x.toFixed(2);
  const pk = e.primary.kind;
  return {
    ...EMPTY_FORM,
    srmChi2: ref.srm.chi2.toFixed(4),
    srmConclusion: ref.srm.conclusion,
    test: ref.tests.best,
    testWhy: 'Метрика — доля/среднее, n большое',
    pControl: fmt(ref.primary.control, pk),
    pTest: fmt(ref.primary.test, pk),
    pDiff: fmt(ref.primary.diff, pk),
    pCiLow: fmt(ref.primary.ci[0], pk),
    pCiHigh: fmt(ref.primary.ci[1], pk),
    pP: ref.primary.p.toFixed(4),
    cControl: fmt(ref.counter.control, 'prop'),
    cTest: fmt(ref.counter.test, 'prop'),
    cP: ref.counter.p.toFixed(4),
    cConclusion: ref.counter.conclusion,
    decision: ref.decision,
    decisionWhy: '',
  };
}

describe('набор экспериментов', () => {
  it('четыре эксперимента из ТЗ', () => {
    expect(EXPERIMENTS.map((e) => e.id)).toEqual([
      'exp_reco_block',
      'exp_checkout_v2',
      'exp_banner',
      'exp_paywall',
    ]);
  });

  it('эталоны только в запечатанном виде', () => {
    for (const e of EXPERIMENTS) {
      expect(e.ref, e.id).toBeUndefined();
      const raw = readFileSync(
        path.resolve(__dirname, '..', 'src', 'content', 'abtest', `${e.id}.json`),
        'utf8',
      );
      const open = raw.replace(/"ref_enc": "[^"]*"/, '');
      const ref = refs.get(e.id)!;
      expect(open, e.id).not.toMatch(/rollout|broken|"decision"|"explanation"/);
      const values = [ref.srm.chi2, ref.primary.control, ref.primary.diff, ref.counter.control];
      for (const x of values.filter((v) => Math.abs(v) >= 0.001)) {
        const s = x.toFixed(4);
        expect(open, e.id).not.toContain(s);
        expect(open, e.id).not.toContain(s.replace('.', ','));
      }
    }
  });

  it('решения и сломанный тест — как заложено в генераторе данных', () => {
    const d = Object.fromEntries(EXPERIMENTS.map((e) => [e.id, refs.get(e.id)!.decision]));
    expect(d).toEqual({
      exp_reco_block: 'rollout',
      exp_checkout_v2: 'broken',
      exp_banner: 'no_rollout',
      exp_paywall: 'rollout_caution',
    });
    for (const e of EXPERIMENTS) {
      const r = refs.get(e.id)!;
      expect(r.skip_effect, e.id).toBe(e.id === 'exp_checkout_v2');
      expect(r.srm.conclusion, e.id).toBe(e.id === 'exp_checkout_v2' ? 'srm' : 'ok');
    }
  });
});

describe.each(EXPERIMENTS.map((e) => [e.id, e] as const))('%s: пересчёт эталона', (_, e) => {
  it('SRM: размеры групп и χ²', async () => {
    const ref = refs.get(e.id)!;
    const g = await run(ref, 'srm');
    expect([g.control[0], g.test[0]]).toEqual([ref.srm.n_control, ref.srm.n_test]);
    const chi = chiSquareGOF([g.control[0], g.test[0]]);
    close(chi.chi2, ref.srm.chi2);
    close(chi.p, ref.srm.p, 1e-5);
    expect(chi.p < 0.05).toBe(ref.srm.conclusion === 'srm');
  });

  it('основная метрика: значения, ДИ и p-value', async () => {
    const ref = refs.get(e.id)!;
    const g = await run(ref, 'primary');
    const m = ref.primary;
    if (e.primary.kind === 'prop') {
      // столбцы: знаменатель, числитель
      const [nC, xC] = g.control;
      const [nT, xT] = g.test;
      expect([nC, nT]).toEqual([m.n_control, m.n_test]);
      const t = twoPropZTest(xC, nC, xT, nT);
      close(t.p1, m.control);
      close(t.p2, m.test);
      close(t.diff, m.diff);
      close(t.ci[0], m.ci[0]);
      close(t.ci[1], m.ci[1]);
      close(t.p, m.p, 1e-4);
    } else {
      const [nC, meanC, sdC] = g.control;
      const [nT, meanT, sdT] = g.test;
      expect([nC, nT]).toEqual([m.n_control, m.n_test]);
      const w = welchTTest(
        { n: nC, mean: meanC, variance: sdC ** 2 },
        { n: nT, mean: meanT, variance: sdT ** 2 },
      );
      close(meanC, m.control);
      close(meanT, m.test);
      close(w.diff, m.diff);
      close(w.ci[0], m.ci[0], 1e-5);
      close(w.ci[1], m.ci[1], 1e-5);
      close(w.p, m.p, 1e-4);
    }
  });

  it('контрметрика', async () => {
    const ref = refs.get(e.id)!;
    const g = await run(ref, 'counter');
    const c = ref.counter;
    const [nC, xC] = g.control;
    const [nT, xT] = g.test;
    const t = twoPropZTest(xC, nC, xT, nT);
    close(t.p1, c.control);
    close(t.p2, c.test);
    close(t.p, c.p, 1e-4);
    const expected = t.p >= 0.05 ? 'same' : t.diff > 0 ? 'worse' : 'better';
    expect(c.conclusion).toBe(expected);
  });

  it('чек-лист: идеальные ответы проходят, ошибки ловятся', () => {
    const ref = refs.get(e.id)!;
    const form = perfectForm(e, ref);
    const g = gradeExperiment(e, ref, form);
    expect(g.allOk, JSON.stringify(g.sections)).toBe(true);
    expect(gradeScore(g)).toBe(100);

    const wrongDecision = gradeExperiment(e, ref, {
      ...form,
      decision: ref.decision === 'rollout' ? 'no_rollout' : 'rollout',
    });
    expect(wrongDecision.sections.decision).toBe('bad');
    expect(wrongDecision.allOk).toBe(false);

    const wrongSrm = gradeExperiment(e, ref, {
      ...form,
      srmConclusion: ref.srm.conclusion === 'ok' ? 'srm' : 'ok',
    });
    expect(wrongSrm.sections.srm).toBe('bad');

    if (ref.skip_effect) {
      expect(g.sections.primary).toBe('skip');
      expect(g.total).toBe(2);
      return;
    }
    // ДИ: в пределах допуска — ок, дальше — нет
    const half = (ref.primary.ci[1] - ref.primary.ci[0]) / 2;
    const k = e.primary.kind === 'prop' ? 100 : 1;
    const shifted = (d: number) =>
      gradeExperiment(e, ref, {
        ...form,
        pCiLow: String((ref.primary.ci[0] + d * half) * k).replace('.', ','),
      }).fields.pCiLow!.status;
    expect(shifted(0.5 * TOL.ciFrac)).toBe('ok');
    expect(shifted(2 * TOL.ciFrac)).toBe('bad');
    // доля вместо процентов — подсказка
    if (e.primary.kind === 'prop') {
      const asShare = gradeExperiment(e, ref, {
        ...form,
        pControl: ref.primary.control.toFixed(4),
      }).fields.pControl!;
      expect(asShare).toEqual({ status: 'bad', percentHint: true });
    }
    // без объяснения выбора теста раздел не засчитывается
    expect(gradeExperiment(e, ref, { ...form, testWhy: ' ' }).sections.test).toBe('empty');
    // Манн — Уитни для среднего чека — не тот тест
    if (e.primary.kind === 'mean') {
      expect(gradeExperiment(e, ref, { ...form, test: 'mannwhitney' }).sections.test).toBe('bad');
    }
    // p-value «< 0,001» понимается
    if (ref.primary.p < 0.001) {
      expect(gradeExperiment(e, ref, { ...form, pP: '< 0,001' }).fields.pP!.status).toBe('ok');
    }
  });
});
