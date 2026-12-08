/**
 * Запечатывание эталонов A/B-экспериментов (src/content/abtest/*.json).
 *
 *   npm run seal:ab                — файлы с открытым полем ref: проверить и зашифровать в ref_enc
 *   npm run seal:ab -- --check     — проверить все эксперименты, ничего не записывая (код выхода 1 при ошибке)
 *   npm run seal:ab -- --print ID  — показать эталон (спойлер!)
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sealText, unsealText } from '../src/lib/crypto';
import {
  abSalt,
  DECISION_LABEL,
  TEST_LABEL,
  type Experiment,
  type ExperimentRef,
} from '../src/modules/abtest/types';

const DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'content',
  'abtest',
);

const KEY_ORDER = [
  'id',
  'title',
  'dataset',
  'tables',
  'period',
  'summary',
  'brief',
  'primary',
  'counter',
  'ref_enc',
];

function loadExperimentFiles(): { file: string; exp: Experiment }[] {
  return readdirSync(DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({
      file: path.join(DIR, f),
      exp: JSON.parse(readFileSync(path.join(DIR, f), 'utf8')) as Experiment,
    }));
}

const finite = (x: unknown) => typeof x === 'number' && Number.isFinite(x);

/** Структурная проверка эталона; возвращает список ошибок. */
function validateRef(exp: Experiment, ref: ExperimentRef): string[] {
  const errors: string[] = [];
  const need = (ok: boolean, msg: string) => {
    if (!ok) errors.push(`${exp.id}: ${msg}`);
  };
  need(
    ['ok', 'srm'].includes(ref.srm?.conclusion) &&
      finite(ref.srm.chi2) &&
      finite(ref.srm.p) &&
      Number.isInteger(ref.srm.n_control) &&
      Number.isInteger(ref.srm.n_test),
    'srm',
  );
  need(typeof ref.skip_effect === 'boolean', 'skip_effect');
  need(ref.tests?.best in TEST_LABEL && ref.tests.ok.every((t) => t in TEST_LABEL), 'tests');
  for (const key of ['primary', 'counter'] as const) {
    const m = ref[key];
    need(
      Boolean(m) &&
        [m.control, m.test, m.diff, m.p, ...m.ci].every(finite) &&
        m.ci[0] <= m.diff &&
        m.diff <= m.ci[1] &&
        Math.abs(m.test - m.control - m.diff) < 1e-6 * Math.max(1, Math.abs(m.control)),
      `${key}: значения/ДИ`,
    );
  }
  need(['worse', 'same', 'better'].includes(ref.counter.conclusion), 'counter.conclusion');
  need(ref.decision in DECISION_LABEL, 'decision');
  need(typeof ref.explanation === 'string' && ref.explanation.length > 50, 'explanation');
  const keys = new Set(ref.sql?.map((q) => q.key));
  need(
    ['srm', 'primary', 'counter'].every((k) => keys.has(k as 'srm')),
    'sql: нужны srm, primary, counter',
  );
  need(['marketplace', 'subscriptions'].includes(exp.dataset), 'dataset');
  need(
    ['prop', 'mean'].includes(exp.primary?.kind) && exp.counter?.kind === 'prop',
    'metric kinds',
  );
  return errors;
}

async function refOf(exp: Experiment): Promise<ExperimentRef> {
  if (exp.ref) return exp.ref;
  return JSON.parse(await unsealText(exp.ref_enc, abSalt(exp.id))) as ExperimentRef;
}

function ordered(exp: Experiment): Record<string, unknown> {
  const src = exp as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of KEY_ORDER) if (src[k] !== undefined) out[k] = src[k];
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const mode = args.includes('--check') ? 'check' : args.includes('--print') ? 'print' : 'seal';
  const files = loadExperimentFiles();

  if (mode === 'print') {
    const id = args[args.indexOf('--print') + 1];
    const f = files.find((x) => x.exp.id === id);
    if (!f) throw new Error(`Нет эксперимента ${id}`);
    console.log(JSON.stringify(await refOf(f.exp), null, 2));
    return;
  }

  let errors = 0;
  let sealed = 0;
  for (const { file, exp } of files) {
    let ref: ExperimentRef;
    try {
      ref = await refOf(exp);
    } catch (e) {
      console.error(`${exp.id}: не удалось распаковать эталон — ${(e as Error).message}`);
      errors++;
      continue;
    }
    const problems = validateRef(exp, ref);
    if (mode === 'check' && exp.ref) problems.push(`${exp.id}: эталон лежит в открытом виде (ref)`);
    problems.forEach((p) => console.error(p));
    errors += problems.length;
    if (mode === 'seal' && exp.ref && problems.length === 0) {
      const next = { ...exp, ref_enc: await sealText(JSON.stringify(ref), abSalt(exp.id)) };
      delete next.ref;
      writeFileSync(file, JSON.stringify(ordered(next), null, 2) + '\n', 'utf8');
      sealed++;
    }
  }
  console.log(`${files.length} экспериментов, ошибок: ${errors}, запечатано: ${sealed}`);
  if (errors) process.exitCode = 1;
}

void main();
