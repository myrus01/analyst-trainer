import { unsealText } from '../../lib/crypto';
import { probSalt, type ProbSolution, type ProbTemplate } from './types';

const modules = import.meta.glob<ProbTemplate>('../../content/probability/*.json', {
  eager: true,
  import: 'default',
});

/** Все шаблоны из src/content/probability/*.json, отсортированные по id. */
export const PROB_TEMPLATES: ProbTemplate[] = Object.values(modules).sort((a, b) =>
  a.id.localeCompare(b.id),
);

export const TEMPLATE_BY_ID = new Map(PROB_TEMPLATES.map((t) => [t.id, t]));

export const PROB_MAX_POINTS = PROB_TEMPLATES.reduce(
  (s, t) => s + ({ A: 10, B: 20, C: 30 } as const)[t.level],
  0,
);

const cache = new Map<string, Promise<ProbSolution>>();

/** Расшифровка решения (формулы ответов и разбор) — нужна для проверки и разбора. */
export function loadSolution(t: ProbTemplate): Promise<ProbSolution> {
  let p = cache.get(t.id);
  if (!p) {
    p = unsealText(t.solution_enc, probSalt(t.id)).then((s) => JSON.parse(s) as ProbSolution);
    cache.set(t.id, p);
  }
  return p;
}
