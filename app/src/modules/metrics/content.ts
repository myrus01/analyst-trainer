import { unsealText } from '../../lib/crypto';
import { LEVEL_POINTS } from '../sql/types';
import {
  metricSalt,
  type MetricCard,
  type MetricSolution,
  type MetricTask,
  type MetricTree,
} from './types';

const cardModules = import.meta.glob<MetricCard>('../../content/metrics/cards/*.json', {
  eager: true,
  import: 'default',
});
const taskModules = import.meta.glob<MetricTask>('../../content/metrics/tasks/*.json', {
  eager: true,
  import: 'default',
});
const treeModules = import.meta.glob<MetricTree>('../../content/metrics/trees/*.json', {
  eager: true,
  import: 'default',
});

/** Колода в порядке выдачи новых карточек. */
export const CARDS: MetricCard[] = Object.values(cardModules).sort(
  (a, b) => a.order - b.order || a.id.localeCompare(b.id),
);
export const CARD_BY_ID = new Map(CARDS.map((c) => [c.id, c]));
export const CARD_IDS = CARDS.map((c) => c.id);

export const METRIC_TASKS: MetricTask[] = Object.values(taskModules).sort((a, b) =>
  a.id.localeCompare(b.id),
);
export const METRIC_TASK_BY_ID = new Map(METRIC_TASKS.map((t) => [t.id, t]));
export const METRIC_MAX_POINTS = METRIC_TASKS.reduce((s, t) => s + LEVEL_POINTS[t.level], 0);

export const TREES: MetricTree[] = Object.values(treeModules).sort(
  (a, b) => a.order - b.order || a.id.localeCompare(b.id),
);
export const TREE_BY_ID = new Map(TREES.map((t) => [t.id, t]));

const cache = new Map<string, Promise<MetricSolution>>();

/** Эталон задачи на расчёт: нужен для проверки ответа и разбора. */
export function loadSolution(task: MetricTask): Promise<MetricSolution> {
  let p = cache.get(task.id);
  if (!p) {
    p = unsealText(task.solution_enc, metricSalt(task.id)).then(
      (s) => JSON.parse(s) as MetricSolution,
    );
    p.catch(() => cache.delete(task.id));
    cache.set(task.id, p);
  }
  return p;
}
