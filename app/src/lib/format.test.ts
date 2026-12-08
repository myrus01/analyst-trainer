import { describe, expect, it } from 'vitest';
import { formatBytes, formatDuration, localDay, plural } from './format';

describe('форматирование', () => {
  it('склоняет числительные', () => {
    const f = (n: number) => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
    expect([0, 1, 2, 5, 11, 12, 21, 22, 25, 101, 111].map(f)).toEqual([
      '0 дней',
      '1 день',
      '2 дня',
      '5 дней',
      '11 дней',
      '12 дней',
      '21 день',
      '22 дня',
      '25 дней',
      '101 день',
      '111 дней',
    ]);
  });

  it('длительность и размер', () => {
    expect(formatDuration(20_000)).toBe('< 1 мин');
    expect(formatDuration(95_000)).toBe('2 мин');
    expect(formatDuration(4_000_000)).toBe('1 ч 7 мин');
    expect(formatBytes(2048)).toBe('2 КБ');
    expect(formatBytes(5.5 * 1024 * 1024)).toBe('5.5 МБ');
    expect(formatBytes(60 * 1024 * 1024)).toBe('60 МБ');
  });

  it('локальная дата', () => {
    expect(localDay(new Date(2025, 2, 7, 23, 59).getTime())).toBe('2025-03-07');
  });
});
