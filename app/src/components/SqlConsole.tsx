import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { engine, useEngineState } from '../lib/engine/browserEngine';
import { useIsDark } from '../lib/settings';
import { rowsWord } from '../lib/sql/compare';
import { SCHEMA_TABLES } from '../lib/sql/setup';
import type { QueryResult } from '../lib/sql/types';
import { useIsMobile } from '../lib/useIsMobile';
import { SchemaPanel } from '../modules/sql/SchemaPanel';
import type { Dataset } from '../modules/sql/types';
import { CodeEditor, type CodeEditorHandle } from './CodeEditor';
import { IconPlay, IconTable } from './icons';
import { MAX_ROWS, ResultTable } from './ResultTable';
import { Button, Card, ProgressBar, Spinner } from './ui';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** SQL-консоль со схемой датасета: для задач, где запрос — инструмент, а не ответ. */
export function SqlConsole(props: {
  dataset: Dataset;
  tables: string[];
  value: string;
  onChange: (sql: string) => void;
  onResult?: (r: QueryResult | null) => void;
  editorRef?: RefObject<CodeEditorHandle | null>;
  placeholder?: string;
  /** Текст, пока запросов не было. */
  emptyText?: string;
}) {
  const { dataset, tables, value, onChange, onResult, editorRef, placeholder, emptyText } = props;
  const dark = useIsDark();
  const mobile = useIsMobile();
  const engineState = useEngineState();
  const ownRef = useRef<CodeEditorHandle>(null);
  const editor = editorRef ?? ownRef;
  const sqlRef = useRef(value);
  sqlRef.current = value;
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showSchema, setShowSchema] = useState(!mobile);

  useEffect(() => {
    if (!mobile) void engine.ensure().catch(() => undefined);
  }, [mobile]);

  const schema = useRef<Record<string, string[]>>(
    Object.fromEntries(
      SCHEMA_TABLES.filter((t) => t.dataset === dataset).map((t) => [
        t.name,
        t.columns.map((c) => c.name),
      ]),
    ),
  );

  const exec = useCallback(
    async (sql: string) => {
      if (busy) return;
      setBusy(true);
      try {
        const r = await engine.query(sql);
        setResult(r);
        setError(null);
        onResult?.(r);
      } catch (e) {
        setResult(null);
        setError(errorText(e));
        onResult?.(null);
      } finally {
        setBusy(false);
      }
    },
    [busy, onResult],
  );

  const loading = engineState.kind === 'loading' || (engineState.kind === 'idle' && !mobile);

  return (
    <Card className="@container p-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <h2 className="text-sm font-semibold">SQL-консоль</h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          DuckDB в браузере · Ctrl/⌘ + Enter — запуск
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="ghost"
            className="px-2 py-1 text-xs"
            onClick={() => setShowSchema((x) => !x)}
            aria-pressed={showSchema}
          >
            <IconTable size={14} /> Схема
          </Button>
          <Button
            variant="primary"
            className="px-3 py-1.5"
            onClick={() => void exec(sqlRef.current)}
            disabled={busy || !value.trim()}
          >
            {busy ? <Spinner /> : <IconPlay size={14} />} Запустить
          </Button>
        </div>
      </div>
      {/* схема сбоку, только если консоли хватает ширины (container query), иначе — под редактором */}
      <div className={showSchema ? 'grid @xl:grid-cols-[minmax(0,1fr)_240px]' : ''}>
        <div className="min-w-0 border-slate-200 dark:border-slate-800">
          <CodeEditor
            ref={editor}
            value={value}
            onChange={onChange}
            onRun={() => void exec(sqlRef.current)}
            dark={dark}
            schema={schema.current}
            minHeight={200}
            ariaLabel="SQL-запрос"
            placeholder={placeholder}
          />
        </div>
        {showSchema && (
          <div className="max-h-[320px] overflow-auto border-t border-slate-200 p-3 @xl:border-t-0 @xl:border-l dark:border-slate-800">
            <SchemaPanel
              dataset={dataset}
              taskTables={tables}
              onInsert={(text) => editor.current?.insert(text)}
              onPreview={(table) => void exec(`SELECT * FROM ${table} LIMIT 20`)}
            />
          </div>
        )}
      </div>
      <div className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-800">
        {loading && (
          <div>
            <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <Spinner /> {engineState.kind === 'loading' ? engineState.step : 'Запускаю движок…'}
            </div>
            <ProgressBar
              className="mt-2"
              value={engineState.kind === 'loading' ? engineState.progress : 0}
              max={1}
              label="Загрузка движка SQL"
            />
          </div>
        )}
        {engineState.kind === 'error' && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            <p className="font-medium">Не удалось запустить DuckDB</p>
            <p className="mt-1 font-mono text-xs whitespace-pre-wrap">{engineState.message}</p>
            <Button className="mt-2" onClick={() => void engine.restart().catch(() => undefined)}>
              Повторить
            </Button>
          </div>
        )}
        {error && (
          <pre className="overflow-x-auto rounded-lg border border-rose-200 bg-rose-50 p-3 font-mono text-[13px] whitespace-pre-wrap text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </pre>
        )}
        {result && (
          <>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {rowsWord(result.rows.length)} · {result.elapsedMs.toFixed(0)} мс
              {result.rows.length > MAX_ROWS && ` · в таблице первые ${MAX_ROWS}`}
            </p>
            <ResultTable result={result} />
          </>
        )}
        {!result && !error && !loading && engineState.kind !== 'error' && emptyText && (
          <p className="text-sm text-slate-500 dark:text-slate-400">{emptyText}</p>
        )}
      </div>
    </Card>
  );
}
