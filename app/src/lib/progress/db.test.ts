import { describe, expect, it } from 'vitest';
import { blankProgress, parseExport } from './db';

describe('файл экспорта прогресса', () => {
  it('принимает свой формат после JSON-сериализации', () => {
    const data = {
      app: 'analyst-trainer',
      version: 1,
      exportedAt: '2025-03-07T10:00:00.000Z',
      progress: [blankProgress('sql', 'A01', 10)],
      attempts: [{ module: 'sql', taskId: 'A01', ts: 1, correct: true, elapsedMs: 5 }],
      settings: { theme: 'dark' },
    };
    const parsed = parseExport(JSON.parse(JSON.stringify(data)));
    expect(parsed.progress[0].key).toBe('sql:A01');
    expect(parsed.attempts).toHaveLength(1);
  });

  it('отклоняет чужие и повреждённые файлы', () => {
    expect(() => parseExport(null)).toThrow('не файл прогресса');
    expect(() => parseExport({ app: 'other', version: 1 })).toThrow('не файл прогресса');
    const base = { app: 'analyst-trainer', version: 1, exportedAt: '' };
    expect(() => parseExport({ ...base, progress: {}, attempts: [] })).toThrow('повреждён');
    expect(() => parseExport({ ...base, progress: [{ key: 1 }], attempts: [] })).toThrow(
      'повреждён',
    );
  });
});
