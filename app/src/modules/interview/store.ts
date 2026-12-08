import type { CaseAiGrade } from '../../lib/claude/caseGrade';
import { addAttempt, updateProgress, type TaskProgress } from '../../lib/progress/db';
import { totalPoints } from './session';
import { MAX_POINTS, type MockSession } from './types';

/** Сессия — запись прогресса модуля interview; status solved — собеседование завершено. */
export function saveSession(
  s: MockSession,
  opts: { silent?: boolean } = {},
): Promise<TaskProgress> {
  return updateProgress(
    'interview',
    s.id,
    MAX_POINTS,
    (p) => {
      const next: TaskProgress = {
        ...p,
        mock: s,
        status: s.finishedAt !== undefined ? 'solved' : 'started',
        score: s.results ? totalPoints(s.results) : 0,
        firstOpenedAt: s.startedAt,
      };
      if (s.finishedAt !== undefined) next.solvedAt = s.finishedAt;
      return next;
    },
    opts,
  );
}

/** Оценка кейса через Claude — дописывается к сохранённой сессии, даже если отчёт уже закрыт. */
export async function saveCaseAi(id: string, g: CaseAiGrade): Promise<void> {
  await updateProgress('interview', id, MAX_POINTS, (p) =>
    p.mock ? { ...p, mock: { ...p.mock, caseAi: g } } : p,
  );
}

/** Сессии из записей прогресса — новые сверху. Записи без валидной сессии пропускаются. */
export function sessionsOf(records: Iterable<TaskProgress>): MockSession[] {
  const out: MockSession[] = [];
  for (const p of records) {
    const s = p.mock;
    if (
      s &&
      typeof s.id === 'string' &&
      typeof s.startedAt === 'number' &&
      Array.isArray(s.blocks) &&
      s.blocks.length === 6 &&
      Array.isArray(s.spentMs)
    ) {
      out.push(s);
    }
  }
  return out.sort((a, b) => b.startedAt - a.startedAt);
}

export interface MockAttempt {
  module: 'sql' | 'probability';
  taskId: string;
  correct: boolean;
  elapsedMs: number;
  level?: string;
  tags?: string[];
}

/** Проверки собеседования идут в точность, серию и слабые темы; баллы модулей не меняются. */
export async function recordAttempts(ts: number, items: MockAttempt[]): Promise<void> {
  for (const a of items) await addAttempt({ ...a, ts, source: 'mock' });
}
