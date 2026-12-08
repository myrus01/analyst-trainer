import { describe, expect, it } from 'vitest';
import { plural } from '../../lib/format';
import { mdeForN1, sampleSize } from '../../lib/stats/power';
import { mulberry32 } from '../../lib/stats/random';
import { chiSquareGOF, twoPropZTest } from '../../lib/stats/tests';
import { CASES } from '../cases/content';
import { generateVariant, solveVariant } from '../probability/engine';
import { loadSolution, PROB_TEMPLATES, TEMPLATE_BY_ID } from '../probability/templates';
import { SQL_TASKS, TASK_BY_ID } from '../sql/tasks';
import { AB_TYPES, gradeAb, makeAbQuestion } from './ab';
import { planSession, usedInSessions, type PlanSource } from './plan';
import {
  caseResult,
  closeSession,
  gradeProb,
  isBlankSql,
  newSession,
  scoreResult,
  spentIn,
  switchBlock,
  timeLeft,
  totalPoints,
} from './session';
import { BLOCKS, MAX_POINTS, MOCK_MINUTES, type ProbBlock } from './types';

const MIN = 60_000;

describe('формат собеседования', () => {
  it('6 блоков по ТЗ: 2 SQL (B + C), 2 вероятность, A/B, кейс; 45 минут и 100 баллов', () => {
    expect(BLOCKS.map((b) => b.kind)).toEqual(['sql', 'sql', 'prob', 'prob', 'ab', 'case']);
    expect(BLOCKS.filter((b) => b.kind === 'sql').map((b) => b.level)).toEqual(['B', 'C']);
    expect(BLOCKS.reduce((s, b) => s + b.minutes, 0)).toBe(MOCK_MINUTES);
    expect(MAX_POINTS).toBe(100);
  });
});

describe('вопрос по A/B', () => {
  it('числа сверены со statsmodels / scipy', () => {
    const z = twoPropZTest(520, 10000, 590, 10000);
    expect(z.z).toBeCloseTo(2.1618998405343133, 9);
    expect(z.p).toBeCloseTo(0.030625897305080918, 9);
    expect(sampleSize({ p0: 0.04, p1: 0.044, alpha: 0.05, power: 0.8 }).n1Exact).toBeCloseTo(
      39454.063716014934,
      3,
    );
    const chi = chiSquareGOF([50400, 49100]);
    expect(chi.chi2).toBeCloseTo(16.984924623115578, 9);
    expect(chi.p).toBeCloseTo(3.767779690769279e-5, 12);
    // statsmodels решает уравнение мощности с допуском brentq — расхождение ~3·10⁻⁵ относительно
    expect(mdeForN1(0.05, 20000, 0.05, 0.8)).toBeCloseTo(0.006281486963456498, 6);
  });

  it('вопрос зависит только от типа и зерна', () => {
    for (const t of AB_TYPES) expect(makeAbQuestion(t, 42)).toEqual(makeAbQuestion(t, 42));
    expect(makeAbQuestion('ztest', 1).text).not.toBe(makeAbQuestion('ztest', 2).text);
  });

  it('эталонные ответы проходят проверку, выводы согласованы с числами', () => {
    for (const t of AB_TYPES) {
      for (let seed = 1; seed <= 300; seed++) {
        const q = makeAbQuestion(t, seed);
        const inputs = Object.fromEntries(
          Object.entries(q.expected).map(([k, v]) => [k, String(v).replace('.', ',')]),
        );
        const g = gradeAb(q, inputs, q.choice?.answer ?? null);
        expect(g.correct, `${t} #${seed}`).toBe(g.total);
        for (const v of Object.values(q.expected)) expect(Number.isFinite(v)).toBe(true);
        if (t === 'ztest') {
          const want = q.expected.p < 0.05 ? (q.expected.z > 0 ? 'rollout' : 'worse') : 'none';
          expect(q.choice?.answer).toBe(want);
        }
        if (t === 'srm') expect(q.choice?.answer).toBe(q.expected.p < 0.01 ? 'srm' : 'ok');
      }
    }
  });

  it('встречаются все варианты решения', () => {
    const answers = (t: (typeof AB_TYPES)[number]) =>
      new Set(Array.from({ length: 200 }, (_, i) => makeAbQuestion(t, i + 1).choice?.answer));
    expect(answers('ztest')).toEqual(new Set(['rollout', 'worse', 'none']));
    expect(answers('srm')).toEqual(new Set(['srm', 'ok']));
    expect(answers('mde')).toEqual(new Set(['yes', 'no']));
  });

  it('размер выборки: засчитываются обе формулы в пределах 5%, но не грубая ошибка', () => {
    const q = makeAbQuestion('sample_size', 7);
    const [h, classic] = q.accept!.n;
    expect(Math.abs(h - classic) / h).toBeLessThan(0.05);
    expect(gradeAb(q, { n: String(classic) }, null).correct).toBe(1);
    expect(gradeAb(q, { n: String(Math.round(h * 1.04)) }, null).correct).toBe(1);
    expect(gradeAb(q, { n: String(Math.round(h * 2)) }, null).correct).toBe(0);
    expect(gradeAb(q, { n: String(Math.round(h / 2)) }, null).correct).toBe(0);
  });

  it('p-value можно ввести в процентах; пустой ответ — не ответ', () => {
    const q = makeAbQuestion('ztest', 3);
    const p = q.expected.p;
    const g = gradeAb(q, { z: '', p: `${(p * 100).toFixed(2).replace('.', ',')}%` }, null);
    expect(g.fields.find((f) => f.key === 'p')?.ok).toBe(true);
    expect(g.fields.find((f) => f.key === 'z')).toMatchObject({ ok: false, empty: true });
    expect(gradeAb(q, {}, null).answered).toBe(false);
  });

  it('числа и существительные в тексте согласованы: «751 покупка», «14 972 пользователя»', () => {
    const forms: Record<string, [string, string, string]> = {
      пользовател: ['пользователь', 'пользователя', 'пользователей'],
      покуп: ['покупка', 'покупки', 'покупок'],
    };
    let checked = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const { text } = makeAbQuestion('ztest', seed);
      for (const m of text.matchAll(/\*\*([\d\s]+)\*\* (пользовател|покуп)([а-яё]*)/g)) {
        const n = Number(m[1].replace(/\D/g, ''));
        expect(m[2] + m[3]).toBe(plural(n, ...forms[m[2]]));
        checked++;
      }
    }
    expect(checked).toBe(300 * 4);
  });
});

describe('подбор задач', () => {
  const src = (over: Partial<PlanSource> = {}): PlanSource => ({
    sql: SQL_TASKS,
    prob: PROB_TEMPLATES,
    cases: CASES,
    solved: () => false,
    used: new Set(),
    ...over,
  });

  it('на реальных задачах: уровни, темы и кейс подходят под формат', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const plan = planSession(src(), mulberry32(seed));
      expect(TASK_BY_ID.get(plan.sqlB)?.level).toBe('B');
      expect(TASK_BY_ID.get(plan.sqlC)?.level).toBe('C');
      const [a, b] = plan.prob.map((id) => TEMPLATE_BY_ID.get(id)!);
      expect(a.id).not.toBe(b.id);
      expect(a.topic).not.toBe(b.topic);
      expect([a.topic, b.topic]).not.toContain('testing');
      expect(a.level).toBe('B');
      expect(b.level).toBe('C');
      const c = CASES.find((x) => x.id === plan.caseId)!;
      expect(c.kind).toBe('open');
      expect(c.minutes).toBeLessThanOrEqual(15);
      expect(AB_TYPES).toContain(plan.abType);
    }
  });

  it('сначала — не решённое в модулях и не встречавшееся на прошлых собеседованиях', () => {
    const fresh = SQL_TASKS.find((t) => t.level === 'C')!;
    const plan = planSession(
      src({
        solved: (m, id) => m === 'sql' && id !== fresh.id,
        used: new Set(SQL_TASKS.filter((t) => t.level === 'B').map((t) => `sql:${t.id}`)),
        lastAbType: 'ztest',
      }),
      mulberry32(5),
    );
    expect(plan.sqlC).toBe(fresh.id);
    expect(plan.abType).not.toBe('ztest');
  });

  it('задачи прошлых сессий собираются в used', () => {
    const s = newSession(
      { sqlB: 'S10', sqlC: 'S30', prob: ['P01', 'P02'], caseId: 'K02', abType: 'srm' },
      0,
      mulberry32(1),
      { sqlB: '', sqlC: '' },
    );
    expect([...usedInSessions([s])].sort()).toEqual(
      ['cases:K02', 'probability:P01', 'probability:P02', 'sql:S10', 'sql:S30'].sort(),
    );
  });
});

describe('сессия', () => {
  const start = Date.UTC(2026, 0, 1, 10);
  const make = () =>
    newSession(
      { sqlB: 'S10', sqlC: 'S30', prob: ['P01', 'P02'], caseId: 'K02', abType: 'srm' },
      start,
      mulberry32(1),
      { sqlB: 'B', sqlC: 'C' },
    );

  it('время по блокам: открытый отрезок, переключения, досрочное завершение', () => {
    let s = make();
    expect(s.blocks.map((b) => b.kind)).toEqual(BLOCKS.map((b) => b.kind));
    expect(timeLeft(s, start + 10 * MIN)).toBe(35 * MIN);
    expect(spentIn(s, 0, start + 3 * MIN)).toBe(3 * MIN);
    s = switchBlock(s, 2, start + 5 * MIN);
    s = switchBlock(s, 0, start + 7 * MIN);
    expect(spentIn(s, 0, start + 8 * MIN)).toBe(6 * MIN);
    expect(spentIn(s, 2, start + 8 * MIN)).toBe(2 * MIN);
    s = closeSession(s, start + 20 * MIN, 'user');
    expect(s).toMatchObject({ finishedAt: start + 20 * MIN, endedBy: 'user' });
    expect(s.spentMs[0]).toBe(18 * MIN);
    expect(s.spentMs.reduce((a, b) => a + b, 0)).toBe(20 * MIN);
    expect(switchBlock(s, 3, start + 21 * MIN)).toBe(s);
  });

  it('по таймеру: время не выходит за 45 минут, даже если вкладку открыли позже', () => {
    const s = closeSession(make(), start + 3 * 60 * MIN, 'time');
    expect(s.finishedAt).toBe(start + MOCK_MINUTES * MIN);
    expect(s.spentMs[0]).toBe(MOCK_MINUTES * MIN);
    expect(timeLeft(s, start + 5 * 60 * MIN)).toBe(0);
  });

  it('баллы: частичный ответ, пустой ответ, кейс ждёт самопроверки', () => {
    expect(scoreResult(15, { answered: true, correct: 2, total: 3 })).toMatchObject({
      points: 10,
      status: 'partial',
      note: 'верно 2 из 3',
    });
    expect(scoreResult(10, { answered: false, correct: 0, total: 1 }).status).toBe('empty');
    expect(scoreResult(10, { answered: true, correct: 1, total: 1 })).toMatchObject({
      points: 10,
      status: 'ok',
    });
    expect(caseResult(30, true, undefined, 9).status).toBe('pending');
    expect(caseResult(30, true, [0, 1, 2, 2], 9)).toMatchObject({ points: 10, status: 'partial' });
    expect(caseResult(30, false, [1], 9).status).toBe('empty');
    expect(
      totalPoints([
        { points: 10, max: 10, status: 'ok', note: '' },
        { points: 5, max: 15, status: 'partial', note: '' },
      ]),
    ).toBe(15);
  });

  it('пустой SQL — только комментарии', () => {
    expect(isBlankSql('-- S10. Заголовок\n-- Ctrl+Enter\n\n')).toBe(true);
    expect(isBlankSql('/* черновик */\n  ')).toBe(true);
    expect(isBlankSql('-- шапка\nSELECT 1')).toBe(false);
  });

  it('задачи на вероятность проверяются по варианту из зерна', async () => {
    const numeric = PROB_TEMPLATES.find((t) => t.kind === 'numeric')!;
    const choice = PROB_TEMPLATES.find((t) => t.kind === 'choice')!;

    const sol = await loadSolution(numeric);
    const block: ProbBlock = {
      kind: 'prob',
      templateId: numeric.id,
      seed: 99,
      inputs: {},
      selected: [],
    };
    const env = solveVariant(sol, generateVariant(numeric, 99, sol).params);
    expect(gradeProb(numeric, sol, block).answered).toBe(false);
    if (numeric.kind !== 'numeric') throw new Error('ожидалась числовая задача');
    for (const f of numeric.answers) block.inputs[f.key] = String(env[f.key]);
    expect(gradeProb(numeric, sol, block)).toMatchObject({ answered: true });
    const g = gradeProb(numeric, sol, block);
    expect(g.correct).toBe(g.total);
    block.inputs[numeric.answers[0].key] = String(env[numeric.answers[0].key] + 1000);
    expect(gradeProb(numeric, sol, block).correct).toBe(g.total - 1);

    const csol = await loadSolution(choice);
    const right = gradeProb(choice, csol, {
      kind: 'prob',
      templateId: choice.id,
      seed: 5,
      inputs: {},
      selected: [],
    }).right!;
    const cblock: ProbBlock = {
      kind: 'prob',
      templateId: choice.id,
      seed: 5,
      inputs: {},
      selected: right,
    };
    expect(gradeProb(choice, csol, cblock).correct).toBe(1);
    const shown = generateVariant(choice, 5, csol).options!;
    const wrong = shown.find((i) => !right.includes(i))!;
    expect(gradeProb(choice, csol, { ...cblock, selected: [...right, wrong] }).correct).toBe(0);
  });
});
