import { describe, expect, it } from 'vitest';
import { nextHintPenalty, scoreFor } from './scoring';

describe('баллы', () => {
  it('подсказки снижают баллы', () => {
    expect([0, 1, 2, 3].map((h) => scoreFor('B', h))).toEqual([20, 16, 12, 8]);
    expect(scoreFor('A', 0)).toBe(10);
    expect(scoreFor('C', 5)).toBe(12);
  });
  it('штраф следующей подсказки', () => {
    expect([0, 1, 2, 3].map(nextHintPenalty)).toEqual([20, 20, 20, 0]);
  });
});
