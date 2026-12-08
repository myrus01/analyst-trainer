/**
 * Эталоны задач на расчёт метрик (src/content/metrics/tasks/*.json).
 *
 *   npm run seal:metrics                — для файлов с открытым solution: выполнить эталонный SQL,
 *                                         взять из него ответы и запечатать всё в solution_enc
 *   npm run seal:metrics -- --check     — пересчитать все эталоны на данных и сверить с запечатанными
 *                                         ответами, ничего не записывая (код выхода 1 при ошибке)
 *   npm run seal:metrics -- --print ID  — показать эталон и ответы (спойлер!)
 *
 * Своя задача: создай src/content/metrics/tasks/<ID>.json по образцу, вместо solution_enc положи
 * "solution": { "sql": "…" }. Запрос должен вернуть одну строку с колонками, названными
 * как ключи в answers (проценты — долями: 0.071, а не 7.1).
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sealText, unsealText } from '../src/lib/crypto';
import { metricSalt, type MetricSolution, type MetricTask } from '../src/modules/metrics/types';
import {
  answersFromResult,
  validateMetricTask,
  validateSolution,
} from '../src/modules/metrics/validate';
import { NodeEngine } from './node-engine';

const CONTENT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'content');
const TASK_DIR = path.join(CONTENT, 'metrics', 'tasks');
const CARD_DIR = path.join(CONTENT, 'metrics', 'cards');

const KEY_ORDER: (keyof MetricTask)[] = [
  'id',
  'level',
  'title',
  'source_company',
  'dataset',
  'tables',
  'cards',
  'description',
  'answers',
  'hints',
  'solution_enc',
];

const jsonFiles = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => path.join(dir, f));

const read = <T>(file: string) => JSON.parse(readFileSync(file, 'utf8')) as T;

async function solutionOf(
  task: MetricTask,
): Promise<{ sql: string; answers?: MetricSolution['answers'] }> {
  if (task.solution) return { sql: task.solution.sql };
  return JSON.parse(await unsealText(task.solution_enc, metricSalt(task.id))) as MetricSolution;
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
}

async function main() {
  const args = process.argv.slice(2);
  const mode = args.includes('--check') ? 'check' : args.includes('--print') ? 'print' : 'seal';
  const files = jsonFiles(TASK_DIR).map((file) => ({ file, task: read<MetricTask>(file) }));

  if (mode === 'print') {
    const id = args[args.indexOf('--print') + 1];
    const f = files.find((x) => x.task.id === id);
    if (!f) throw new Error(`Нет задачи ${id}`);
    const sol = await solutionOf(f.task);
    console.log(`-- ${f.task.id}: ${f.task.title}\n${sol.sql}\n`);
    console.log(sol.answers ?? '(ещё не запечатано)');
    return;
  }

  const cardIds = new Set(jsonFiles(CARD_DIR).map((f) => read<{ id: string }>(f).id));
  const engine = await NodeEngine.create();
  let failed = 0;
  let sealed = 0;
  for (const { file, task } of files) {
    const draft = task.solution !== undefined;
    const problems = validateMetricTask(task, { draft: mode === 'seal', cardIds });
    if (problems.length) {
      console.error(`✗ ${task.id ?? file}: ${problems.join('; ')}`);
      failed++;
      continue;
    }
    let sol: { sql: string; answers?: MetricSolution['answers'] };
    let answers: Record<string, number>;
    try {
      sol = await solutionOf(task);
      answers = answersFromResult(task, await engine.query(sol.sql));
    } catch (e) {
      console.error(`✗ ${task.id}: ${(e as Error).message}`);
      failed++;
      continue;
    }
    const full: MetricSolution = { sql: sol.sql, answers };
    const solProblems = validateSolution(task, full);
    if (sol.answers) {
      for (const [k, v] of Object.entries(sol.answers)) {
        if (!close(answers[k], v))
          solProblems.push(`${k}: в эталоне ${v}, на данных ${answers[k]}`);
      }
    }
    if (solProblems.length) {
      console.error(`✗ ${task.id}: ${solProblems.join('; ')}`);
      failed++;
      continue;
    }
    if (mode === 'seal' && draft) {
      const next: Record<string, unknown> = { ...task };
      next.solution_enc = await sealText(JSON.stringify(full), metricSalt(task.id));
      delete next.solution;
      const ordered = Object.fromEntries(
        [
          ...KEY_ORDER.filter((k) => k in next),
          ...Object.keys(next).filter((k) => !KEY_ORDER.includes(k as keyof MetricTask)),
        ].map((k) => [k, next[k]]),
      );
      writeFileSync(file, JSON.stringify(ordered, null, 2) + '\n', 'utf8');
      sealed++;
      console.log(`✓ ${task.id} — запечатано`);
    } else console.log(`✓ ${task.id}`);
  }
  console.log(
    `\n${files.length} задач, ошибок: ${failed}${mode === 'seal' ? `, запечатано: ${sealed}` : ''}`,
  );
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
