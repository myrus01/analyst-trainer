/** Блоки пробного собеседования: условие и поле ответа. Без подсказок, эталонов и проверки. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CodeEditor, type CodeEditorHandle } from '../../components/CodeEditor';
import { IconPlay, IconStop } from '../../components/icons';
import { Markdown } from '../../components/Markdown';
import { MAX_ROWS, ResultTable } from '../../components/ResultTable';
import { Button, Card, ProgressBar, Spinner } from '../../components/ui';
import { cx } from '../../lib/cx';
import { engine, useEngineState } from '../../lib/engine/browserEngine';
import { useIsDark } from '../../lib/settings';
import { rowsWord } from '../../lib/sql/compare';
import { SCHEMA_TABLES } from '../../lib/sql/setup';
import type { QueryResult } from '../../lib/sql/types';
import { useIsMobile } from '../../lib/useIsMobile';
import { CASE_SECTIONS, type Case, type CaseSectionKey } from '../cases/types';
import { generateVariant, renderText, solveVariant, toleranceLabel } from '../probability/engine';
import type { ProbTemplate } from '../probability/types';
import { SchemaPanel } from '../sql/SchemaPanel';
import type { Dataset, SqlTask } from '../sql/types';
import type { AbQuestion } from './ab';
import type { AbBlock, CaseBlock, ProbBlock } from './types';
import { useProbSolution } from './useProbSolution';

const SCHEMA_BY_DATASET: Record<Dataset, Record<string, string[]>> = {
  marketplace: {},
  subscriptions: {},
};
for (const t of SCHEMA_TABLES) SCHEMA_BY_DATASET[t.dataset][t.name] = t.columns.map((c) => c.name);

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const inputCls =
  'w-44 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-950';

// ------------------------------------------------------------------ SQL

export function SqlBlockView({
  task,
  initial,
  onChange,
}: {
  task: SqlTask;
  initial: string;
  onChange: (sql: string) => void;
}) {
  const dark = useIsDark();
  const mobile = useIsMobile();
  const engineState = useEngineState();
  const editor = useRef<CodeEditorHandle>(null);
  const sqlRef = useRef(initial);
  const [value] = useState(initial);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!mobile) void engine.ensure().catch(() => undefined);
  }, [mobile]);

  const exec = async (sql: string) => {
    if (busy) return;
    setBusy(true);
    try {
      setResult(await engine.query(sql));
      setError(null);
    } catch (e) {
      setResult(null);
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const loading = engineState.kind === 'loading' || (engineState.kind === 'idle' && !mobile);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-w-0 space-y-4">
        <Card>
          <Markdown>{task.description}</Markdown>
          <div className="mt-4 space-y-1 rounded-lg bg-slate-50 px-3 py-2.5 text-sm dark:bg-slate-800/60">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Колонки результата: </span>
              <code className="font-mono text-[13px]">{task.expected_columns.join(', ')}</code>
            </div>
            <div className="text-slate-500 dark:text-slate-400">
              {task.ordered ? 'Порядок строк проверяется.' : 'Порядок строк не важен.'} Имена
              колонок не важны.
            </div>
          </div>
        </Card>
        <Card>
          <h3 className="mb-3 text-sm font-semibold">Схема данных</h3>
          <SchemaPanel
            dataset={task.dataset}
            taskTables={task.tables}
            onInsert={mobile ? undefined : (text) => editor.current?.insert(text)}
            onPreview={(t) => void exec(`SELECT * FROM ${t} LIMIT 20`)}
          />
        </Card>
      </div>

      <div className="min-w-0 space-y-3">
        {mobile && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
            На телефоне SQL-редактор только для чтения — этот блок удобнее проходить с компьютера.
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void exec(sqlRef.current)} disabled={mobile || busy}>
            {busy ? <Spinner /> : <IconPlay size={16} />} Запустить
          </Button>
          {busy && (
            <Button
              variant="danger"
              onClick={() => void engine.restart()}
              title="Прервать запрос и перезапустить движок"
            >
              <IconStop size={14} /> Стоп
            </Button>
          )}
          <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">
            Засчитывается текст в редакторе на момент завершения
          </span>
        </div>
        <CodeEditor
          ref={editor}
          value={value}
          onChange={(v) => {
            sqlRef.current = v;
            onChange(v);
          }}
          onRun={() => void exec(sqlRef.current)}
          readOnly={mobile}
          dark={dark}
          schema={SCHEMA_BY_DATASET[task.dataset]}
          minHeight={240}
        />
        <Card className="p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold">Результат</h3>
            {result && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {rowsWord(result.rows.length)} · {result.elapsedMs.toFixed(0)} мс
                {result.rows.length > MAX_ROWS && ` · показаны первые ${MAX_ROWS}`}
              </span>
            )}
          </div>
          <div className="space-y-3 p-4">
            {loading && (
              <div>
                <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                  <Spinner />{' '}
                  {engineState.kind === 'loading' ? engineState.step : 'Запускаю движок…'}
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
              <p className="text-sm text-rose-700 dark:text-rose-300">
                Не удалось запустить DuckDB: {engineState.message}
              </p>
            )}
            {error && (
              <pre className="overflow-x-auto rounded-lg border border-rose-200 bg-rose-50 p-3 font-mono text-[13px] whitespace-pre-wrap text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                {error}
              </pre>
            )}
            {result && <ResultTable result={result} />}
            {!result && !error && !busy && !loading && (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Запрос можно запускать сколько угодно раз. Верен ли он — станет видно в отчёте.
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ вероятность

export function ProbBlockView({
  tpl,
  block,
  onChange,
}: {
  tpl: ProbTemplate;
  block: ProbBlock;
  onChange: (b: ProbBlock) => void;
}) {
  const { sol, error } = useProbSolution(tpl);
  const variant = useMemo(
    () => (sol ? generateVariant(tpl, block.seed, sol) : null),
    [tpl, block.seed, sol],
  );
  const env = useMemo(
    () => (sol && variant ? solveVariant(sol, variant.params) : null),
    [sol, variant],
  );
  if (error)
    return <Card className="text-sm text-rose-700">Не удалось загрузить задачу: {error}</Card>;
  if (!sol || !variant || !env) {
    return (
      <div className="flex justify-center py-10">
        <Spinner className="text-slate-400" />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card>
        <Markdown>{renderText(tpl.question, env)}</Markdown>
      </Card>
      <Card>
        {tpl.kind === 'numeric' ? (
          <div className="space-y-3">
            {tpl.answers.map((f) => (
              <div key={f.key}>
                <label
                  htmlFor={`mock-${tpl.id}-${f.key}`}
                  className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  {f.label}
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    id={`mock-${tpl.id}-${f.key}`}
                    inputMode="decimal"
                    autoComplete="off"
                    spellCheck={false}
                    value={block.inputs[f.key] ?? ''}
                    onChange={(e) =>
                      onChange({ ...block, inputs: { ...block.inputs, [f.key]: e.target.value } })
                    }
                    className={inputCls}
                    placeholder={
                      f.kind === 'prob' ? '0,25 или 25%' : f.kind === 'int' ? 'целое' : 'число'
                    }
                  />
                  {f.unit && <span className="text-sm text-slate-500">{f.unit}</span>}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {toleranceLabel(f)}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <fieldset>
            <legend className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {tpl.choice.multi ? 'Отметь все подходящие варианты' : 'Выбери один вариант'}
            </legend>
            <ul className="mt-2 space-y-2">
              {(variant.options ?? []).map((i) => {
                const checked = block.selected.includes(i);
                return (
                  <li key={i}>
                    <label
                      className={cx(
                        'flex cursor-pointer gap-3 rounded-lg border px-3 py-2.5 text-sm',
                        checked
                          ? 'border-indigo-300 bg-indigo-50/50 dark:border-indigo-700 dark:bg-indigo-950/30'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50',
                      )}
                    >
                      <input
                        type={tpl.choice.multi ? 'checkbox' : 'radio'}
                        name={`mock-opt-${tpl.id}`}
                        className="mt-0.5 accent-indigo-600"
                        checked={checked}
                        onChange={() =>
                          onChange({
                            ...block,
                            selected: tpl.choice.multi
                              ? checked
                                ? block.selected.filter((x) => x !== i)
                                : [...block.selected, i]
                              : [i],
                          })
                        }
                      />
                      <span className="min-w-0 flex-1">
                        {renderText(sol.options![i].text, env)}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        )}
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ A/B

export function AbBlockView({
  q,
  block,
  onChange,
}: {
  q: AbQuestion;
  block: AbBlock;
  onChange: (b: AbBlock) => void;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card>
        <p className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase dark:text-slate-400">
          {q.title}
        </p>
        <Markdown>{q.text}</Markdown>
      </Card>
      <Card className="space-y-4">
        {q.fields.map((f) => (
          <div key={f.key}>
            <label
              htmlFor={`mock-ab-${f.key}`}
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              {f.label}
            </label>
            <input
              id={`mock-ab-${f.key}`}
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              value={block.inputs[f.key] ?? ''}
              onChange={(e) =>
                onChange({ ...block, inputs: { ...block.inputs, [f.key]: e.target.value } })
              }
              className={cx(inputCls, 'mt-1')}
              placeholder={f.kind === 'int' ? 'целое' : 'число'}
            />
          </div>
        ))}
        {q.choice && (
          <fieldset>
            <legend className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {q.choice.label}
            </legend>
            <ul className="mt-2 space-y-2">
              {q.choice.options.map((o) => (
                <li key={o.key}>
                  <label
                    className={cx(
                      'flex cursor-pointer gap-3 rounded-lg border px-3 py-2.5 text-sm',
                      block.choice === o.key
                        ? 'border-indigo-300 bg-indigo-50/50 dark:border-indigo-700 dark:bg-indigo-950/30'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50',
                    )}
                  >
                    <input
                      type="radio"
                      name="mock-ab-choice"
                      className="mt-0.5 accent-indigo-600"
                      checked={block.choice === o.key}
                      onChange={() => onChange({ ...block, choice: o.key })}
                    />
                    {o.text}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ кейс

export function CaseBlockView({
  c,
  block,
  onChange,
}: {
  c: Case;
  block: CaseBlock;
  onChange: (b: CaseBlock) => void;
}) {
  const set = (key: CaseSectionKey, text: string) =>
    onChange({ ...block, sections: { ...block.sections, [key]: text } });
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <Card className="min-w-0 lg:sticky lg:top-6 lg:self-start">
        <h3 className="mb-2 font-semibold">{c.title}</h3>
        <Markdown>{c.situation}</Markdown>
      </Card>
      <Card className="min-w-0 space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Ответ по семи разделам — как в модуле «Кейсы». Хватит тезисов: на собеседовании важна
          структура рассуждения.
        </p>
        {CASE_SECTIONS.map((s, i) => (
          <div key={s.key}>
            <label
              htmlFor={`mock-case-${s.key}`}
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              {i + 1}. {s.title}
            </label>
            <textarea
              id={`mock-case-${s.key}`}
              rows={3}
              value={block.sections[s.key] ?? ''}
              placeholder={c.section_hints?.[s.key] ?? s.hint}
              onChange={(e) => set(s.key, e.target.value)}
              className="mt-1 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        ))}
      </Card>
    </div>
  );
}
