import { SCHEMA_TABLES } from '../../lib/sql/setup';
import type { SqlTask } from './types';

const TABLES = new Set(SCHEMA_TABLES.map((t) => t.name));

/** Проверка структуры задачи. Возвращает список проблем (пустой — всё хорошо). */
export function validateTask(t: Partial<SqlTask>, opts: { draft?: boolean } = {}): string[] {
  const errs: string[] = [];
  if (!t.id || !/^[A-Z]\d{2,3}$/.test(t.id)) errs.push('id должен быть вида A01');
  if (!t.level || !['A', 'B', 'C'].includes(t.level)) errs.push('level: A | B | C');
  if (t.id && t.level && t.id[0] !== t.level) errs.push('id должен начинаться с буквы уровня');
  if (!t.title) errs.push('нет title');
  if (!t.description) errs.push('нет description');
  if (!Array.isArray(t.hints) || t.hints.length !== 3 || t.hints.some((h) => !h)) {
    errs.push('hints: ровно 3 подсказки');
  }
  if (!Array.isArray(t.tags) || t.tags.length === 0) errs.push('нет tags');
  if (!t.source_company || !['kaspi', 'zimran', 'general'].includes(t.source_company)) {
    errs.push('source_company: kaspi | zimran | general');
  }
  if (!t.dataset || !['marketplace', 'subscriptions'].includes(t.dataset)) {
    errs.push('dataset: marketplace | subscriptions');
  }
  if (typeof t.ordered !== 'boolean') errs.push('ordered: true | false');
  if (!Array.isArray(t.tables) || t.tables.length === 0) errs.push('нет tables');
  for (const name of t.tables ?? [])
    if (!TABLES.has(name)) errs.push(`неизвестная таблица ${name}`);
  if (!Array.isArray(t.expected_columns) || t.expected_columns.length === 0) {
    errs.push('нет expected_columns');
  }
  if (!opts.draft) {
    if (!t.solution_enc) errs.push('нет solution_enc — запусти npm run seal');
    if (!t.expected_result_hash || !/^[0-9a-f]{64}$/.test(t.expected_result_hash)) {
      errs.push('нет expected_result_hash — запусти npm run seal');
    }
    if (t.solution !== undefined) errs.push('открытый solution в файле — запусти npm run seal');
  }
  return errs;
}
