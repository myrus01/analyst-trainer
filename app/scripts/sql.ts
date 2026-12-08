/**
 * Быстрый запуск SQL против датасетов в терминале (тот же DuckDB-WASM, что в приложении).
 *   npm run sql -- "SELECT count(*) FROM orders"
 *   npm run sql -- --file query.sql
 */
import { readFileSync } from 'node:fs';
import { NodeEngine } from './node-engine';

async function main() {
  const args = process.argv.slice(2);
  const fileIdx = args.indexOf('--file');
  const sql = fileIdx >= 0 ? readFileSync(args[fileIdx + 1], 'utf8') : args.join(' ');
  if (!sql.trim()) {
    console.error('Укажи запрос: npm run sql -- "SELECT ..."');
    process.exit(1);
  }
  const engine = await NodeEngine.create();
  const res = await engine.query(sql);
  const rows = res.rows
    .slice(0, 50)
    .map((r) => Object.fromEntries(res.columns.map((c, i) => [c.name, r[i]])));
  console.table(rows);
  console.log(`${res.rows.length} строк, ${res.elapsedMs.toFixed(0)} мс`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
