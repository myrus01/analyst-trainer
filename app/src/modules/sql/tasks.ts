import type { SqlTask } from './types';

const modules = import.meta.glob<SqlTask>('../../content/sql/*.json', {
  eager: true,
  import: 'default',
});

/** Все задачи из src/content/sql/*.json, отсортированные по id. */
export const SQL_TASKS: SqlTask[] = Object.values(modules).sort((a, b) => a.id.localeCompare(b.id));

export const TASK_BY_ID = new Map(SQL_TASKS.map((t) => [t.id, t]));

export const ALL_TAGS = [...new Set(SQL_TASKS.flatMap((t) => t.tags))].sort();
