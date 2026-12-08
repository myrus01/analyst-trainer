import { isGradedAttempt, type Attempt, type TaskProgress } from '../../lib/progress/db';
import type { Level } from '../sql/types';

/**
 * Модули, у проверок которых есть темы: теги SQL-задач, темы вероятности, карточки метрик
 * в задачах на расчёт, тип метрики A/B-эксперимента. Из их задач собирается тренировка.
 */
export type TopicModule = 'sql' | 'probability' | 'metrics' | 'abtest';
export const TOPIC_MODULES: TopicModule[] = ['sql', 'probability', 'metrics', 'abtest'];

/** Тема слабая, если точность ниже 60%… */
export const WEAK_THRESHOLD = 0.6;
/** …и по ней хотя бы 3 проверки: одна ошибка — ещё не слабая тема. */
export const WEAK_MIN_ATTEMPTS = 3;
/** Точность — по последним 20 проверкам темы: старые ошибки не держат тему слабой вечно. */
export const TOPIC_WINDOW = 20;
export const TRAINING_SIZE = 10;

export interface TopicStat {
  /** `${module}:${tag}` */
  key: string;
  module: TopicModule;
  tag: string;
  /** Проверок в окне (не больше TOPIC_WINDOW). */
  attempts: number;
  correct: number;
  /** 0…1 */
  accuracy: number;
  lastTs: number;
}

export const topicKey = (module: TopicModule, tag: string) => `${module}:${tag}`;

const isTopicModule = (m: string): m is TopicModule => (TOPIC_MODULES as string[]).includes(m);

/** Точность по темам; сначала самые слабые. */
export function topicStats(attempts: Attempt[], window = TOPIC_WINDOW): TopicStat[] {
  const groups = new Map<string, { module: TopicModule; tag: string; items: Attempt[] }>();
  for (const a of attempts) {
    if (!isTopicModule(a.module) || !isGradedAttempt(a)) continue;
    for (const tag of new Set(a.tags ?? [])) {
      const key = topicKey(a.module, tag);
      const g = groups.get(key);
      if (g) g.items.push(a);
      else groups.set(key, { module: a.module, tag, items: [a] });
    }
  }
  const out: TopicStat[] = [];
  for (const [key, g] of groups) {
    const recent = [...g.items].sort((x, y) => y.ts - x.ts).slice(0, window);
    const correct = recent.filter((a) => a.correct).length;
    out.push({
      key,
      module: g.module,
      tag: g.tag,
      attempts: recent.length,
      correct,
      accuracy: correct / recent.length,
      lastTs: recent[0].ts,
    });
  }
  return out.sort(
    (a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts || a.key.localeCompare(b.key),
  );
}

export const isWeak = (s: TopicStat) =>
  s.attempts >= WEAK_MIN_ATTEMPTS && s.accuracy < WEAK_THRESHOLD;

export const weakTopics = (stats: TopicStat[]) => stats.filter(isWeak);

export interface TrainCandidate {
  module: TopicModule;
  id: string;
  level?: Level;
  tags: string[];
}

export interface TrainPick {
  module: TopicModule;
  id: string;
  /** Слабая тема (ключ), ради которой задача в подборке; нет — добор из того же модуля. */
  topic?: string;
}

const LEVEL_ORDER: Record<Level, number> = { A: 0, B: 1, C: 2 };

/**
 * Подборка для тренировки: по кругу из каждой слабой темы (самые слабые — первыми) берётся
 * задача — сначала нерешённые, потом решённые с ошибками, внутри — от простых к сложным.
 * Если задач по слабым темам меньше n — добор из тех же модулей в том же порядке.
 */
export function buildTrainingSet(
  weak: TopicStat[],
  catalog: TrainCandidate[],
  progressOf: (module: TopicModule, id: string) => TaskProgress | undefined,
  n = TRAINING_SIZE,
): TrainPick[] {
  const rank = (c: TrainCandidate) => {
    const p = progressOf(c.module, c.id);
    if (p?.status !== 'solved') return 0;
    return p.failedChecks > 0 ? 1 : 2;
  };
  const order = (a: TrainCandidate, b: TrainCandidate) =>
    rank(a) - rank(b) ||
    LEVEL_ORDER[a.level ?? 'B'] - LEVEL_ORDER[b.level ?? 'B'] ||
    a.id.localeCompare(b.id);
  const keyOf = (c: { module: TopicModule; id: string }) => `${c.module}:${c.id}`;

  const queues = weak.map((t) => ({
    topic: t.key,
    items: catalog.filter((c) => c.module === t.module && c.tags.includes(t.tag)).sort(order),
  }));
  const picked = new Map<string, TrainPick>();
  let added = true;
  while (picked.size < n && added) {
    added = false;
    for (const q of queues) {
      if (picked.size >= n) break;
      const c = q.items.find((x) => !picked.has(keyOf(x)));
      if (c) {
        picked.set(keyOf(c), { module: c.module, id: c.id, topic: q.topic });
        added = true;
      }
    }
  }
  if (picked.size < n && weak.length > 0) {
    const modules = new Set(weak.map((t) => t.module));
    const rest = catalog.filter((c) => modules.has(c.module) && !picked.has(keyOf(c))).sort(order);
    for (const c of rest.slice(0, n - picked.size)) {
      picked.set(keyOf(c), { module: c.module, id: c.id });
    }
  }
  return [...picked.values()];
}

/** Задачи подборки, решённые верно после её создания. */
export function trainingDone(createdAt: number, attempts: Attempt[]): Set<string> {
  return new Set(
    attempts.filter((a) => a.correct && a.ts >= createdAt).map((a) => `${a.module}:${a.taskId}`),
  );
}
