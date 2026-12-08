import { describe, expect, it } from 'vitest';
import { checkAnswer, fieldTolerance, formatAnswer, parseAnswer, toleranceLabel } from './grading';
import type { MetricAnswerField } from './types';

const pct: MetricAnswerField = { key: 'cr', label: 'CR', unit: '%' };
const money: MetricAnswerField = { key: 'aov', label: 'AOV', unit: '₸' };
const exact: MetricAnswerField = { key: 'mau', label: 'MAU', unit: '', tol: 0, rel: 0 };

const value = (raw: string, unit: MetricAnswerField['unit']) => {
  const r = parseAnswer(raw, unit);
  if (!r || !r.ok) throw new Error(`не разобрано: ${raw}`);
  return r.value;
};

describe('разбор ответа', () => {
  it('в поле с % проценты вводятся числом или со знаком %', () => {
    expect(value('7,06', '%')).toBeCloseTo(0.0706, 12);
    expect(value('7,06%', '%')).toBeCloseTo(0.0706, 12);
    expect(value('7.06 %', '%')).toBeCloseTo(0.0706, 12);
  });

  it('деньги: пробелы между разрядами и запятая', () => {
    expect(value('25 337,7', '₸')).toBeCloseTo(25337.7, 9);
    expect(value('25337.7', '₸')).toBeCloseTo(25337.7, 9);
  });

  it('проценты там, где ждут число, — ошибка; пустое поле — null', () => {
    const r = parseAnswer('5%', '₸');
    expect(r && !r.ok && r.error).toMatch(/не в процентах/);
    expect(parseAnswer('   ', '%')).toBeNull();
  });
});

describe('проверка с допуском', () => {
  it('проценты: ±0,05 п.п. по умолчанию, рядом — подсказка про округление', () => {
    expect(fieldTolerance(pct, 0.0706)).toBeCloseTo(0.0005, 12);
    expect(checkAnswer(pct, '7,06', 0.0706).status).toBe('ok');
    expect(checkAnswer(pct, '7,1', 0.0706).status).toBe('ok');
    const near = checkAnswer(pct, '7,2', 0.0706);
    expect([near.status, near.near]).toEqual(['bad', true]);
    const far = checkAnswer(pct, '9', 0.0706);
    expect([far.status, far.near, far.percentHint]).toEqual(['bad', undefined, undefined]);
  });

  it('доля вместо процентов — отдельная подсказка', () => {
    const r = checkAnswer(pct, '0,0706', 0.0706);
    expect([r.status, r.percentHint]).toEqual(['bad', true]);
    expect(checkAnswer(pct, '0,0706%', 0.0706).percentHint).toBeUndefined();
  });

  it('деньги: ±0,1% от эталона', () => {
    expect(checkAnswer(money, '25 350', 25337.7).status).toBe('ok');
    const r = checkAnswer(money, '25 400', 25337.7);
    expect([r.status, r.near]).toEqual(['bad', true]);
  });

  it('точное значение', () => {
    expect(checkAnswer(exact, '11721', 11721).status).toBe('ok');
    const r = checkAnswer(exact, '11722', 11721);
    expect([r.status, r.near]).toEqual(['bad', undefined]);
    expect(checkAnswer(exact, '', 11721).status).toBe('empty');
  });

  it('подписи допуска и эталона', () => {
    expect(toleranceLabel(pct)).toBe('допуск ±0,05 п.п.');
    expect(toleranceLabel(money)).toBe('допуск ±0,1%');
    expect(toleranceLabel(exact)).toBe('точное значение');
    expect(formatAnswer(pct, 0.0706)).toBe('7,06%');
    expect(formatAnswer(money, 25337.7).replace(/\s/g, ' ')).toBe('25 337,7 ₸');
  });
});
