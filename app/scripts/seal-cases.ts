/**
 * Рубрики и эталонные разборы кейсов (src/content/cases/*.json).
 *
 *   npm run seal:cases                — для файлов с открытым solution: проверить структуру,
 *                                       для кейса на данных выполнить эталонный SQL и сверить с ответами,
 *                                       затем запечатать всё в solution_enc
 *   npm run seal:cases -- --check     — то же для уже запечатанных, ничего не записывая (код 1 при ошибке)
 *   npm run seal:cases -- --print ID  — показать рубрику, разбор и ответы (спойлер!)
 *
 * Свой кейс: создай src/content/cases/<ID>.json по образцу, вместо solution_enc положи
 * "solution": { "rubric": [...], "reference": "…", "data": { "answers": {...}, "sql": "…" } }.
 * Для кейса на данных запрос должен вернуть одну строку с колонками, названными как ключи полей.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sealText, unsealText } from '../src/lib/crypto';
import { caseSalt, type Case, type CaseSolution } from '../src/modules/cases/types';
import { matchDataResult, validateCase, validateCaseSolution } from '../src/modules/cases/validate';
import { NodeEngine } from './node-engine';

const DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'content',
  'cases',
);

const KEY_ORDER: (keyof Case)[] = [
  'id',
  'order',
  'title',
  'summary',
  'source_company',
  'dataset',
  'kind',
  'minutes',
  'tables',
  'situation',
  'section_hints',
  'data_task',
  'fields',
  'solution_enc',
];

const files = () =>
  readdirSync(DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => path.join(DIR, f));

async function solutionOf(c: Case): Promise<CaseSolution> {
  if (c.solution) return c.solution;
  return JSON.parse(await unsealText(c.solution_enc, caseSalt(c.id))) as CaseSolution;
}

async function main() {
  const args = process.argv.slice(2);
  const mode = args.includes('--check') ? 'check' : args.includes('--print') ? 'print' : 'seal';
  const all = files().map((file) => ({ file, c: JSON.parse(readFileSync(file, 'utf8')) as Case }));

  if (mode === 'print') {
    const id = args[args.indexOf('--print') + 1];
    const f = all.find((x) => x.c.id === id);
    if (!f) throw new Error(`Нет кейса ${id}`);
    const sol = await solutionOf(f.c);
    console.log(
      `# ${f.c.id}. ${f.c.title}\n\n## Рубрика\n${sol.rubric.map((r) => `- ${r}`).join('\n')}`,
    );
    console.log(`\n## Разбор\n${sol.reference}`);
    if (sol.data) console.log(`\n## Данные\n`, sol.data.answers, `\n${sol.data.sql}`);
    return;
  }

  let engine: NodeEngine | undefined;
  let failed = 0;
  let sealed = 0;
  for (const { file, c } of all) {
    const draft = c.solution !== undefined;
    const problems = validateCase(c, { draft: mode === 'seal' });
    if (path.basename(file) !== `${c.id}.json`)
      problems.push(`файл должен называться ${c.id}.json`);
    if (problems.length) {
      console.error(`✗ ${c.id ?? file}: ${problems.join('; ')}`);
      failed++;
      continue;
    }
    let sol: CaseSolution;
    try {
      sol = await solutionOf(c);
    } catch (e) {
      console.error(`✗ ${c.id}: не удалось открыть эталон — ${(e as Error).message}`);
      failed++;
      continue;
    }
    const solProblems = validateCaseSolution(c, sol);
    if (!solProblems.length && sol.data) {
      try {
        engine ??= await NodeEngine.create();
        solProblems.push(...matchDataResult(c, await engine.query(sol.data.sql), sol.data.answers));
      } catch (e) {
        solProblems.push(`эталонный SQL: ${(e as Error).message}`);
      }
    }
    if (solProblems.length) {
      console.error(`✗ ${c.id}: ${solProblems.join('; ')}`);
      failed++;
      continue;
    }
    if (mode === 'seal' && draft) {
      const next: Record<string, unknown> = { ...c };
      next.solution_enc = await sealText(JSON.stringify(sol), caseSalt(c.id));
      delete next.solution;
      const ordered = Object.fromEntries(
        [
          ...KEY_ORDER.filter((k) => k in next),
          ...Object.keys(next).filter((k) => !KEY_ORDER.includes(k as keyof Case)),
        ].map((k) => [k, next[k]]),
      );
      writeFileSync(file, JSON.stringify(ordered, null, 2) + '\n', 'utf8');
      sealed++;
      console.log(`✓ ${c.id} — запечатано`);
    } else console.log(`✓ ${c.id}`);
  }
  console.log(
    `\n${all.length} кейсов, ошибок: ${failed}${mode === 'seal' ? `, запечатано: ${sealed}` : ''}`,
  );
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
