import type { Rng } from '../../lib/stats/random';
import type { Level } from '../sql/types';
import { AB_TYPES } from './ab';
import type { AbQuestionType, MockSession } from './types';

export interface PlanSource {
  sql: { id: string; level: Level }[];
  prob: { id: string; level: Level; topic: string }[];
  cases: { id: string; kind: 'data' | 'open'; minutes: number }[];
  solved: (module: 'sql' | 'probability' | 'cases', id: string) => boolean;
  /** Ключи `${модуль}:${id}` задач из прошлых собеседований. */
  used: Set<string>;
  lastAbType?: AbQuestionType;
}

export interface Plan {
  sqlB: string;
  sqlC: string;
  prob: [string, string];
  caseId: string;
  abType: AbQuestionType;
}

/** Тема «p-value, ошибки, мощность» — забота блока A/B; в задачах на вероятность её нет. */
const PROB_EXCLUDED_TOPIC = 'testing';
/** Кейс на собеседовании — разбор без задания на данных и не длиннее 15 минут. */
const CASE_MAX_MINUTES = 15;

/** Случайный элемент из «самых свежих»: не решённых в модуле и не встречавшихся на собеседованиях. */
function choose<T extends { id: string }>(
  items: T[],
  staleness: (t: T) => number,
  rng: Rng,
): T | undefined {
  if (items.length === 0) return undefined;
  const best = Math.min(...items.map(staleness));
  const pool = items.filter((t) => staleness(t) === best);
  return pool[Math.floor(rng() * pool.length)];
}

export function planSession(src: PlanSource, rng: Rng): Plan {
  const stale = (module: 'sql' | 'probability' | 'cases') => (t: { id: string }) =>
    Number(src.solved(module, t.id)) + Number(src.used.has(`${module}:${t.id}`));

  const sqlOf = (level: Level) => {
    const t = choose(
      src.sql.filter((x) => x.level === level),
      stale('sql'),
      rng,
    );
    if (!t) throw new Error(`Нет SQL-задач уровня ${level}`);
    return t.id;
  };

  const probPool = src.prob.filter((t) => t.topic !== PROB_EXCLUDED_TOPIC);
  const p1 =
    choose(
      probPool.filter((t) => t.level === 'B'),
      stale('probability'),
      rng,
    ) ?? choose(probPool, stale('probability'), rng);
  if (!p1) throw new Error('Нет задач на вероятность');
  const rest = probPool.filter((t) => t.id !== p1.id && t.topic !== p1.topic);
  const p2 =
    choose(
      rest.filter((t) => t.level === 'C'),
      stale('probability'),
      rng,
    ) ??
    choose(rest, stale('probability'), rng) ??
    choose(
      probPool.filter((t) => t.id !== p1.id),
      stale('probability'),
      rng,
    );
  if (!p2) throw new Error('Нужно хотя бы две задачи на вероятность');

  const open = src.cases.filter((c) => c.kind === 'open');
  const c =
    choose(
      open.filter((x) => x.minutes <= CASE_MAX_MINUTES),
      stale('cases'),
      rng,
    ) ?? choose(open, stale('cases'), rng);
  if (!c) throw new Error('Нет кейсов-разборов');

  const types = AB_TYPES.filter((t) => t !== src.lastAbType);
  return {
    sqlB: sqlOf('B'),
    sqlC: sqlOf('C'),
    prob: [p1.id, p2.id],
    caseId: c.id,
    abType: types[Math.floor(rng() * types.length)],
  };
}

/** Задачи, уже встречавшиеся на собеседованиях, — чтобы следующее было из новых. */
export function usedInSessions(sessions: MockSession[]): Set<string> {
  const used = new Set<string>();
  for (const s of sessions) {
    for (const b of s.blocks) {
      if (b.kind === 'sql') used.add(`sql:${b.taskId}`);
      else if (b.kind === 'prob') used.add(`probability:${b.templateId}`);
      else if (b.kind === 'case') used.add(`cases:${b.caseId}`);
    }
  }
  return used;
}
