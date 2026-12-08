/** Расписание карточек метрик: состояние SM-2 хранится в прогрессе модуля 'cards'. */
import { localDay } from '../../lib/format';
import { addAttempt, updateProgress, type TaskProgress } from '../../lib/progress/db';
import {
  cardStatus,
  isDue,
  pickForReview,
  review,
  type CardStatus,
  type Grade,
  type SrsState,
} from '../../lib/srs';
import { CARD_IDS, CARDS } from './content';
import type { CardGroup } from './types';

/** Сколько новых карточек в день выдаёт обычная сессия. */
export const NEW_PER_DAY = 10;
/** Карточек метрик в плане «Что решать сегодня». */
export const CARDS_PER_DAY = 5;

export function srsStates(progress: Map<string, TaskProgress> | undefined): Map<string, SrsState> {
  const out = new Map<string, SrsState>();
  for (const [id, p] of progress ?? []) if (p.srs) out.set(id, p.srs);
  return out;
}

/** Новых карточек, впервые повторённых сегодня. */
export function newCardsToday(progress: Map<string, TaskProgress> | undefined, today: string) {
  let n = 0;
  for (const p of progress?.values() ?? []) {
    if (p.srs && localDay(p.firstOpenedAt) === today) n++;
  }
  return n;
}

export interface DeckStats {
  total: number;
  byStatus: Record<CardStatus, number>;
  due: number;
}

export function deckStats(ids: string[], states: Map<string, SrsState>, today: string): DeckStats {
  const byStatus: Record<CardStatus, number> = { new: 0, learning: 0, mature: 0 };
  let due = 0;
  for (const id of ids) {
    const s = states.get(id);
    byStatus[cardStatus(s)]++;
    if (isDue(s, today)) due++;
  }
  return { total: ids.length, byStatus, due };
}

export const groupIds = (group?: CardGroup) =>
  group ? CARDS.filter((c) => c.group === group).map((c) => c.id) : CARD_IDS;

/** Очередь обычной сессии: всё, что пора повторить, и новые в пределах дневного лимита. */
export function sessionCards(
  progress: Map<string, TaskProgress> | undefined,
  today: string,
  opts: { group?: CardGroup; extraNew?: number } = {},
): string[] {
  const newLimit = Math.max(0, NEW_PER_DAY - newCardsToday(progress, today)) + (opts.extraNew ?? 0);
  return pickForReview(groupIds(opts.group), srsStates(progress), today, { newLimit });
}

/** Карточки для плана на день: сначала просроченные, затем новые. */
export function pickCardsForToday(
  progress: Map<string, TaskProgress>,
  today: string,
  n = CARDS_PER_DAY,
): string[] {
  return pickForReview(CARD_IDS, srsStates(progress), today, { newLimit: n, dueLimit: n }).slice(
    0,
    n,
  );
}

/** Оценка карточки в сессии: новое расписание и попытка для статистики и серии дней. */
export async function gradeCard(id: string, q: Grade, elapsedMs: number, now = Date.now()) {
  const today = localDay(now);
  await updateProgress('cards', id, 0, (p) => {
    const srs = review(p.srs, q, today);
    const mature = cardStatus(srs) === 'mature';
    return {
      ...p,
      srs,
      checks: p.checks + 1,
      failedChecks: p.failedChecks + (q < 3 ? 1 : 0),
      status: mature ? 'solved' : 'started',
      solvedAt: mature ? (p.solvedAt ?? now) : p.solvedAt,
      timeSpentMs: p.timeSpentMs + elapsedMs,
    };
  });
  await addAttempt({ module: 'cards', taskId: id, ts: now, correct: q >= 3, elapsedMs });
}
