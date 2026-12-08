import { localDay } from '../../lib/format';
import type { TaskProgress } from '../../lib/progress/db';
import { pickCardsForToday } from '../metrics/cards';
import { CARD_BY_ID } from '../metrics/content';
import { PROB_TEMPLATES, TEMPLATE_BY_ID } from '../probability/templates';
import { PROB_TOPICS, type ProbTemplate } from '../probability/types';
import { SQL_TASKS, TASK_BY_ID } from '../sql/tasks';
import type { Level, SqlTask } from '../sql/types';

const LEVEL_ORDER: Record<Level, number> = { A: 0, B: 1, C: 2 };
export const SQL_PER_DAY = 2;
export const PROB_PER_DAY = 1;

const isStarted = (p?: TaskProgress) => Boolean(p && (p.checks > 0 || p.draft));

/** SQL-задачи на сегодня: нерешённые; сначала начатые, затем по уровню и номеру. */
export function pickSqlForToday(
  tasks: SqlTask[],
  progress: Map<string, TaskProgress>,
  n = SQL_PER_DAY,
): string[] {
  return tasks
    .filter((t) => progress.get(t.id)?.status !== 'solved')
    .sort(
      (a, b) =>
        Number(isStarted(progress.get(b.id))) - Number(isStarted(progress.get(a.id))) ||
        LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] ||
        a.id.localeCompare(b.id),
    )
    .slice(0, n)
    .map((t) => t.id);
}

/**
 * Задачи по вероятности на сегодня: нерешённые; сначала начатые, затем по уровню,
 * а внутри уровня темы чередуются (комбинаторика → Байес → распределения → …).
 */
export function pickProbForToday(
  templates: ProbTemplate[],
  progress: Map<string, TaskProgress>,
  n = PROB_PER_DAY,
): string[] {
  const topicOrder = new Map(PROB_TOPICS.map((t, i) => [t.id, i]));
  const rank = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const t of [...templates].sort((a, b) => a.id.localeCompare(b.id))) {
    const key = `${t.level}:${t.topic}`;
    const r = seen.get(key) ?? 0;
    rank.set(t.id, r);
    seen.set(key, r + 1);
  }
  return templates
    .filter((t) => progress.get(t.id)?.status !== 'solved')
    .sort(
      (a, b) =>
        Number(isStarted(progress.get(b.id))) - Number(isStarted(progress.get(a.id))) ||
        LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] ||
        (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0) ||
        (topicOrder.get(a.topic) ?? 0) - (topicOrder.get(b.topic) ?? 0),
    )
    .slice(0, n)
    .map((t) => t.id);
}

export interface TodayPlan {
  sql: string[];
  prob: string[];
  /** Карточки метрик: сначала те, что пора повторить, затем новые. */
  cards: string[];
}

const KEY = 'at.today';
type KV = Pick<Storage, 'getItem' | 'setItem'>;
type Saved = { day?: string; sql?: unknown; prob?: unknown; cards?: unknown };

function defaultStorage(): KV | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function validIds(xs: unknown, has: (id: string) => boolean): string[] | undefined {
  return Array.isArray(xs) && xs.length > 0 && xs.every((id) => typeof id === 'string' && has(id))
    ? (xs as string[])
    : undefined;
}

function readSaved(storage: KV | undefined): Saved | undefined {
  try {
    const raw = storage?.getItem(KEY);
    return raw ? (JSON.parse(raw) as Saved) : undefined;
  } catch {
    return undefined; // битая запись — пересчитаем
  }
}

function writeSaved(storage: KV | undefined, value: Saved) {
  try {
    storage?.setItem(KEY, JSON.stringify(value));
  } catch {
    /* приватный режим */
  }
}

/**
 * План на день фиксируется при первом открытии главной: решённые сегодня задачи
 * остаются в списке с галочкой, а не заменяются следующими.
 */
export function todayPlan(
  sqlProgress: Map<string, TaskProgress>,
  probProgress: Map<string, TaskProgress>,
  cardProgress: Map<string, TaskProgress>,
  now = Date.now(),
  storage: KV | undefined = defaultStorage(),
): TodayPlan {
  const day = localDay(now);
  const saved = readSaved(storage);
  const sameDay = saved?.day === day;
  const savedSql = sameDay ? validIds(saved?.sql, (id) => TASK_BY_ID.has(id)) : undefined;
  const savedProb = sameDay ? validIds(saved?.prob, (id) => TEMPLATE_BY_ID.has(id)) : undefined;
  const savedCards = sameDay ? validIds(saved?.cards, (id) => CARD_BY_ID.has(id)) : undefined;
  const plan: TodayPlan = {
    sql: savedSql ?? pickSqlForToday(SQL_TASKS, sqlProgress),
    prob: savedProb ?? pickProbForToday(PROB_TEMPLATES, probProgress),
    cards: savedCards ?? pickCardsForToday(cardProgress, day),
  };
  if (!savedSql || !savedProb || !savedCards) writeSaved(storage, { day, ...plan });
  return plan;
}

/**
 * Карточки из плана на сегодня — для сессии повторения. Если план ещё не составлялся,
 * карточки выбираются и запоминаются (остальную часть плана дополнит главная).
 */
export function todayCards(
  cardProgress: Map<string, TaskProgress>,
  now = Date.now(),
  storage: KV | undefined = defaultStorage(),
): string[] {
  const day = localDay(now);
  const saved = readSaved(storage);
  const sameDay = saved?.day === day;
  const savedCards = sameDay ? validIds(saved?.cards, (id) => CARD_BY_ID.has(id)) : undefined;
  if (savedCards) return savedCards;
  const cards = pickCardsForToday(cardProgress, day);
  writeSaved(storage, { ...(sameDay ? saved : {}), day, cards });
  return cards;
}
