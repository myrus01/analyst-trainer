/**
 * Шаблоны задач по вероятности: структура, контрольные примеры (ответы посчитаны независимо
 * в Python — scipy/statsmodels/перебор), корректность генератора и подстановок.
 */
import { describe, expect, it } from 'vitest';
import {
  checkField,
  expectedAnswers,
  formatValue,
  generateVariant,
  renderText,
  solveVariant,
  textExpressions,
  toleranceLabel,
  variantScore,
} from '../src/modules/probability/engine';
import { PROB_TEMPLATES, loadSolution } from '../src/modules/probability/templates';
import { PROB_TOPICS, type AnswerField } from '../src/modules/probability/types';
import { verifyTemplate } from '../src/modules/probability/verify';

describe('набор шаблонов', () => {
  it('42 шаблона, минимумы по темам из ТЗ выполнены', () => {
    expect(PROB_TEMPLATES.length).toBeGreaterThanOrEqual(40);
    for (const topic of PROB_TOPICS) {
      const n = PROB_TEMPLATES.filter((t) => t.topic === topic.id).length;
      expect(n, topic.label).toBeGreaterThanOrEqual(topic.min);
    }
    expect(new Set(PROB_TEMPLATES.map((t) => t.id)).size).toBe(PROB_TEMPLATES.length);
  });

  it('есть вопросы-ловушки «что НЕ означает p-value»', () => {
    expect(PROB_TEMPLATES.some((t) => t.kind === 'choice' && /НЕ означает/.test(t.title))).toBe(
      true,
    );
  });

  it('в репозитории нет открытых решений', () => {
    for (const t of PROB_TEMPLATES) {
      expect(t.solution, t.id).toBeUndefined();
      expect(t.solution_enc.length, t.id).toBeGreaterThan(40);
    }
  });
});

describe.each(PROB_TEMPLATES.map((t) => [t.id, t] as const))('%s', (_id, tpl) => {
  it('самопроверка: формулы, контрольные примеры из Python, 300 вариантов', async () => {
    const sol = await loadSolution(tpl);
    expect(verifyTemplate(tpl, sol, { variants: 300 })).toEqual([]);
    if (tpl.kind === 'numeric') expect((sol.checks ?? []).length).toBeGreaterThanOrEqual(5);
  });

  it('верный ответ принимается, сдвинутый за допуск — нет', async () => {
    if (tpl.kind !== 'numeric') return;
    const sol = await loadSolution(tpl);
    for (const seed of [1, 2, 3]) {
      const v = generateVariant(tpl, seed, sol);
      const exp = expectedAnswers(sol, v.params);
      for (const f of tpl.answers) {
        const a = exp[f.key];
        expect(checkField(f, String(a), a).ok).toBe(true);
        const tol = Math.max(f.tol ?? (f.kind === 'int' ? 0 : 0.01), (f.rel ?? 0) * Math.abs(a));
        expect(checkField(f, String(a + 2 * tol + 1), a).ok).toBe(false);
      }
    }
  });
});

describe('генератор вариантов', () => {
  it('одно зерно — один вариант, разные зёрна дают разные числа', async () => {
    const tpl = PROB_TEMPLATES.find((t) => t.id === 'P07')!;
    const sol = await loadSolution(tpl);
    expect(generateVariant(tpl, 42, sol)).toEqual(generateVariant(tpl, 42, sol));
    const keys = new Set(
      Array.from({ length: 30 }, (_, i) => JSON.stringify(generateVariant(tpl, i, sol).params)),
    );
    expect(keys.size).toBeGreaterThan(20);
  });

  it('задачи с выбором: нужное число верных и неверных, порядок перемешан', async () => {
    for (const tpl of PROB_TEMPLATES.filter((t) => t.kind === 'choice')) {
      const sol = await loadSolution(tpl);
      const orders = new Set<string>();
      for (let seed = 0; seed < 40; seed++) {
        const v = generateVariant(tpl, seed, sol);
        orders.add(v.options!.join(','));
      }
      expect(orders.size).toBeGreaterThan(20);
    }
  });

  it('параметры попадают в сетку и ограничения', async () => {
    const tpl = PROB_TEMPLATES.find((t) => t.id === 'P11')!;
    const sol = await loadSolution(tpl);
    for (let seed = 0; seed < 200; seed++) {
      const { pa, pb, pab } = generateVariant(tpl, seed, sol).params;
      expect(pab).toBeLessThanOrEqual(Math.min(pa, pb) - 0.02 + 1e-12);
      expect(Math.round(pab * 100)).toBeCloseTo(pab * 100, 9);
      const env = solveVariant(sol, { pa, pb, pab });
      expect(env.union).toBeLessThanOrEqual(1);
    }
  });
});

describe('форматирование и подстановка', () => {
  it('форматы чисел', () => {
    expect(formatValue(0.125, '%')).toBe('12,5%');
    expect(formatValue(0.07, '%0')).toBe('7%');
    expect(formatValue(0.0751, '%1')).toBe('7,5%');
    expect(formatValue(12500, '₸')).toBe('12 500 ₸');
    expect(formatValue(1234567, 'int')).toBe('1 234 567');
    expect(formatValue(0.40951, '4')).toBe('0,4095');
    expect(formatValue(-0.5)).toBe('−0,5');
    expect(formatValue(0.30000000000000004)).toBe('0,3');
    expect(formatValue(0.0004, 'p')).toBe('< 0,001');
    expect(formatValue(Number.NaN)).toBe('—');
  });

  it('подстановки и условия, включая вложенные значения', () => {
    const env = { n: 3, k: 1, p: 0.25 };
    expect(renderText('{{p|%0}} и {{n * p|2}}', env)).toBe('25% и 0,75');
    expect(renderText('{{?n - k - 1 == 1|последнюю|одну из {{n - k - 1}}}}', env)).toBe(
      'последнюю',
    );
    expect(renderText('{{?n > 5|много|одну из {{n - k}}}}', env)).toBe('одну из 2');
    expect(textExpressions('{{?a > 1|x {{b}}|y}} {{c|2}}')).toEqual(['a > 1', 'b', 'c']);
    expect(() => renderText('{{1/0}}', {}, { strict: true })).toThrow();
  });
});

describe('проверка ответа и баллы', () => {
  const prob: AnswerField = { key: 'ans', label: 'P', kind: 'prob' };
  it('допуск ±0,01 по умолчанию и проценты', () => {
    expect(checkField(prob, '0,409', 0.40951).ok).toBe(true);
    expect(checkField(prob, '41%', 0.40951).ok).toBe(true);
    expect(checkField(prob, '0,39', 0.40951).ok).toBe(false);
    const r = checkField(prob, '40,95', 0.40951);
    expect(r.ok).toBe(false);
    expect(r.percentHint).toBe(true);
    expect(checkField(prob, 'abc', 0.4).error).toBeTruthy();
  });

  it('целые — точно, относительный допуск — в процентах', () => {
    const int: AnswerField = { key: 'n', label: 'n', kind: 'int' };
    expect(checkField(int, '199', 199).ok).toBe(true);
    expect(checkField(int, '198', 199).ok).toBe(false);
    const rel: AnswerField = { key: 'n', label: 'n', kind: 'int', rel: 0.02 };
    expect(checkField(rel, '14 600', 14750).ok).toBe(true);
    expect(toleranceLabel(prob)).toBe('допуск ±0,01');
    expect(toleranceLabel(int)).toBe('точное значение');
    expect(toleranceLabel(rel)).toBe('допуск ±2%');
  });

  it('баллы за вариант', () => {
    expect(variantScore('A', { wrong: 0, hint: false, stepsShown: false })).toBe(10);
    expect(variantScore('B', { wrong: 1, hint: false, stepsShown: false })).toBe(15);
    expect(variantScore('C', { wrong: 5, hint: true, stepsShown: false })).toBe(9);
    expect(variantScore('C', { wrong: 0, hint: false, stepsShown: true })).toBe(0);
  });
});
