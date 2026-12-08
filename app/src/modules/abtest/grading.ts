/**
 * Проверка чек-листа эксперимента против запечатанного эталона.
 * Числа сверяются с допусками: доли — ±0,05 п.п., средние — ±0,01%, границы ДИ — 7% полуширины
 * эталонного интервала (проходят Wald/Уэлч/бутстрап, но не ошибки в формуле), p-value — ±0,01.
 */
import { parseUserNumber } from '../../lib/expr';
import type { ExpForm, Experiment, ExperimentRef, MetricKind, MetricRef, SectionId } from './types';

export type ItemStatus = 'ok' | 'bad' | 'empty' | 'skip';

export interface FieldGrade {
  status: ItemStatus;
  /** похоже, ввели долю вместо процентов */
  percentHint?: boolean;
  error?: string;
}

export type NumericKey =
  | 'srmChi2'
  | 'pControl'
  | 'pTest'
  | 'pDiff'
  | 'pCiLow'
  | 'pCiHigh'
  | 'pP'
  | 'cControl'
  | 'cTest'
  | 'cP';

export interface Grade {
  fields: Partial<Record<NumericKey, FieldGrade>>;
  sections: Record<SectionId, ItemStatus>;
  /** выбранный тест допустим, но не лучший */
  testNote?: 'acceptable';
  passed: number;
  total: number;
  allOk: boolean;
}

export const TOL = {
  prop: 0.0005,
  meanRel: 1e-4,
  meanAbsMin: 0.5,
  meanDiff: 2.5,
  ciFrac: 0.07,
  p: 0.01,
  chi2Rel: 0.01,
  chi2Abs: 0.01,
};

export const MIN_WHY = 10;

type Unit = 'pct' | 'num' | 'p';

/** Разбор поля: проценты («60,5» и «60,5%» → 0,605), число или p-value («< 0,001»). */
export function parseField(
  raw: string,
  unit: Unit,
): { ok: true; value: number } | { ok: false; error: string } | null {
  let s = raw.trim();
  if (!s) return null;
  if (unit === 'p') s = s.replace(/^(<=|≤|<)\s*/, '');
  const r = parseUserNumber(s);
  if (!r.ok) return r;
  if (unit === 'pct') return { ok: true, value: r.percent ? r.value : r.value / 100 };
  return { ok: true, value: r.value };
}

function gradeNumber(
  raw: string,
  unit: Unit,
  expected: number,
  tol: number,
  opts: { percentHint?: boolean } = {},
): FieldGrade {
  const r = parseField(raw, unit);
  if (r === null) return { status: 'empty' };
  if (!r.ok) return { status: 'bad', error: r.error };
  if (Math.abs(r.value - expected) <= tol) return { status: 'ok' };
  const hint =
    opts.percentHint &&
    unit === 'pct' &&
    !raw.includes('%') &&
    Math.abs(r.value * 100 - expected) <= tol &&
    Math.abs(expected) > 0.01;
  return hint ? { status: 'bad', percentHint: true } : { status: 'bad' };
}

const valueTol = (kind: MetricKind, x: number) =>
  kind === 'prop' ? TOL.prop : Math.max(TOL.meanAbsMin, TOL.meanRel * Math.abs(x));
const diffTol = (kind: MetricKind) => (kind === 'prop' ? TOL.prop : TOL.meanDiff);
const ciTol = (m: MetricRef) => Math.max(TOL.ciFrac * ((m.ci[1] - m.ci[0]) / 2), 1e-6);
const unitOf = (kind: MetricKind): Unit => (kind === 'prop' ? 'pct' : 'num');

function combine(statuses: ItemStatus[]): ItemStatus {
  if (statuses.some((s) => s === 'bad')) return 'bad';
  if (statuses.some((s) => s === 'empty')) return 'empty';
  return 'ok';
}

export function gradeExperiment(exp: Experiment, ref: ExperimentRef, form: ExpForm): Grade {
  const fields: Grade['fields'] = {};
  const sections = {} as Record<SectionId, ItemStatus>;
  const pk = exp.primary.kind;
  const ck = exp.counter.kind;

  // SRM
  fields.srmChi2 = gradeNumber(
    form.srmChi2,
    'num',
    ref.srm.chi2,
    Math.max(TOL.chi2Abs, TOL.chi2Rel * ref.srm.chi2),
  );
  const srmConclusion: ItemStatus = !form.srmConclusion
    ? 'empty'
    : form.srmConclusion === ref.srm.conclusion
      ? 'ok'
      : 'bad';
  sections.srm = combine([fields.srmChi2.status, srmConclusion]);

  let testNote: Grade['testNote'];
  if (ref.skip_effect) {
    sections.test = 'skip';
    sections.primary = 'skip';
    sections.counter = 'skip';
  } else {
    // выбор теста + объяснение
    const choice: ItemStatus = !form.test
      ? 'empty'
      : form.test === ref.tests.best || ref.tests.ok.includes(form.test)
        ? 'ok'
        : 'bad';
    if (choice === 'ok' && form.test !== ref.tests.best) testNote = 'acceptable';
    const why: ItemStatus = form.testWhy.trim().length >= MIN_WHY ? 'ok' : 'empty';
    sections.test = choice === 'bad' ? 'bad' : combine([choice, why]);

    // основная метрика
    const m = ref.primary;
    const u = unitOf(pk);
    const hint = { percentHint: pk === 'prop' };
    fields.pControl = gradeNumber(form.pControl, u, m.control, valueTol(pk, m.control), hint);
    fields.pTest = gradeNumber(form.pTest, u, m.test, valueTol(pk, m.test), hint);
    fields.pDiff = gradeNumber(form.pDiff, u, m.diff, diffTol(pk));
    fields.pCiLow = gradeNumber(form.pCiLow, u, m.ci[0], ciTol(m));
    fields.pCiHigh = gradeNumber(form.pCiHigh, u, m.ci[1], ciTol(m));
    fields.pP = gradeNumber(form.pP, 'p', m.p, TOL.p);
    sections.primary = combine(
      (['pControl', 'pTest', 'pDiff', 'pCiLow', 'pCiHigh', 'pP'] as const).map(
        (k) => fields[k]!.status,
      ),
    );

    // контрметрика
    const c = ref.counter;
    const cu = unitOf(ck);
    const chint = { percentHint: ck === 'prop' };
    fields.cControl = gradeNumber(form.cControl, cu, c.control, valueTol(ck, c.control), chint);
    fields.cTest = gradeNumber(form.cTest, cu, c.test, valueTol(ck, c.test), chint);
    fields.cP = gradeNumber(form.cP, 'p', c.p, TOL.p);
    const cConclusion: ItemStatus = !form.cConclusion
      ? 'empty'
      : form.cConclusion === c.conclusion
        ? 'ok'
        : 'bad';
    sections.counter = combine([
      fields.cControl.status,
      fields.cTest.status,
      fields.cP.status,
      cConclusion,
    ]);
  }

  sections.decision = !form.decision ? 'empty' : form.decision === ref.decision ? 'ok' : 'bad';

  const graded = Object.values(sections).filter((s) => s !== 'skip');
  const passed = graded.filter((s) => s === 'ok').length;
  return {
    fields,
    sections,
    testNote,
    passed,
    total: graded.length,
    allOk: passed === graded.length,
  };
}

/** Баллы за эксперимент: доля пройденных разделов, 0–100. */
export const gradeScore = (g: Grade) => Math.round((100 * g.passed) / g.total);
