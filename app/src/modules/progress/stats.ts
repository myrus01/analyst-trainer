import { localDay } from '../../lib/format';
import {
  isGradedAttempt,
  type Attempt,
  type ModuleId,
  type TaskProgress,
} from '../../lib/progress/db';

const parseDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const nextDay = (day: string) => {
  const d = parseDay(day);
  d.setDate(d.getDate() + 1);
  return localDay(d.getTime());
};

/** Самая длинная серия дней подряд с хотя бы одной проверкой. */
export function bestStreak(attempts: Attempt[]): number {
  const days = [...new Set(attempts.map((a) => localDay(a.ts)))].sort();
  let best = 0;
  let run = 0;
  let prev: string | undefined;
  for (const day of days) {
    run = prev !== undefined && nextDay(prev) === day ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }
  return best;
}

export interface DayActivity {
  /** YYYY-MM-DD, локальная дата */
  day: string;
  /** Все действия с ответом: проверки, оценки карточек, отправка кейса. */
  count: number;
}

/** Активность за последние `days` дней, от старых к новым; последний — сегодня. */
export function activity(attempts: Attempt[], days: number, now = Date.now()): DayActivity[] {
  const counts = new Map<string, number>();
  for (const a of attempts) {
    const k = localDay(a.ts);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const d = new Date(now);
  d.setDate(d.getDate() - (days - 1));
  const out: DayActivity[] = [];
  for (let i = 0; i < days; i++) {
    const day = localDay(d.getTime());
    out.push({ day, count: counts.get(day) ?? 0 });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export interface Accuracy {
  checks: number;
  correct: number;
  /** 0…100, null — проверок не было */
  pct: number | null;
}

/** Точность проверок: всех или одного модуля. Оценки карточек и отправка кейса не входят. */
export function accuracy(attempts: Attempt[], module?: ModuleId): Accuracy {
  const graded = attempts.filter((a) => isGradedAttempt(a) && (!module || a.module === module));
  const correct = graded.filter((a) => a.correct).length;
  return {
    checks: graded.length,
    correct,
    pct: graded.length ? Math.round((100 * correct) / graded.length) : null,
  };
}

/** Среднее время до решения по решённым задачам, мс; null — решённых с замером нет. */
export function avgSolveTime(records: (TaskProgress | undefined)[]): number | null {
  const times = records
    .filter((p) => p?.status === 'solved' && p.timeSpentMs > 0)
    .map((p) => p!.timeSpentMs);
  return times.length ? times.reduce((a, b) => a + b, 0) / times.length : null;
}
