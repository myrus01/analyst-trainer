import { describe, expect, it } from 'vitest';
import { formatTemporal, normalizeValue } from './arrow';

describe('arrow normalization', () => {
  it('дата без времени — только дата', () => {
    expect(formatTemporal(Date.UTC(2025, 0, 2))).toBe('2025-01-02');
  });
  it('время с секундами и миллисекундами', () => {
    expect(formatTemporal(Date.UTC(2025, 0, 2, 3, 4, 5))).toBe('2025-01-02 03:04:05');
    expect(formatTemporal(Date.UTC(2025, 0, 2, 3, 4, 5, 7))).toBe('2025-01-02 03:04:05.007');
  });
  it('нормализует типы', () => {
    expect(normalizeValue(5n, 2)).toBe(5);
    expect(normalizeValue(Date.UTC(2025, 5, 1), 8)).toBe('2025-06-01');
    expect(normalizeValue(null, 5)).toBeNull();
    expect(normalizeValue([1, 2], 12)).toBe('[1,2]');
  });
});
