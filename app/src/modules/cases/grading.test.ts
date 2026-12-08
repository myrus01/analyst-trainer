import { describe, expect, it } from 'vitest';
import { blankDraft, draftScore, filledSections, parseCaseDraft } from './draft';
import {
  caseScore,
  countMatches,
  dataPoints,
  daysApart,
  fieldMatches,
  genderedWords,
  normalizeDate,
  normalizeField,
  normalizeMonth,
} from './grading';
import type { Case, CaseField } from './types';

const date: CaseField = { key: 'start', label: 'Начало', type: 'date', tol_days: 7 };
const exactDate: CaseField = { key: 'end', label: 'Конец', type: 'date' };
const month: CaseField = { key: 'month', label: 'Месяц', type: 'month' };
const city: CaseField = {
  key: 'city',
  label: 'Город',
  type: 'select',
  options: ['Almaty', 'Karaganda'],
};

describe('разбор дат и месяцев', () => {
  it('дата: ISO, без нулей, через точку; невалидные — null', () => {
    expect(normalizeDate('2025-10-01')).toBe('2025-10-01');
    expect(normalizeDate(' 2025-8-1 ')).toBe('2025-08-01');
    expect(normalizeDate('01.10.2025')).toBe('2025-10-01');
    expect(normalizeDate('2025-02-30')).toBeNull();
    expect(normalizeDate('2025-13-01')).toBeNull();
    expect(normalizeDate('вчера')).toBeNull();
  });

  it('месяц: ГГГГ-ММ, ГГГГ-М, ММ.ГГГГ', () => {
    expect(normalizeMonth('2025-08')).toBe('2025-08');
    expect(normalizeMonth('2025-8')).toBe('2025-08');
    expect(normalizeMonth('08.2025')).toBe('2025-08');
    expect(normalizeMonth('2025-13')).toBeNull();
    expect(normalizeMonth('2025-08-01')).toBeNull();
  });

  it('разница в днях', () => {
    expect(daysApart('2025-10-01', '2025-10-08')).toBe(7);
    expect(daysApart('2025-10-08', '2025-10-01')).toBe(7);
    expect(daysApart('2025-02-28', '2025-03-01')).toBe(1);
  });
});

describe('проверка полей', () => {
  it('дата с допуском и без', () => {
    expect(fieldMatches(date, '2025-10-08', '2025-10-01')).toBe(true);
    expect(fieldMatches(date, '2025-09-24', '2025-10-01')).toBe(true);
    expect(fieldMatches(date, '2025-10-09', '2025-10-01')).toBe(false);
    expect(fieldMatches(exactDate, '2025-08-19', '2025-08-19')).toBe(true);
    expect(fieldMatches(exactDate, '2025-08-20', '2025-08-19')).toBe(false);
  });

  it('месяц и выбор из списка', () => {
    expect(fieldMatches(month, '2025-8', '2025-08')).toBe(true);
    expect(fieldMatches(month, '2025-09', '2025-08')).toBe(false);
    expect(fieldMatches(city, 'Karaganda', 'Karaganda')).toBe(true);
    expect(fieldMatches(city, 'karaganda', 'Karaganda')).toBe(false);
    expect(normalizeField(city, 'Astana')).toBeNull();
  });

  it('считается только число совпавших полей', () => {
    const answers = { city: 'Karaganda', start: '2025-10-01' };
    expect(countMatches([city, date], { city: 'Karaganda', start: '2025-10-03' }, answers)).toBe(2);
    expect(countMatches([city, date], { city: 'Almaty', start: '2025-10-03' }, answers)).toBe(1);
    expect(countMatches([city, date], {}, answers)).toBe(0);
  });
});

describe('баллы', () => {
  it('за данные: 30, минус 10 за неудачную проверку, но не меньше 10', () => {
    expect([0, 1, 2, 3, 5].map((f) => dataPoints(true, f))).toEqual([30, 20, 10, 10, 10]);
    expect(dataPoints(false, 0)).toBe(0);
  });

  it('разбор — доля рубрики; кейс на данных — данные + 70 × доля', () => {
    expect(caseScore({ kind: 'open', ticked: 9, total: 9 })).toBe(100);
    expect(caseScore({ kind: 'open', ticked: 6, total: 9 })).toBe(67);
    expect(caseScore({ kind: 'open', ticked: 0, total: 9 })).toBe(0);
    expect(caseScore({ kind: 'data', ticked: 9, total: 9, dataSolved: true, dataFails: 0 })).toBe(
      100,
    );
    expect(caseScore({ kind: 'data', ticked: 9, total: 9, dataSolved: false })).toBe(70);
    expect(caseScore({ kind: 'data', ticked: 3, total: 9, dataSolved: true, dataFails: 1 })).toBe(
      20 + 23,
    );
  });
});

describe('нейтральные формулировки', () => {
  it('ловит род в обращении, пропускает пассив и будущее время', () => {
    expect(genderedWords('Упомянул ли ты сегмент? Сам проверь')).toEqual(['упомянул', 'сам']);
    expect(genderedWords('Найдена ли Караганда? Проверено ли окно? Что ответишь?')).toEqual([]);
  });
});

const CASE: Case = {
  id: 'K99',
  order: 99,
  title: 'Тест',
  summary: 'Тест',
  source_company: 'kaspi',
  dataset: 'marketplace',
  kind: 'data',
  minutes: 15,
  tables: ['orders'],
  situation: 'Ситуация',
  data_task: 'Найди',
  fields: [city, date],
  solution_enc: 'x',
};

describe('черновик кейса', () => {
  it('пустой и мусорный черновик дают чистое первое прохождение', () => {
    for (const raw of [undefined, '', 'не json', '[]', '{"sections": 5}']) {
      const d = parseCaseDraft(raw, CASE);
      expect(d.round).toBe(1);
      expect(filledSections(d)).toBe(0);
      expect(d.sql).toContain('K99');
      expect(d.submittedAt).toBeUndefined();
    }
  });

  it('сохранённые поля восстанавливаются, лишнее отбрасывается', () => {
    const d = {
      ...blankDraft(CASE),
      sections: { ...blankDraft(CASE).sections, questions: 'Как считаем?', funnel: '  ' },
      data: { city: 'Karaganda', other: 'x' },
      dataSolved: true,
      dataFails: 2,
      submittedAt: 123,
      ticked: [3, 1, 1, -1, 2.5],
      round: 2,
    };
    const p = parseCaseDraft(JSON.stringify(d), CASE);
    expect(p.sections.questions).toBe('Как считаем?');
    expect(filledSections(p)).toBe(1);
    expect(p.data).toEqual({ city: 'Karaganda' });
    expect(p.ticked).toEqual([1, 3]);
    expect([p.dataSolved, p.dataFails, p.submittedAt, p.round]).toEqual([true, 2, 123, 2]);
    // балл: данные 30 − 10 × 2 = 10, рубрика 2 из 10 → 70 × 0,2 = 14
    expect(draftScore(CASE, p, 10)).toBe(24);
  });

  it('dataSolved у кейса без данных не восстанавливается', () => {
    const open: Case = { ...CASE, kind: 'open', fields: undefined, data_task: undefined };
    const p = parseCaseDraft(JSON.stringify({ dataSolved: true }), open);
    expect(p.dataSolved).toBe(false);
  });

  it('оценка Claude хранится только у отправленного ответа и уходит с новым прохождением', () => {
    const ai = {
      model: 'claude-opus-5-5',
      at: 5,
      verdicts: ['yes', 'partial', null],
      comments: ['a', 'b', ''],
      summary: 's',
      nextSteps: ['n'],
      inputTokens: 100,
      outputTokens: 50,
      costUsd: 0.0014,
    };
    const sent = parseCaseDraft(JSON.stringify({ ...blankDraft(CASE), submittedAt: 7, ai }), CASE);
    expect(sent.ai).toEqual(ai);
    const live = parseCaseDraft(JSON.stringify({ ...blankDraft(CASE), ai }), CASE);
    expect(live.ai).toBeUndefined();
    const junk = parseCaseDraft(
      JSON.stringify({ ...blankDraft(CASE), submittedAt: 7, ai: 1 }),
      CASE,
    );
    expect(junk.ai).toBeUndefined();
    expect(blankDraft(CASE, 2)).not.toHaveProperty('ai');
  });
});
