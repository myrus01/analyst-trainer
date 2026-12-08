/** Жизненный цикл пробного собеседования и баллы по блокам. Чистые функции — покрыты тестами. */
import { checkField, generateVariant, solveVariant, type FieldResult } from '../probability/engine';
import type { ProbSolution, ProbTemplate } from '../probability/types';
import { SECTION_KEYS, type CaseSectionKey } from '../cases/types';
import type { Plan } from './plan';
import {
  BLOCKS,
  MOCK_MINUTES,
  type BlockResult,
  type CaseBlock,
  type MockSession,
  type ProbBlock,
  type ResultStatus,
} from './types';

const seedOf = (rng: () => number) => Math.floor(rng() * 2 ** 31);

export const sqlStub = (id: string, title: string) =>
  `-- ${id}. ${title}\n-- Ctrl+Enter — запустить. Проверка — в отчёте после собеседования.\n\n`;

export function newSession(
  plan: Plan,
  now: number,
  rng: () => number,
  titles: { sqlB: string; sqlC: string },
): MockSession {
  const sections = Object.fromEntries(SECTION_KEYS.map((k) => [k, ''])) as Record<
    CaseSectionKey,
    string
  >;
  return {
    id: `mock-${now}`,
    startedAt: now,
    limitMs: MOCK_MINUTES * 60_000,
    blocks: [
      { kind: 'sql', taskId: plan.sqlB, sql: sqlStub(plan.sqlB, titles.sqlB) },
      { kind: 'sql', taskId: plan.sqlC, sql: sqlStub(plan.sqlC, titles.sqlC) },
      { kind: 'prob', templateId: plan.prob[0], seed: seedOf(rng), inputs: {}, selected: [] },
      { kind: 'prob', templateId: plan.prob[1], seed: seedOf(rng), inputs: {}, selected: [] },
      { kind: 'ab', type: plan.abType, seed: seedOf(rng), inputs: {}, choice: null },
      { kind: 'case', caseId: plan.caseId, sections },
    ],
    spentMs: BLOCKS.map(() => 0),
    active: 0,
    activeSince: now,
  };
}

/** Момент окончания: досрочно — сейчас; по таймеру — ровно в конце отведённого времени. */
const deadline = (s: MockSession) => s.startedAt + s.limitMs;

export function timeLeft(s: MockSession, now: number): number {
  return deadline(s) - (s.finishedAt ?? now);
}

/** Время в блоке с учётом открытого сейчас отрезка. */
export function spentIn(s: MockSession, i: number, now: number): number {
  if (s.finishedAt !== undefined || s.active !== i) return s.spentMs[i];
  return s.spentMs[i] + Math.max(0, Math.min(now, deadline(s)) - s.activeSince);
}

export function switchBlock(s: MockSession, to: number, now: number): MockSession {
  if (to === s.active || s.finishedAt !== undefined) return s;
  const spentMs = [...s.spentMs];
  spentMs[s.active] = spentIn(s, s.active, now);
  return { ...s, spentMs, active: to, activeSince: Math.min(now, deadline(s)) };
}

export function closeSession(s: MockSession, now: number, endedBy: 'time' | 'user'): MockSession {
  if (s.finishedAt !== undefined) return s;
  const end = Math.min(now, deadline(s));
  const spentMs = [...s.spentMs];
  spentMs[s.active] = spentIn(s, s.active, end);
  return { ...s, spentMs, finishedAt: end, endedBy, activeSince: end };
}

// ------------------------------------------------------------------ баллы

export function scoreResult(
  max: number,
  g: { answered: boolean; correct: number; total: number },
): BlockResult {
  if (!g.answered) return { points: 0, max, status: 'empty', note: 'нет ответа' };
  const status: ResultStatus = g.correct === g.total ? 'ok' : g.correct > 0 ? 'partial' : 'wrong';
  return {
    points: Math.round((max * g.correct) / g.total),
    max,
    status,
    note:
      g.total === 1 ? (status === 'ok' ? 'верно' : 'неверно') : `верно ${g.correct} из ${g.total}`,
  };
}

export interface ProbGrade {
  answered: boolean;
  correct: number;
  total: number;
  /** Для числовых задач — проверка каждого поля. */
  fields?: FieldResult[];
  /** Для задач с выбором — индексы верных вариантов среди показанных. */
  right?: number[];
}

export function gradeProb(tpl: ProbTemplate, sol: ProbSolution, b: ProbBlock): ProbGrade {
  const variant = generateVariant(tpl, b.seed, sol);
  if (tpl.kind === 'numeric') {
    const env = solveVariant(sol, variant.params);
    const answered = tpl.answers.some((f) => (b.inputs[f.key] ?? '').trim() !== '');
    const fields = tpl.answers.map((f) => checkField(f, b.inputs[f.key] ?? '', env[f.key]));
    return { answered, fields, correct: fields.filter((r) => r.ok).length, total: fields.length };
  }
  const right = (variant.options ?? []).filter((i) => sol.options?.[i]?.correct);
  const ok = right.length === b.selected.length && right.every((i) => b.selected.includes(i));
  return { answered: b.selected.length > 0, right, correct: ok ? 1 : 0, total: 1 };
}

export const caseAnswered = (b: CaseBlock) =>
  Object.values(b.sections).some((t) => t.trim() !== '');

/** Кейс оценивается самостоятельно по рубрике: балл — доля отмеченных пунктов. */
export function caseResult(
  max: number,
  answered: boolean,
  ticked: number[] | undefined,
  rubricSize: number,
): BlockResult {
  if (!answered) return { points: 0, max, status: 'empty', note: 'нет ответа' };
  if (!ticked) return { points: 0, max, status: 'pending', note: 'ждёт самопроверки по рубрике' };
  const k = Math.min(new Set(ticked).size, rubricSize);
  return {
    points: rubricSize ? Math.round((max * k) / rubricSize) : 0,
    max,
    status: k === rubricSize ? 'ok' : k > 0 ? 'partial' : 'wrong',
    note: `рубрика: ${k} из ${rubricSize}`,
  };
}

/** Комментарии и пробелы — ещё не ответ. */
export const isBlankSql = (sql: string) =>
  sql
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[^\n]*/g, '')
    .trim() === '';

export const totalPoints = (results: BlockResult[]) => results.reduce((s, r) => s + r.points, 0);
