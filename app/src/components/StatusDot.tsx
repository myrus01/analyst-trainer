import type { TaskProgress } from '../lib/progress/db';
import { IconCheck } from './icons';

/** Кружок статуса задачи в списках: решена / в работе / не начата. */
export function StatusDot({ p }: { p?: TaskProgress }) {
  if (p?.status === 'solved') {
    return (
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
        title="Решено"
      >
        <IconCheck size={14} />
      </span>
    );
  }
  if (p && (p.checks > 0 || p.draft)) {
    return (
      <span className="h-6 w-6 shrink-0 rounded-full border-2 border-amber-400" title="В работе" />
    );
  }
  return (
    <span
      className="h-6 w-6 shrink-0 rounded-full border-2 border-slate-300 dark:border-slate-700"
      title="Не начата"
    />
  );
}
