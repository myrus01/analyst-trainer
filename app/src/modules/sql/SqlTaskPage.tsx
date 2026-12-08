import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CodeEditor, type CodeEditorHandle } from '../../components/CodeEditor';
import {
  IconArrowLeft,
  IconBulb,
  IconCheck,
  IconChevron,
  IconEye,
  IconPlay,
  IconStop,
} from '../../components/icons';
import { Markdown } from '../../components/Markdown';
import { MAX_ROWS, ResultTable } from '../../components/ResultTable';
import { Button, Card, LevelBadge, Modal, ProgressBar, Spinner, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import { plural } from '../../lib/format';
import { engine, useEngineState } from '../../lib/engine/browserEngine';
import { addAttempt, updateProgress, type TaskProgress } from '../../lib/progress/db';
import { useIsDark, useSettings } from '../../lib/settings';
import { compareResults, rowsWord, type CompareOutcome } from '../../lib/sql/compare';
import { resultHash } from '../../lib/sql/hash';
import { SCHEMA_TABLES } from '../../lib/sql/setup';
import type { QueryResult } from '../../lib/sql/types';
import { useIsMobile } from '../../lib/useIsMobile';
import { getReference, revealSolution } from './reference';
import { SchemaPanel } from './SchemaPanel';
import { FREE_REVEAL_AFTER, nextHintPenalty, scoreFor } from './scoring';
import { SQL_TASKS, TASK_BY_ID } from './tasks';
import { Timer } from './Timer';
import { COMPANY_LABEL, LEVEL_POINTS, type Dataset, type SqlTask } from './types';

const SCHEMA_BY_DATASET: Record<Dataset, Record<string, string[]>> = {
  marketplace: {},
  subscriptions: {},
};
for (const t of SCHEMA_TABLES) SCHEMA_BY_DATASET[t.dataset][t.name] = t.columns.map((c) => c.name);

const defaultDraft = (t: SqlTask) => `-- ${t.id}. ${t.title}\n-- Ctrl+Enter — запустить запрос\n\n`;

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface CheckView {
  outcome: CompareOutcome;
  firstSolve: boolean;
  score: number;
  hashWarning: boolean;
}

export default function SqlTaskPage() {
  const { id } = useParams();
  const task = id ? TASK_BY_ID.get(id.toUpperCase()) : undefined;
  if (!task) {
    return (
      <div className="mx-auto max-w-xl text-center">
        <p className="text-lg">Задача не найдена.</p>
        <Link
          to="/sql"
          className="mt-3 inline-block text-indigo-600 underline dark:text-indigo-400"
        >
          Ко всем задачам
        </Link>
      </div>
    );
  }
  return <TaskView key={task.id} task={task} />;
}

function TaskView({ task }: { task: SqlTask }) {
  const settings = useSettings();
  const dark = useIsDark();
  const mobile = useIsMobile();
  const engineState = useEngineState();
  const maxScore = LEVEL_POINTS[task.level];

  const editor = useRef<CodeEditorHandle>(null);
  const sqlRef = useRef('');
  const saveTimer = useRef<number | undefined>(undefined);
  const openedAt = useRef(Date.now());
  const solvedRef = useRef(false);

  const [progress, setProgress] = useState<TaskProgress>();
  const [initialSql, setInitialSql] = useState<string | null>(null);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'run' | 'check' | null>(null);
  const [check, setCheck] = useState<CheckView | null>(null);
  const [solution, setSolution] = useState<string | null>(null);
  const [giveUpOpen, setGiveUpOpen] = useState(false);
  const [timerOn, setTimerOn] = useState(settings.interviewMode);
  const [solvedNowAt, setSolvedNowAt] = useState<number>();

  const idx = SQL_TASKS.findIndex((t) => t.id === task.id);
  const prev = SQL_TASKS[idx - 1];
  const next = SQL_TASKS[idx + 1];

  // на телефоне движок стартует только по запросу (превью таблицы) — бережём память
  useEffect(() => {
    if (!mobile) void engine.ensure().catch(() => undefined);
  }, [mobile]);

  // прогресс и черновик
  useEffect(() => {
    let alive = true;
    void (async () => {
      const p = await updateProgress('sql', task.id, maxScore, (x) => x, { silent: true });
      if (!alive) return;
      const draft = p.draft ?? defaultDraft(task);
      sqlRef.current = draft;
      solvedRef.current = p.status === 'solved';
      setProgress(p);
      setInitialSql(draft);
      if (p.revealed) {
        const sql = await revealSolution(task);
        if (alive) setSolution(sql);
      }
    })();
    return () => {
      alive = false;
    };
  }, [task, maxScore]);

  // при уходе со страницы: дописать несохранённый черновик и время
  useEffect(() => {
    const opened = openedAt.current;
    return () => {
      const pending = saveTimer.current !== undefined;
      if (pending) window.clearTimeout(saveTimer.current);
      saveTimer.current = undefined;
      const draft = sqlRef.current;
      void updateProgress(
        'sql',
        task.id,
        maxScore,
        (p) => ({
          ...p,
          draft: pending ? draft : p.draft,
          timeSpentMs:
            p.status === 'solved' ? p.timeSpentMs : p.timeSpentMs + (Date.now() - opened),
        }),
        { silent: true },
      );
    };
  }, [task.id, maxScore]);

  const onChange = useCallback(
    (v: string) => {
      sqlRef.current = v;
      if (saveTimer.current !== undefined) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = undefined;
        void updateProgress('sql', task.id, maxScore, (p) => ({ ...p, draft: v }), {
          silent: true,
        });
      }, 500);
    },
    [task.id, maxScore],
  );

  const run = useCallback(async () => {
    if (busy) return;
    setBusy('run');
    setCheck(null);
    setPreview(null);
    try {
      setResult(await engine.query(sqlRef.current));
      setError(null);
    } catch (e) {
      setResult(null);
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }, [busy]);

  const preview20 = useCallback(
    async (table: string) => {
      if (busy) return;
      setBusy('run');
      setCheck(null);
      try {
        setResult(await engine.query(`SELECT * FROM ${table} LIMIT 20`));
        setPreview(table);
        setError(null);
      } catch (e) {
        setError(errorText(e));
      } finally {
        setBusy(null);
      }
    },
    [busy],
  );

  const doCheck = useCallback(async () => {
    if (busy) return;
    setBusy('check');
    setPreview(null);
    try {
      const user = await engine.query(sqlRef.current);
      setResult(user);
      setError(null);
      let outcome: CompareOutcome;
      let hashWarning = false;
      if ((await resultHash(user, task.ordered)) === task.expected_result_hash) {
        outcome = {
          ok: true,
          code: 'ok',
          message: 'Верно!',
          wrongUserRows: [],
          missingCount: 0,
          nearMiss: false,
        };
      } else {
        const ref = await getReference(task);
        hashWarning = !ref.hashOk;
        outcome = compareResults(user, ref.result, task.ordered);
      }
      const now = Date.now();
      const wasSolved = solvedRef.current;
      await addAttempt({
        module: 'sql',
        taskId: task.id,
        ts: now,
        correct: outcome.ok,
        elapsedMs: now - openedAt.current,
        level: task.level,
        tags: task.tags,
      });
      const p = await updateProgress('sql', task.id, maxScore, (x) => {
        x.checks += 1;
        if (x.status === 'solved') return x;
        if (outcome.ok) {
          x.status = 'solved';
          x.solvedAt = now;
          x.score = x.revealedBeforeSolve ? 0 : scoreFor(task.level, x.hintsUsed);
          x.timeSpentMs += now - openedAt.current;
        } else {
          x.failedChecks += 1;
        }
        return x;
      });
      if (outcome.ok && !wasSolved) {
        solvedRef.current = true;
        setSolvedNowAt(now);
      }
      setProgress(p);
      setCheck({ outcome, firstSolve: outcome.ok && !wasSolved, score: p.score, hashWarning });
    } catch (e) {
      setResult(null);
      setCheck(null);
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }, [busy, task, maxScore]);

  const takeHint = async () => {
    const p = await updateProgress('sql', task.id, maxScore, (x) => ({
      ...x,
      hintsUsed: Math.min(3, x.hintsUsed + 1),
    }));
    setProgress(p);
  };

  const reveal = async () => {
    const sql = await revealSolution(task);
    const p = await updateProgress('sql', task.id, maxScore, (x) => ({
      ...x,
      revealed: true,
      revealedBeforeSolve: x.revealedBeforeSolve || x.status !== 'solved',
    }));
    setProgress(p);
    setSolution(sql);
    setGiveUpOpen(false);
  };

  const hintsUsed = progress?.hintsUsed ?? 0;
  const solved = progress?.status === 'solved';
  const freeReveal = solved || (progress?.failedChecks ?? 0) >= FREE_REVEAL_AFTER;
  const highlight = useMemo(
    () => (check && !check.outcome.ok ? new Set(check.outcome.wrongUserRows) : undefined),
    [check],
  );
  const schema = SCHEMA_BY_DATASET[task.dataset];

  return (
    <div className="mx-auto max-w-[1440px]">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/sql"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <IconArrowLeft size={16} /> Все задачи
        </Link>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={timerOn}
              onChange={(e) => setTimerOn(e.target.checked)}
              className="accent-indigo-600"
            />
            Таймер
          </label>
          {timerOn && (
            <Timer
              startedAt={openedAt.current}
              limitMs={settings.timerMinutes * 60_000}
              stoppedAt={solvedNowAt}
            />
          )}
          {prev && (
            <Link
              to={`/sql/${prev.id}`}
              className="rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              title={prev.title}
            >
              ← {prev.id}
            </Link>
          )}
          {next && (
            <Link
              to={`/sql/${next.id}`}
              className="rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              title={next.title}
            >
              {next.id} →
            </Link>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <LevelBadge level={task.level} />
        <span className="font-mono text-sm text-slate-500">{task.id}</span>
        <h1 className="text-xl font-semibold md:text-2xl">{task.title}</h1>
        {solved && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
            <IconCheck size={13} /> Решено · {progress?.score}/{maxScore} б.
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <span>{COMPANY_LABEL[task.source_company]}</span>
        <span>·</span>
        <span>{maxScore} баллов</span>
        <span>·</span>
        {task.tags.map((t) => (
          <Tag key={t}>{t}</Tag>
        ))}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* ЛЕВАЯ КОЛОНКА: условие, подсказки, схема */}
        <div className="min-w-0 space-y-4 lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
          <Card>
            <Markdown>{task.description}</Markdown>
            <div className="mt-4 space-y-1 rounded-lg bg-slate-50 px-3 py-2.5 text-sm dark:bg-slate-800/60">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Колонки результата: </span>
                {task.expected_columns.map((c, i) => (
                  <span key={c}>
                    <code className="font-mono text-[13px] text-slate-800 dark:text-slate-200">
                      {c}
                    </code>
                    {i < task.expected_columns.length - 1 && ', '}
                  </span>
                ))}
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                {task.ordered ? 'Порядок строк проверяется.' : 'Порядок строк не важен.'} Имена
                колонок не важны.
              </div>
            </div>
          </Card>

          {hintsUsed > 0 && (
            <Card>
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                <IconBulb size={16} className="text-amber-500" /> Подсказки
              </h2>
              <ol className="space-y-2">
                {task.hints.slice(0, hintsUsed).map((h, i) => (
                  <li key={i} className="flex gap-2 text-sm">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Markdown>{h}</Markdown>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          )}

          <Card>
            <h2 className="mb-3 text-sm font-semibold">Схема данных</h2>
            <SchemaPanel
              dataset={task.dataset}
              taskTables={task.tables}
              onInsert={mobile ? undefined : (text) => editor.current?.insert(text)}
              onPreview={(t) => void preview20(t)}
            />
          </Card>
        </div>

        {/* ПРАВАЯ КОЛОНКА: редактор и результат */}
        <div className="min-w-0 space-y-3">
          {mobile && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              На телефоне SQL-редактор работает только на чтение — решать удобнее с компьютера.
              Условие, схема, подсказки и превью таблиц доступны.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => void run()}
              disabled={mobile || busy !== null}
            >
              {busy === 'run' ? <Spinner /> : <IconPlay size={16} />} Запустить
            </Button>
            <Button
              variant="success"
              onClick={() => void doCheck()}
              disabled={mobile || busy !== null}
            >
              {busy === 'check' ? <Spinner /> : <IconCheck size={16} />} Проверить
            </Button>
            <Button
              variant="ghost"
              onClick={() => void takeHint()}
              disabled={!progress || hintsUsed >= 3}
              title={solved ? 'Задача решена — подсказки уже не снижают баллы' : undefined}
            >
              <IconBulb size={16} />
              {hintsUsed >= 3
                ? 'Подсказки: 3/3'
                : `Подсказка ${hintsUsed + 1}/3${solved ? '' : ` · −${nextHintPenalty(hintsUsed)}%`}`}
            </Button>
            <Button
              variant="ghost"
              onClick={() => (freeReveal ? void reveal() : setGiveUpOpen(true))}
              disabled={!progress || Boolean(solution)}
              title={
                solved
                  ? undefined
                  : freeReveal
                    ? 'Баллы за задачу не начислятся'
                    : `Без подтверждения — после ${FREE_REVEAL_AFTER} неудачных проверок`
              }
            >
              <IconEye size={16} /> {solution ? 'Эталон открыт' : 'Показать эталон'}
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
            <span className="ml-auto hidden text-xs text-slate-400 xl:inline">
              Ctrl+Enter — запустить
            </span>
          </div>

          {initialSql === null ? (
            <div className="flex h-[260px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800">
              <Spinner className="text-slate-400" />
            </div>
          ) : (
            <CodeEditor
              ref={editor}
              value={initialSql}
              onChange={onChange}
              onRun={() => void run()}
              readOnly={mobile}
              dark={dark}
              schema={schema}
              minHeight={260}
            />
          )}

          <ResultPanel
            engineState={engineState}
            busy={busy}
            error={error}
            result={result}
            preview={preview}
            check={check}
            highlight={highlight}
            failedChecks={progress?.failedChecks ?? 0}
            solved={solved}
            mobile={mobile}
          />

          {solution && (
            <Card>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold">Эталонное решение</h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {progress?.revealedBeforeSolve
                    ? 'открыто до решения — баллы за задачу не начисляются'
                    : 'открыто после решения'}
                </span>
                {!mobile && (
                  <Button
                    variant="ghost"
                    className="ml-auto"
                    onClick={() => editor.current?.setValue(solution)}
                  >
                    Вставить в редактор
                  </Button>
                )}
              </div>
              <CodeEditor
                value={solution}
                readOnly
                dark={dark}
                minHeight={120}
                ariaLabel="Эталонный запрос"
              />
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Эталон — один из возможных вариантов. Засчитывается любой запрос с тем же
                результатом.
              </p>
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={giveUpOpen}
        title="Сдаёшься?"
        onClose={() => setGiveUpOpen(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setGiveUpOpen(false)}>
              Ещё попробую
            </Button>
            <Button variant="danger" onClick={() => void reveal()}>
              Сдаюсь, показать
            </Button>
          </>
        }
      >
        Эталон откроется сразу, но баллы за задачу не начислятся, даже если потом решишь её
        самостоятельно. Без подтверждения эталон открывается после {FREE_REVEAL_AFTER} неудачных
        проверок (сейчас: {progress?.failedChecks ?? 0}).
      </Modal>
    </div>
  );
}

function ResultPanel({
  engineState,
  busy,
  error,
  result,
  preview,
  check,
  highlight,
  failedChecks,
  solved,
  mobile,
}: {
  engineState: ReturnType<typeof useEngineState>;
  busy: 'run' | 'check' | null;
  error: string | null;
  result: QueryResult | null;
  preview: string | null;
  check: CheckView | null;
  highlight?: Set<number>;
  failedChecks: number;
  solved: boolean;
  mobile: boolean;
}) {
  const loading = engineState.kind === 'loading' || (engineState.kind === 'idle' && !mobile);
  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <h2 className="text-sm font-semibold">
          {preview ? `Превью таблицы ${preview}` : 'Результат'}
        </h2>
        {result && (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {rowsWord(result.rows.length)} · {result.elapsedMs.toFixed(0)} мс
            {result.rows.length > MAX_ROWS && ` · показаны первые ${MAX_ROWS}`}
          </span>
        )}
        {engineState.kind === 'ready' && (
          <span className="ml-auto text-[11px] text-slate-400" title="Версия DuckDB">
            DuckDB {engineState.version}
          </span>
        )}
      </div>
      <div className="space-y-3 p-4">
        {loading && (
          <div>
            <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <Spinner /> {engineState.kind === 'loading' ? engineState.step : 'Запускаю движок…'}
            </div>
            <ProgressBar
              className="mt-2"
              value={engineState.kind === 'loading' ? engineState.progress : 0}
              max={1}
            />
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Первый запуск загружает DuckDB и ~23 МБ данных, потом всё работает офлайн.
            </p>
          </div>
        )}
        {engineState.kind === 'error' && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            <p className="font-medium">Не удалось запустить DuckDB</p>
            <p className="mt-1 font-mono text-xs whitespace-pre-wrap">{engineState.message}</p>
            <Button
              className="mt-2"
              variant="secondary"
              onClick={() => void engine.restart().catch(() => undefined)}
            >
              Повторить
            </Button>
          </div>
        )}
        {busy && !loading && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> {busy === 'check' ? 'Проверяю…' : 'Выполняю…'}
          </div>
        )}
        {check && <CheckBanner check={check} failedChecks={failedChecks} solved={solved} />}
        {error && (
          <pre className="overflow-x-auto rounded-lg border border-rose-200 bg-rose-50 p-3 font-mono text-[13px] whitespace-pre-wrap text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </pre>
        )}
        {result && <ResultTable result={result} highlight={highlight} />}
        {!result && !error && !busy && !loading && (engineState.kind === 'ready' || mobile) && (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {mobile
              ? 'Нажми значок таблицы в схеме — покажу первые 20 строк.'
              : 'Напиши запрос и нажми «Запустить». «Проверить» сравнит твой результат с эталонным.'}
          </p>
        )}
      </div>
    </Card>
  );
}

function CheckBanner({
  check,
  failedChecks,
  solved,
}: {
  check: CheckView;
  failedChecks: number;
  solved: boolean;
}) {
  const { outcome } = check;
  if (outcome.ok) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
        <IconCheck size={18} className="mt-0.5 shrink-0" />
        <div>
          <p className="font-semibold">
            Верно!{' '}
            {check.firstSolve
              ? check.score > 0
                ? `+${check.score} баллов`
                : 'Баллы не начислены: эталон был открыт до решения.'
              : 'Задача уже была решена раньше.'}
          </p>
          {check.hashWarning && <HashWarning />}
        </div>
      </div>
    );
  }
  const left = Math.max(0, FREE_REVEAL_AFTER - failedChecks);
  return (
    <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
      <p className="font-semibold">Пока не совпадает с эталоном</p>
      <p className="mt-1">{outcome.message}</p>
      {outcome.code === 'rows' && outcome.missingCount > 0 && (
        <p className="mt-1">В эталоне есть строки, которых нет у тебя: {outcome.missingCount}.</p>
      )}
      {outcome.nearMiss && (
        <p className="mt-1">
          Числа близки к эталону — проверь округление, знаменатель и фильтры по датам.
        </p>
      )}
      {!solved && (
        <p className="mt-2 flex items-center gap-1 text-xs opacity-80">
          <IconChevron size={12} />
          {left > 0
            ? `Ещё ${left} ${plural(left, 'неудачная проверка', 'неудачные проверки', 'неудачных проверок')} — и эталон можно будет открыть без «сдаюсь».`
            : 'Эталон можно открыть без «сдаюсь» — баллы за задачу при этом не начисляются.'}
        </p>
      )}
      {check.hashWarning && <HashWarning />}
    </div>
  );
}

function HashWarning() {
  return (
    <p className={cx('mt-2 text-xs text-amber-800 dark:text-amber-300')}>
      Хэш эталона не совпадает с текущими данными — возможно, датасеты перегенерированы. Запусти{' '}
      <code className="font-mono">npm run seal</code>.
    </p>
  );
}
