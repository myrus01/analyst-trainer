import { useState } from 'react';
import { IconChevron, IconTable } from '../../components/icons';
import { cx } from '../../lib/cx';
import { SCHEMA_TABLES, type SchemaTable } from '../../lib/sql/setup';
import type { Dataset } from './types';

interface Props {
  dataset: Dataset;
  taskTables: string[];
  onInsert?: (text: string) => void;
  onPreview?: (table: string) => void;
}

function TableItem({
  table,
  defaultOpen,
  onInsert,
  onPreview,
}: {
  table: SchemaTable;
  defaultOpen: boolean;
  onInsert?: (t: string) => void;
  onPreview?: (t: string) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <li className="rounded-lg border border-slate-200 dark:border-slate-800">
      <div className="flex items-center gap-1 px-2 py-1.5">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex flex-1 items-center gap-1.5 text-left font-mono text-sm font-semibold"
          aria-expanded={open}
        >
          <IconChevron
            size={14}
            className={cx('shrink-0 transition-transform', open && 'rotate-90')}
          />
          {table.name}
        </button>
        {onInsert && (
          <button
            type="button"
            onClick={() => onInsert(table.name)}
            className="rounded px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Вставить имя таблицы в редактор"
          >
            вставить
          </button>
        )}
        {onPreview && (
          <button
            type="button"
            onClick={() => onPreview(table.name)}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Показать первые 20 строк"
            aria-label={`Превью таблицы ${table.name}`}
          >
            <IconTable size={15} />
          </button>
        )}
      </div>
      {open && (
        <div className="border-t border-slate-100 px-2 py-2 dark:border-slate-800">
          <p className="mb-1.5 text-xs text-slate-500 dark:text-slate-400">{table.description}</p>
          <ul className="space-y-0.5">
            {table.columns.map((c) => (
              <li key={c.name} className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                <button
                  type="button"
                  disabled={!onInsert}
                  onClick={() => onInsert?.(c.name)}
                  className="font-mono text-indigo-700 hover:underline disabled:no-underline dark:text-indigo-300"
                  title={onInsert ? 'Вставить в редактор' : undefined}
                >
                  {c.name}
                </button>
                <span className="font-mono text-[11px] text-slate-400">{c.type}</span>
                <span className="min-w-0 text-xs text-slate-500 dark:text-slate-400">
                  {c.description}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

/** Кликабельная схема: таблицы задачи раскрыты, остальные таблицы датасета — свёрнуты. */
export function SchemaPanel({ dataset, taskTables, onInsert, onPreview }: Props) {
  const own = taskTables
    .map((n) => SCHEMA_TABLES.find((t) => t.name === n))
    .filter((t): t is SchemaTable => Boolean(t));
  const rest = SCHEMA_TABLES.filter((t) => t.dataset === dataset && !taskTables.includes(t.name));
  const [showRest, setShowRest] = useState(false);
  return (
    <div>
      <ul className="space-y-2">
        {own.map((t) => (
          <TableItem key={t.name} table={t} defaultOpen onInsert={onInsert} onPreview={onPreview} />
        ))}
      </ul>
      {rest.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            onClick={() => setShowRest((s) => !s)}
          >
            {showRest ? 'Скрыть' : 'Показать'} остальные таблицы датасета ({rest.length})
          </button>
          {showRest && (
            <ul className="mt-2 space-y-2">
              {rest.map((t) => (
                <TableItem
                  key={t.name}
                  table={t}
                  defaultOpen={false}
                  onInsert={onInsert}
                  onPreview={onPreview}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
