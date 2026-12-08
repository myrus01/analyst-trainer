import { describe, expect, it } from 'vitest';
import {
  addDays,
  afterGrade,
  cardStatus,
  daysBetween,
  formatInterval,
  nextEf,
  pickForReview,
  review,
  sessionQueue,
  type Grade,
  type SrsState,
} from './srs';

const run = (grades: Grade[], start = '2025-03-01') => {
  let s: SrsState | undefined;
  let day = start;
  const out: SrsState[] = [];
  for (const q of grades) {
    s = review(s, q, day);
    out.push(s);
    day = s.due;
  }
  return out;
};

describe('SM-2', () => {
  it('формула EF: изменения для каждой оценки', () => {
    expect(nextEf(2.5, 5)).toBe(2.6);
    expect(nextEf(2.5, 4)).toBe(2.5);
    expect(nextEf(2.5, 3)).toBe(2.36);
    expect(nextEf(2.5, 2)).toBe(2.18);
    expect(nextEf(2.5, 1)).toBe(1.96);
    expect(nextEf(2.5, 0)).toBe(1.7);
    expect(nextEf(1.4, 0)).toBe(1.3); // не ниже 1,3
  });

  it('интервалы 1 → 6 → I·EF, интервал считается со старым EF', () => {
    const s = run([4, 4, 4, 5, 5]);
    expect(s.map((x) => x.interval)).toEqual([1, 6, 15, 38, 99]);
    expect(s.map((x) => x.ef)).toEqual([2.5, 2.5, 2.5, 2.6, 2.7]);
    expect(s.map((x) => x.reps)).toEqual([1, 2, 3, 4, 5]);
    // 38 = round(15 · 2,5); 99 = round(38 · 2,6)
  });

  it('оценка 3 уменьшает EF, интервал округляется', () => {
    const s = run([4, 4, 3]);
    expect(s[2].interval).toBe(15); // round(6 · 2,5) — EF ещё старый
    expect(s[2].ef).toBe(2.36);
    const t = run([4, 4, 3, 4]);
    expect(t[3].interval).toBe(35); // round(15 · 2,36) = round(35,4)
  });

  it('забытая карточка начинает заново: n = 0, интервал 1 день, EF падает', () => {
    const s = run([5, 5, 5, 1]);
    const last = s[3];
    expect(last.reps).toBe(0);
    expect(last.interval).toBe(1);
    expect(last.lapses).toBe(1);
    expect(last.ef).toBe(2.26); // EF после трёх «легко» = 2,8; nextEf(2,8; 1) = 2,8 − 0,54
    const again = review(last, 4, last.due);
    expect(again.interval).toBe(1);
    expect(again.reps).toBe(1);
  });

  it('срок, статусы, учёт повторений', () => {
    const s = review(undefined, 4, '2025-12-31');
    expect(s.due).toBe('2026-01-01');
    expect(s.last).toBe('2025-12-31');
    expect(s.reviews).toBe(1);
    expect(cardStatus(undefined)).toBe('new');
    expect(cardStatus(s)).toBe('learning');
    expect(cardStatus({ ...s, interval: 21 })).toBe('mature');
  });

  it('даты: перенос через месяц, год и смену времени', () => {
    expect(addDays('2025-02-27', 2)).toBe('2025-03-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2025-03-29', 2)).toBe('2025-03-31');
    expect(daysBetween('2025-12-30', '2026-01-02')).toBe(3);
  });

  it('подписи интервалов', () => {
    expect(formatInterval(1)).toBe('1 д');
    expect(formatInterval(15)).toBe('2 нед');
    expect(formatInterval(99)).toBe('3 мес');
    expect(formatInterval(400)).toBe('1,1 г');
  });
});

describe('сессия повторения', () => {
  it('оценка < 4 — карточка повторяется в конце сессии, ≥ 4 — уходит', () => {
    let q = sessionQueue(['a', 'b', 'c']);
    q = afterGrade(q, 1); // a забыта
    expect(q).toEqual([
      { id: 'b', drill: false },
      { id: 'c', drill: false },
      { id: 'a', drill: true },
    ]);
    q = afterGrade(q, 4);
    q = afterGrade(q, 3); // c с трудом — тоже повторить
    expect(q.map((x) => x.id)).toEqual(['a', 'c']);
    q = afterGrade(q, 5);
    q = afterGrade(q, 4);
    expect(q).toEqual([]);
    expect(afterGrade([], 4)).toEqual([]);
  });

  it('отбор: сначала просроченные и трудные, затем новые с лимитом', () => {
    const deck = ['a', 'b', 'c', 'd', 'e', 'f'];
    const base = review(undefined, 4, '2025-03-01');
    const states = new Map<string, SrsState>([
      ['a', { ...base, due: '2025-03-05', ef: 2.5 }],
      ['b', { ...base, due: '2025-03-03', ef: 2.5 }],
      ['c', { ...base, due: '2025-03-05', ef: 1.8 }],
      ['d', { ...base, due: '2025-03-10', ef: 2.5 }], // ещё не срок
    ]);
    expect(pickForReview(deck, states, '2025-03-05', { newLimit: 1 })).toEqual([
      'b',
      'c',
      'a',
      'e',
    ]);
    expect(pickForReview(deck, states, '2025-03-05', { newLimit: 5, dueLimit: 2 })).toEqual([
      'b',
      'c',
      'e',
      'f',
    ]);
  });
});
