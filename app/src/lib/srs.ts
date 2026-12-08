/**
 * Интервальное повторение по алгоритму SM-2 (SuperMemo 2, П. Возняк, 1987).
 *
 * После каждого повторения карточка получает оценку q от 0 до 5:
 *  - q ≥ 3 (вспомнил): интервал 1 день → 6 дней → предыдущий × EF; счётчик n + 1;
 *  - q < 3 (забыл): n = 0, интервал снова 1 день;
 *  - EF' = EF + (0,1 − (5 − q) · (0,08 + (5 − q) · 0,02)), но не меньше 1,3.
 * Новый интервал считается со старым EF, затем EF обновляется (как в описании алгоритма
 * и в его общепринятых реализациях). Карточки с оценкой < 4 повторяются ещё раз в конце
 * той же сессии, пока не получат 4 или 5, — эти повторы расписание не меняют (шаг 7 SM-2).
 */

export type Grade = 0 | 1 | 2 | 3 | 4 | 5;

export interface SrsState {
  /** Easiness factor, не меньше 1,3. */
  ef: number;
  /** Успешных повторений подряд (n в SM-2). */
  reps: number;
  /** Текущий интервал, дней. */
  interval: number;
  /** День следующего повторения, YYYY-MM-DD. */
  due: string;
  /** Сколько раз карточка была забыта (оценка < 3). */
  lapses: number;
  /** Повторений, учтённых в расписании. */
  reviews: number;
  /** День последнего повторения. */
  last: string;
  lastGrade: Grade;
}

export const INITIAL_EF = 2.5;
export const MIN_EF = 1.3;
/** С какого интервала карточка считается выученной. */
export const MATURE_DAYS = 21;

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Новый EF после оценки q. */
export function nextEf(ef: number, q: Grade): number {
  const d = 5 - q;
  return Math.max(MIN_EF, round2(ef + (0.1 - d * (0.08 + d * 0.02))));
}

/** 2025-03-07 + n дней. Считаем в UTC, чтобы переход на летнее время не сдвигал дату. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** Сколько дней от a до b (b − a). */
export function daysBetween(a: string, b: string): number {
  const t = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(b) - t(a)) / 86_400_000);
}

/** Одно повторение карточки: новое состояние расписания. */
export function review(prev: SrsState | undefined, q: Grade, today: string): SrsState {
  const ef = prev?.ef ?? INITIAL_EF;
  const reps = prev?.reps ?? 0;
  let interval: number;
  let nextReps: number;
  if (q >= 3) {
    interval =
      reps === 0 ? 1 : reps === 1 ? 6 : Math.max(1, Math.round((prev?.interval ?? 1) * ef));
    nextReps = reps + 1;
  } else {
    interval = 1;
    nextReps = 0;
  }
  return {
    ef: nextEf(ef, q),
    reps: nextReps,
    interval,
    due: addDays(today, interval),
    lapses: (prev?.lapses ?? 0) + (q < 3 ? 1 : 0),
    reviews: (prev?.reviews ?? 0) + 1,
    last: today,
    lastGrade: q,
  };
}

export type CardStatus = 'new' | 'learning' | 'mature';

export function cardStatus(s: SrsState | undefined): CardStatus {
  if (!s) return 'new';
  return s.interval >= MATURE_DAYS ? 'mature' : 'learning';
}

export const isDue = (s: SrsState | undefined, today: string) => Boolean(s && s.due <= today);

/** Кнопки оценки: четыре из шести градаций SM-2, как в большинстве приложений с карточками. */
export const GRADE_BUTTONS: { q: Grade; label: string; hint: string }[] = [
  { q: 1, label: 'Не помню', hint: 'не вспомнилось или ответ неверный' },
  { q: 3, label: 'С трудом', hint: 'вспомнилось, но с большим усилием' },
  { q: 4, label: 'Помню', hint: 'вспомнилось после небольшой паузы' },
  { q: 5, label: 'Легко', hint: 'ответ сразу и полностью' },
];

/** «1 д», «6 д», «2 нед», «3 мес» — для подписи на кнопках. */
export function formatInterval(days: number): string {
  if (days < 14) return `${days} д`;
  if (days < 60) return `${Math.round(days / 7)} нед`;
  if (days < 365) return `${Math.round(days / 30)} мес`;
  return `${(days / 365).toFixed(1).replace('.', ',')} г`;
}

// ------------------------------------------------------------------ сессия повторения

export interface SessionItem {
  id: string;
  /** Повтор в конце сессии: оценка не меняет расписание. */
  drill: boolean;
}

export const sessionQueue = (ids: string[]): SessionItem[] =>
  ids.map((id) => ({ id, drill: false }));

/** Очередь после оценки первой карточки: оценка < 4 — карточка уходит в конец очереди. */
export function afterGrade(queue: SessionItem[], q: Grade): SessionItem[] {
  const [head, ...rest] = queue;
  if (!head) return queue;
  return q < 4 ? [...rest, { id: head.id, drill: true }] : rest;
}

/**
 * Что повторять: сначала карточки, срок которых наступил (самые просроченные и трудные
 * первыми), затем новые в порядке колоды — не больше newLimit.
 */
export function pickForReview(
  deck: string[],
  states: Map<string, SrsState>,
  today: string,
  opts: { newLimit: number; dueLimit?: number },
): string[] {
  const order = new Map(deck.map((id, i) => [id, i]));
  const due = deck
    .filter((id) => isDue(states.get(id), today))
    .sort((a, b) => {
      const sa = states.get(a)!;
      const sb = states.get(b)!;
      return (
        sa.due.localeCompare(sb.due) || sa.ef - sb.ef || (order.get(a) ?? 0) - (order.get(b) ?? 0)
      );
    })
    .slice(0, opts.dueLimit ?? Infinity);
  const fresh = deck.filter((id) => !states.has(id)).slice(0, opts.newLimit);
  return [...due, ...fresh];
}
