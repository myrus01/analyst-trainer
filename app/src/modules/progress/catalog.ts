import { EXP_BY_ID, EXPERIMENTS } from '../abtest/experiments';
import { CARD_BY_ID, METRIC_TASK_BY_ID, METRIC_TASKS } from '../metrics/content';
import { PROB_TEMPLATES, TEMPLATE_BY_ID } from '../probability/templates';
import { TOPIC_LABEL, type ProbTopic } from '../probability/types';
import { sqlTagLabel } from '../sql/tags';
import { SQL_TASKS, TASK_BY_ID } from '../sql/tasks';
import type { Level } from '../sql/types';
import type { TopicModule, TrainCandidate } from './topics';

export const MODULE_LABEL: Record<TopicModule, string> = {
  sql: 'SQL',
  probability: 'Вероятность',
  metrics: 'Метрики',
  abtest: 'A/B',
};

/** Задачи, из которых собирается тренировка, с темами — как их пишут в проверки. */
export const CATALOG: TrainCandidate[] = [
  ...SQL_TASKS.map((t) => ({ module: 'sql' as const, id: t.id, level: t.level, tags: t.tags })),
  ...PROB_TEMPLATES.map((t) => ({
    module: 'probability' as const,
    id: t.id,
    level: t.level,
    tags: [t.topic],
  })),
  ...METRIC_TASKS.map((t) => ({
    module: 'metrics' as const,
    id: t.id,
    level: t.level,
    tags: t.cards,
  })),
  ...EXPERIMENTS.map((e) => ({ module: 'abtest' as const, id: e.id, tags: [e.primary.kind] })),
];

const AB_KIND_LABEL: Record<string, string> = {
  prop: 'доли и конверсии',
  mean: 'средние (AOV)',
};

export function tagLabel(module: TopicModule, tag: string): string {
  switch (module) {
    case 'sql':
      return sqlTagLabel(tag);
    case 'probability':
      return TOPIC_LABEL[tag as ProbTopic] ?? tag;
    case 'metrics':
      return CARD_BY_ID.get(tag)?.term ?? tag;
    case 'abtest':
      return AB_KIND_LABEL[tag] ?? tag;
  }
}

/** Где тренировать тему в самом модуле. */
export function topicHref(module: TopicModule, tag: string): string {
  switch (module) {
    case 'sql':
      return `/sql?tag=${encodeURIComponent(tag)}`;
    case 'probability':
      return `/probability?topic=${encodeURIComponent(tag)}`;
    case 'metrics':
      return '/metrics?tab=tasks';
    case 'abtest':
      return '/ab?tab=exp';
  }
}

export interface TaskInfo {
  title: string;
  level?: Level;
  href: string;
}

export function taskInfo(module: TopicModule, id: string): TaskInfo | undefined {
  switch (module) {
    case 'sql': {
      const t = TASK_BY_ID.get(id);
      return t && { title: t.title, level: t.level, href: `/sql/${id}` };
    }
    case 'probability': {
      const t = TEMPLATE_BY_ID.get(id);
      return t && { title: t.title, level: t.level, href: `/probability/${id}` };
    }
    case 'metrics': {
      const t = METRIC_TASK_BY_ID.get(id);
      return t && { title: t.title, level: t.level, href: `/metrics/task/${id}` };
    }
    case 'abtest': {
      const e = EXP_BY_ID.get(id);
      return e && { title: e.title, href: `/ab/${id}` };
    }
  }
}

export const taskExists = (module: TopicModule, id: string) => taskInfo(module, id) !== undefined;
