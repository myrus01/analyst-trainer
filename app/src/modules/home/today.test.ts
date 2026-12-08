import { describe, expect, it } from 'vitest';
import { blankProgress, type TaskProgress } from '../../lib/progress/db';
import { review } from '../../lib/srs';
import { pickCardsForToday } from '../metrics/cards';
import { CARD_IDS } from '../metrics/content';
import { PROB_TEMPLATES } from '../probability/templates';
import { SQL_TASKS } from '../sql/tasks';
import { pickProbForToday, pickSqlForToday, todayCards, todayPlan } from './today';

const prog = (entries: [string, Partial<TaskProgress>][]) =>
  new Map(entries.map(([id, p]) => [id, { ...blankProgress('sql', id, 10), ...p }]));

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

describe('что решать сегодня', () => {
  it('новичку — первые задачи уровня A', () => {
    expect(pickSqlForToday(SQL_TASKS, new Map())).toEqual(['A01', 'A02']);
  });

  it('пропускает решённые и ставит вперёд начатые', () => {
    const p = prog([
      ['A01', { status: 'solved' }],
      ['C03', { checks: 2 }],
    ]);
    expect(pickSqlForToday(SQL_TASKS, p)).toEqual(['C03', 'A02']);
  });

  it('пустой список, когда всё решено', () => {
    const p = prog(SQL_TASKS.map((t) => [t.id, { status: 'solved' }]));
    expect(pickSqlForToday(SQL_TASKS, p)).toEqual([]);
  });

  it('вероятность: уровень A, темы чередуются', () => {
    const first6 = pickProbForToday(PROB_TEMPLATES, new Map(), 6);
    const topics = first6.map((id) => PROB_TEMPLATES.find((t) => t.id === id)!.topic);
    expect(new Set(topics).size).toBe(6);
    expect(first6.every((id) => PROB_TEMPLATES.find((t) => t.id === id)!.level === 'A')).toBe(true);
    const started = prog([['P42', { checks: 1 }]]);
    expect(pickProbForToday(PROB_TEMPLATES, started)).toEqual(['P42']);
  });

  it('план фиксируется на день и обновляется на следующий', () => {
    const storage = new MemoryStorage();
    const day1 = new Date(2025, 2, 7, 9).getTime();
    const plan1 = todayPlan(new Map(), new Map(), new Map(), day1, storage);
    expect(plan1.sql).toEqual(['A01', 'A02']);
    expect(plan1.prob).toHaveLength(1);
    // днём решили A01 и задачу на вероятность — план не меняется
    const solved = prog([['A01', { status: 'solved' }]]);
    const probSolved = prog([[plan1.prob[0], { status: 'solved' }]]);
    expect(todayPlan(solved, probSolved, new Map(), day1 + 3 * 3600_000, storage)).toEqual(plan1);
    // на следующий день — новый план
    const plan2 = todayPlan(solved, probSolved, new Map(), day1 + 24 * 3600_000, storage);
    expect(plan2.sql).toEqual(['A02', 'A03']);
    expect(plan2.prob).not.toEqual(plan1.prob);
  });

  it('старая запись без задач на вероятность дополняется', () => {
    const storage = new MemoryStorage();
    const day1 = new Date(2025, 2, 7, 9).getTime();
    storage.setItem('at.today', JSON.stringify({ day: '2025-03-07', sql: ['A05', 'A06'] }));
    const plan = todayPlan(new Map(), new Map(), new Map(), day1, storage);
    expect(plan.sql).toEqual(['A05', 'A06']);
    expect(plan.prob).toHaveLength(1);
  });

  it('карточки: новичку — первые пять из колоды, просроченные — вперёд', () => {
    expect(pickCardsForToday(new Map(), '2025-03-07')).toEqual(CARD_IDS.slice(0, 5));
    const late = CARD_IDS[30];
    const reviewed = new Map(
      [CARD_IDS[0], late].map((id, i) => [
        id,
        {
          ...blankProgress('cards', id, 0),
          srs: review(undefined, 4, i === 0 ? '2025-03-06' : '2025-03-05'),
        },
      ]),
    );
    // обе карточки повторяли раньше; их срок (через 1 день) наступил — идут первыми
    expect(pickCardsForToday(reviewed, '2025-03-07')).toEqual([
      late,
      CARD_IDS[0],
      CARD_IDS[1],
      CARD_IDS[2],
      CARD_IDS[3],
    ]);
  });

  it('карточки фиксируются в плане, старая запись дополняется', () => {
    const storage = new MemoryStorage();
    const day1 = new Date(2025, 2, 7, 9).getTime();
    storage.setItem('at.today', JSON.stringify({ day: '2025-03-07', sql: ['A05', 'A06'] }));
    const cards = todayCards(new Map(), day1, storage);
    expect(cards).toEqual(CARD_IDS.slice(0, 5));
    const plan = todayPlan(new Map(), new Map(), new Map(), day1, storage);
    expect(plan.sql).toEqual(['A05', 'A06']);
    expect(plan.cards).toEqual(cards);
    // повторили первую карточку — план на сегодня тот же
    const after = new Map([
      [
        cards[0],
        { ...blankProgress('cards', cards[0], 0), srs: review(undefined, 5, '2025-03-07') },
      ],
    ]);
    expect(todayCards(after, day1 + 3600_000, storage)).toEqual(cards);
  });
});
