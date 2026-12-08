/**
 * Запечатывание эталонов SQL-задач.
 *
 *   npm run seal                — для файлов с полем solution: зашифровать его в solution_enc,
 *                                 пересчитать expected_result_hash для всех задач
 *   npm run seal -- --check     — только проверить, что хэши совпадают с данными (код выхода 1 при ошибке)
 *   npm run seal -- --dry [ID…] — выполнить эталоны и показать результат, ничего не записывая
 *   npm run seal -- --print ID  — показать эталонный запрос (спойлер!)
 *
 * Чтобы добавить свою задачу: создай src/content/sql/<ID>.json по образцу, вместо solution_enc
 * положи открытый "solution" (строка или массив строк) и запусти npm run seal.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sealText, unsealText } from '../src/lib/crypto';
import { resultHash } from '../src/lib/sql/hash';
import { solutionSalt, type SqlTask } from '../src/modules/sql/types';
import { validateTask } from '../src/modules/sql/validate';
import { NodeEngine } from './node-engine';

const TASK_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'content',
  'sql',
);
const KEY_ORDER: (keyof SqlTask)[] = [
  'id',
  'level',
  'title',
  'source_company',
  'dataset',
  'tags',
  'tables',
  'description',
  'expected_columns',
  'ordered',
  'hints',
  'expected_result_hash',
  'solution_enc',
];

export function loadTaskFiles(): { file: string; task: SqlTask }[] {
  return readdirSync(TASK_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({
      file: path.join(TASK_DIR, f),
      task: JSON.parse(readFileSync(path.join(TASK_DIR, f), 'utf8')),
    }));
}

async function solutionOf(task: SqlTask): Promise<string> {
  if (task.solution !== undefined) {
    return Array.isArray(task.solution) ? task.solution.join('\n') : task.solution;
  }
  return unsealText(task.solution_enc, solutionSalt(task.id));
}

async function main() {
  const args = process.argv.slice(2);
  const mode = args.includes('--check')
    ? 'check'
    : args.includes('--dry')
      ? 'dry'
      : args.includes('--print')
        ? 'print'
        : 'seal';
  const only = new Set(args.filter((a) => !a.startsWith('--')));
  const items = loadTaskFiles().filter(({ task }) => only.size === 0 || only.has(task.id));

  if (mode === 'print') {
    for (const { task } of items)
      console.log(`-- ${task.id}: ${task.title}\n${await solutionOf(task)}\n`);
    return;
  }

  const engine = await NodeEngine.create();
  let failed = 0;
  for (const { file, task } of items) {
    const problems = validateTask(task, { draft: true });
    if (problems.length) {
      console.error(`✗ ${task.id ?? file}: ${problems.join('; ')}`);
      failed++;
      continue;
    }
    const sql = await solutionOf(task);
    let res;
    try {
      res = await engine.query(sql);
    } catch (e) {
      console.error(`✗ ${task.id}: ошибка эталона: ${e instanceof Error ? e.message : e}`);
      failed++;
      continue;
    }
    const hash = await resultHash(res, task.ordered);
    if (res.columns.length !== task.expected_columns.length) {
      console.error(
        `✗ ${task.id}: колонок ${res.columns.length}, а в expected_columns ${task.expected_columns.length}`,
      );
      failed++;
    }
    if (mode === 'dry') {
      console.log(
        `\n${task.id} [${task.level}] ${task.title} — ${res.rows.length} строк, ${res.elapsedMs.toFixed(0)} мс`,
      );
      console.log('  ' + res.columns.map((c) => `${c.name}:${c.type}`).join(' | '));
      for (const r of res.rows.slice(0, 8))
        console.log('  ' + r.map((v) => JSON.stringify(v)).join(' | '));
      continue;
    }
    if (mode === 'check') {
      if (hash !== task.expected_result_hash) {
        console.error(`✗ ${task.id}: хэш эталона не совпадает с данными`);
        failed++;
      } else console.log(`✓ ${task.id}`);
      continue;
    }
    const sealed: Record<string, unknown> = { ...task, expected_result_hash: hash };
    sealed.solution_enc = await sealText(sql, solutionSalt(task.id));
    delete sealed.solution;
    const ordered = Object.fromEntries(
      [
        ...KEY_ORDER.filter((k) => k in sealed),
        ...Object.keys(sealed).filter((k) => !KEY_ORDER.includes(k as keyof SqlTask)),
      ].map((k) => [k, sealed[k]]),
    );
    writeFileSync(file, JSON.stringify(ordered, null, 2) + '\n', 'utf8');
    console.log(`✓ ${task.id} (${res.rows.length} строк, ${res.elapsedMs.toFixed(0)} мс)`);
  }
  if (failed) {
    console.error(`\nОшибок: ${failed}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
