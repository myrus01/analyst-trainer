/**
 * Запечатывание решений задач по вероятности (src/content/probability/*.json).
 *
 *   npm run seal:prob                — для файлов с открытым полем solution: проверить шаблон
 *                                      (формулы, checks, 300 вариантов) и зашифровать в solution_enc
 *   npm run seal:prob -- --check     — проверить все шаблоны, ничего не записывая (код выхода 1 при ошибке)
 *   npm run seal:prob -- --print ID  — показать решение (спойлер!)
 *
 * Свой шаблон: создай src/content/probability/<ID>.json по образцу, вместо solution_enc положи
 * открытое "solution" (derived, answers, steps, checks) и запусти npm run seal:prob.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sealText, unsealText } from '../src/lib/crypto';
import { verifyTemplate } from '../src/modules/probability/verify';
import { probSalt, type ProbSolution, type ProbTemplate } from '../src/modules/probability/types';

const DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'content',
  'probability',
);

const KEY_ORDER = [
  'id',
  'kind',
  'topic',
  'level',
  'title',
  'source_company',
  'tags',
  'params',
  'constraints',
  'question',
  'hint',
  'answers',
  'choice',
  'solution_enc',
];

export function loadTemplateFiles(): { file: string; tpl: ProbTemplate }[] {
  return readdirSync(DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({
      file: path.join(DIR, f),
      tpl: JSON.parse(readFileSync(path.join(DIR, f), 'utf8')),
    }));
}

async function solutionOf(tpl: ProbTemplate): Promise<ProbSolution> {
  if (tpl.solution) return tpl.solution;
  return JSON.parse(await unsealText(tpl.solution_enc, probSalt(tpl.id))) as ProbSolution;
}

async function main() {
  const args = process.argv.slice(2);
  const mode = args.includes('--check') ? 'check' : args.includes('--print') ? 'print' : 'seal';
  const only = new Set(args.filter((a) => !a.startsWith('--')));
  const items = loadTemplateFiles().filter(({ tpl }) => only.size === 0 || only.has(tpl.id));

  if (mode === 'print') {
    for (const { tpl } of items)
      console.log(tpl.id, JSON.stringify(await solutionOf(tpl), null, 2));
    return;
  }

  let failed = 0;
  let sealed = 0;
  for (const { file, tpl } of items) {
    const sol = await solutionOf(tpl);
    const errs = verifyTemplate(tpl, sol, {
      variants: 300,
      draft: !!tpl.solution && mode === 'seal',
    });
    if (errs.length) {
      failed++;
      console.error(`✗ ${tpl.id}: ${errs.join('; ')}`);
      continue;
    }
    if (mode === 'seal' && tpl.solution) {
      const out: Record<string, unknown> = {
        ...tpl,
        solution_enc: await sealText(JSON.stringify(sol), probSalt(tpl.id)),
      };
      delete out.solution;
      const ordered = Object.fromEntries(
        KEY_ORDER.filter((k) => out[k] !== undefined).map((k) => [k, out[k]]),
      );
      writeFileSync(file, `${JSON.stringify(ordered, null, 2)}\n`, 'utf8');
      sealed++;
    }
  }
  console.log(
    `${items.length} шаблонов, ошибок: ${failed}${mode === 'seal' ? `, запечатано: ${sealed}` : ''}`,
  );
  if (failed) process.exitCode = 1;
}

void main();
