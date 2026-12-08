import { describe, expect, it } from 'vitest';
import { blankProgress, type Attempt, type TaskProgress } from '../../lib/progress/db';
import { CATALOG, taskExists, tagLabel } from './catalog';
import { accuracy, activity, avgSolveTime, bestStreak } from './stats';
import {
  buildTrainingSet,
  isWeak,
  topicStats,
  trainingDone,
  weakTopics,
  type TopicModule,
  type TopicStat,
  type TrainCandidate,
} from './topics';
import { loadTraining, saveTraining } from './training';

let ts = Date.UTC(2026, 0, 10, 9);
const att = (module: Attempt['module'], taskId: string, correct: boolean, tags?: string[]) =>
  ({ module, taskId, ts: ts++, correct, elapsedMs: 1000, tags }) as Attempt;

describe('точность по темам', () => {
  it('темы считаются по модулям отдельно; карточки и отправка кейса не входят', () => {
    const stats = topicStats([
      att('sql', 'S01', false, ['join', 'cte']),
      att('sql', 'S01', true, ['join', 'cte']),
      att('metrics', 'M11', false, ['ltv']),
      att('sql', 'S30', false, ['ltv']),
      att('cards', 'ltv', false),
      att('cases', 'K01', true, ['submit']),
      att('cases', 'K01', false, ['data']),
    ]);
    expect(stats.map((s) => [s.key, s.attempts, s.correct])).toEqual([
      ['metrics:ltv', 1, 0],
      ['sql:ltv', 1, 0],
      ['sql:cte', 2, 1],
      ['sql:join', 2, 1],
    ]);
  });

  it('слабая тема — точность ниже 60% при 3+ проверках, по последним 20', () => {
    const a = [
      ...Array.from({ length: 10 }, () => att('probability', 'P1', false, ['bayes'])),
      ...Array.from({ length: 20 }, () => att('probability', 'P1', true, ['bayes'])),
      att('probability', 'P2', false, ['clt']),
      att('probability', 'P2', false, ['clt']),
      att('probability', 'P3', false, ['testing']),
      att('probability', 'P3', true, ['testing']),
      att('probability', 'P3', false, ['testing']),
    ];
    const stats = topicStats(a);
    const bayes = stats.find((s) => s.tag === 'bayes')!;
    expect(bayes).toMatchObject({ attempts: 20, correct: 20, accuracy: 1 });
    expect(isWeak(stats.find((s) => s.tag === 'clt')!)).toBe(false); // только 2 проверки
    expect(weakTopics(stats).map((s) => s.tag)).toEqual(['testing']);
  });

  it('ровно 60% — уже не слабая тема', () => {
    const a = [true, true, true, false, false].map((c) => att('sql', 'S1', c, ['window']));
    expect(weakTopics(topicStats(a))).toEqual([]);
  });
});

describe('подборка «Тренировать слабые темы»', () => {
  const weak = (module: TopicModule, tag: string, accuracy: number): TopicStat => ({
    key: `${module}:${tag}`,
    module,
    tag,
    attempts: 5,
    correct: Math.round(5 * accuracy),
    accuracy,
    lastTs: 0,
  });
  const cat: TrainCandidate[] = [
    { module: 'sql', id: 'S01', level: 'A', tags: ['join'] },
    { module: 'sql', id: 'S02', level: 'C', tags: ['join', 'window'] },
    { module: 'sql', id: 'S03', level: 'B', tags: ['window'] },
    { module: 'sql', id: 'S04', level: 'A', tags: ['window'] },
    { module: 'sql', id: 'S05', level: 'A', tags: ['dates'] },
    { module: 'probability', id: 'P01', level: 'B', tags: ['bayes'] },
    { module: 'probability', id: 'P02', level: 'A', tags: ['clt'] },
  ];
  const solved = (failedChecks: number): TaskProgress => ({
    ...blankProgress('sql', 'x', 10),
    status: 'solved',
    failedChecks,
  });

  it('по кругу из слабых тем: нерешённые → решённые с ошибками → решённые; от простых к сложным', () => {
    const progress = new Map<string, TaskProgress>([
      ['sql:S04', solved(0)],
      ['sql:S03', solved(2)],
    ]);
    const set = buildTrainingSet(
      [weak('sql', 'window', 0.2), weak('probability', 'bayes', 0.4)],
      cat,
      (m, id) => progress.get(`${m}:${id}`),
      4,
    );
    expect(set).toEqual([
      { module: 'sql', id: 'S02', topic: 'sql:window' },
      { module: 'probability', id: 'P01', topic: 'probability:bayes' },
      { module: 'sql', id: 'S03', topic: 'sql:window' },
      { module: 'sql', id: 'S04', topic: 'sql:window' },
    ]);
  });

  it('задач по слабым темам мало — добор из тех же модулей, без повторов', () => {
    const set = buildTrainingSet([weak('probability', 'bayes', 0.1)], cat, () => undefined, 10);
    expect(set).toEqual([
      { module: 'probability', id: 'P01', topic: 'probability:bayes' },
      { module: 'probability', id: 'P02' },
    ]);
  });

  it('нет слабых тем — пустая подборка', () => {
    expect(buildTrainingSet([], cat, () => undefined)).toEqual([]);
  });

  it('на реальном каталоге — 10 задач без повторов', () => {
    const set = buildTrainingSet(
      [weak('sql', 'window', 0.3), weak('probability', 'bayes', 0.5), weak('metrics', 'ltv', 0.4)],
      CATALOG,
      () => undefined,
    );
    expect(set).toHaveLength(10);
    expect(new Set(set.map((p) => `${p.module}:${p.id}`)).size).toBe(10);
    for (const p of set) expect(taskExists(p.module, p.id), p.id).toBe(true);
    expect(tagLabel('sql', 'window')).toBe('оконные функции');
    expect(tagLabel('probability', 'bayes')).toMatch(/Байес/);
  });

  it('решённое верно после сборки подборки отмечается', () => {
    ts = 1000;
    const a = [att('sql', 'S01', true), att('sql', 'S02', false), att('sql', 'S03', true)];
    expect([...trainingDone(1001, a)]).toEqual(['sql:S03']);
  });

  it('хранение подборки: битые данные и исчезнувшие задачи отбрасываются', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    const exists = (_m: TopicModule, id: string) => id !== 'GONE';
    saveTraining(
      {
        createdAt: 5,
        topics: ['sql:join'],
        items: [
          { module: 'sql', id: 'S01', topic: 'sql:join' },
          { module: 'sql', id: 'GONE' },
        ],
      },
      storage,
    );
    expect(loadTraining(exists, storage)).toEqual({
      createdAt: 5,
      topics: ['sql:join'],
      items: [{ module: 'sql', id: 'S01', topic: 'sql:join' }],
    });
    mem.set('at.training', '{oops');
    expect(loadTraining(exists, storage)).toBeUndefined();
    saveTraining(undefined, storage);
    expect(mem.size).toBe(0);
  });
});

describe('статистика по дням', () => {
  const at = (y: number, m: number, d: number, h = 12) =>
    ({
      module: 'sql',
      taskId: 'x',
      ts: new Date(y, m - 1, d, h).getTime(),
      correct: true,
      elapsedMs: 0,
    }) as Attempt;

  it('лучшая серия — через границу месяца, с повторами в один день', () => {
    expect(bestStreak([])).toBe(0);
    expect(
      bestStreak([
        at(2026, 1, 30),
        at(2026, 1, 31, 8),
        at(2026, 1, 31, 23),
        at(2026, 2, 1),
        at(2026, 2, 5),
      ]),
    ).toBe(3);
  });

  it('активность за N дней заканчивается сегодня', () => {
    const now = new Date(2026, 2, 10, 15).getTime();
    const days = activity([at(2026, 3, 10, 1), at(2026, 3, 10, 2), at(2026, 3, 8)], 3, now);
    expect(days).toEqual([
      { day: '2026-03-08', count: 1 },
      { day: '2026-03-09', count: 0 },
      { day: '2026-03-10', count: 2 },
    ]);
    expect(activity([], 7, now)[0].day).toBe('2026-03-04');
  });

  it('точность и среднее время', () => {
    const a = [att('sql', 'S1', true), att('sql', 'S1', false), att('cards', 'c', false)];
    expect(accuracy(a)).toEqual({ checks: 2, correct: 1, pct: 50 });
    expect(accuracy(a, 'probability')).toEqual({ checks: 0, correct: 0, pct: null });
    const p = (status: 'solved' | 'started', ms: number) =>
      ({ ...blankProgress('sql', 'x', 10), status, timeSpentMs: ms }) as TaskProgress;
    expect(
      avgSolveTime([p('solved', 1000), p('solved', 3000), p('started', 9000), undefined]),
    ).toBe(2000);
    expect(avgSolveTime([p('solved', 0)])).toBeNull();
  });
});
