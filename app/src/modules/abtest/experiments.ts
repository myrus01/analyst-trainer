import { unsealText } from '../../lib/crypto';
import { abSalt, type Experiment, type ExperimentRef } from './types';

const modules = import.meta.glob<Experiment>('../../content/abtest/*.json', {
  eager: true,
  import: 'default',
});

/** Порядок — как в ТЗ. */
const ORDER = ['exp_reco_block', 'exp_checkout_v2', 'exp_banner', 'exp_paywall'];
const rank = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);

export const EXPERIMENTS: Experiment[] = Object.values(modules).sort(
  (a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id),
);

export const EXP_BY_ID = new Map(EXPERIMENTS.map((e) => [e.id, e]));

/** Максимум баллов за эксперимент (доля пройденных разделов чек-листа). */
export const AB_MAX_SCORE = 100;

const cache = new Map<string, Promise<ExperimentRef>>();

/** Расшифровка эталона: нужна для проверки чек-листа и разбора. */
export function loadRef(e: Experiment): Promise<ExperimentRef> {
  let p = cache.get(e.id);
  if (!p) {
    p = unsealText(e.ref_enc, abSalt(e.id)).then((s) => JSON.parse(s) as ExperimentRef);
    cache.set(e.id, p);
  }
  return p;
}
