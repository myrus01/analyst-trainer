import { LEVEL_POINTS, type Level } from './types';

/** Множитель баллов в зависимости от числа открытых подсказок. */
export const HINT_MULTIPLIER = [1, 0.8, 0.6, 0.4] as const;

export function scoreFor(level: Level, hintsUsed: number): number {
  const m = HINT_MULTIPLIER[Math.min(hintsUsed, 3)];
  return Math.round(LEVEL_POINTS[level] * m);
}

/** Сколько процентов баллов снимет следующая подсказка. */
export function nextHintPenalty(hintsUsed: number): number {
  if (hintsUsed >= 3) return 0;
  return Math.round(100 * (HINT_MULTIPLIER[hintsUsed] - HINT_MULTIPLIER[hintsUsed + 1]));
}

/** Сколько неудачных проверок открывают эталон без «сдаюсь». */
export const FREE_REVEAL_AFTER = 3;
