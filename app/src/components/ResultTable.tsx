import type { Cell, QueryResult } from '../lib/sql/types';
import { cx } from '../lib/cx';

export const MAX_ROWS = 200;

function fmt(v: Cell) {
  if (v === null) return <span className="text-slate-400 italic dark:text-slate-500">NULL</span>;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return String(v);
}

/** Результат запроса: до 200 строк, числа выровнены вправо, неверные строки подсвечены. */
export function ResultTable({
  result,
  highlight,
}: {
  result: QueryResult;
  highlight?: Set<number>;
}) {
  const rows = result.rows.slice(0, MAX_ROWS);
  const numeric = result.columns.map((_, c) => rows.some((r) => typeof r[c] === 'number'));
  return (
    <div className="max-h-[420px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
      <table className="min-w-full border-collapse font-mono text-[13px]">
        <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800">
          <tr>
            <th className="w-10 px-2 py-1.5 text-right text-xs font-normal text-slate-400">#</th>
            {result.columns.map((c, i) => (
              <th
                key={i}
                className={cx(
                  'px-3 py-1.5 font-semibold whitespace-nowrap text-slate-700 dark:text-slate-200',
                  numeric[i] ? 'text-right' : 'text-left',
                )}
                title={c.type}
              >
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr
              key={i}
              className={cx(
                'border-t border-slate-100 dark:border-slate-800/70',
                highlight?.has(i)
                  ? 'bg-rose-50 dark:bg-rose-950/40'
                  : 'odd:bg-white even:bg-slate-50/60 dark:odd:bg-slate-900 dark:even:bg-slate-900/60',
              )}
            >
              <td className="px-2 py-1 text-right text-xs text-slate-400">{i + 1}</td>
              {r.map((v, c) => (
                <td
                  key={c}
                  className={cx(
                    'px-3 py-1 whitespace-nowrap',
                    numeric[c] && 'text-right tabular-nums',
                  )}
                >
                  {fmt(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {result.rows.length === 0 && (
        <p className="px-3 py-4 text-sm text-slate-500">Запрос выполнен, строк нет.</p>
      )}
    </div>
  );
}
