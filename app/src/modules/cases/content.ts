import { unsealText } from '../../lib/crypto';
import { caseSalt, type Case, type CaseSolution } from './types';

// Кейсы (с запечатанными разборами) грузятся только в ленивом чанке раздела «Кейсы».
// Главной странице хватает списка id — см. ids.ts.
const modules = import.meta.glob<Case>('../../content/cases/*.json', {
  eager: true,
  import: 'default',
});

export const CASES: Case[] = Object.values(modules).sort(
  (a, b) => a.order - b.order || a.id.localeCompare(b.id),
);
export const CASE_BY_ID = new Map(CASES.map((c) => [c.id, c]));

const cache = new Map<string, Promise<CaseSolution>>();

/** Рубрика, эталонный разбор и ответы на задание на данных. */
export function loadCaseSolution(c: Case): Promise<CaseSolution> {
  let p = cache.get(c.id);
  if (!p) {
    p = unsealText(c.solution_enc, caseSalt(c.id)).then((s) => JSON.parse(s) as CaseSolution);
    p.catch(() => cache.delete(c.id));
    cache.set(c.id, p);
  }
  return p;
}
