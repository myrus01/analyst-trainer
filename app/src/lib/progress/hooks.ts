import { useEffect, useState } from 'react';
import {
  listAttempts,
  listProgress,
  onProgressChange,
  type Attempt,
  type ModuleId,
  type TaskProgress,
} from './db';

/** Все записи прогресса модуля; перечитываются при любом изменении. */
export function useProgressMap(module: ModuleId): Map<string, TaskProgress> | undefined {
  const [map, setMap] = useState<Map<string, TaskProgress>>();
  useEffect(() => {
    let alive = true;
    const load = () =>
      void listProgress(module).then((items) => {
        if (alive) setMap(new Map(items.map((p) => [p.taskId, p])));
      });
    load();
    const off = onProgressChange(load);
    return () => {
      alive = false;
      off();
    };
  }, [module]);
  return map;
}

export function useAttempts(): Attempt[] | undefined {
  const [items, setItems] = useState<Attempt[]>();
  useEffect(() => {
    let alive = true;
    const load = () =>
      void listAttempts().then((a) => {
        if (alive) setItems(a);
      });
    load();
    const off = onProgressChange(load);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return items;
}

const dayKey = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** Серия дней подряд с хотя бы одной проверкой (заканчивается сегодня или вчера). */
export function streakDays(attempts: Attempt[], now = Date.now()): number {
  const days = new Set(attempts.map((a) => dayKey(a.ts)));
  const d = new Date(now);
  if (!days.has(dayKey(d.getTime()))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d.getTime()))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
