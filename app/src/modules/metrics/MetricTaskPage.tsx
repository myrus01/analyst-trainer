import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CodeEditor } from '../../components/CodeEditor';
import { IconArrowLeft, IconBulb, IconCheck, IconEye } from '../../components/icons';
import { Markdown } from '../../components/Markdown';
import { SqlConsole } from '../../components/SqlConsole';
import { Button, Card, LevelBadge, Modal, Spinner, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import { plural } from '../../lib/format';
import { addAttempt, updateProgress, type TaskProgress } from '../../lib/progress/db';
import { useIsDark, useSettings } from '../../lib/settings';
import { FREE_REVEAL_AFTER, nextHintPenalty, scoreFor } from '../sql/scoring';
import { Timer } from '../sql/Timer';
import { COMPANY_LABEL, LEVEL_POINTS } from '../sql/types';
import { CARD_BY_ID, loadSolution, METRIC_TASK_BY_ID, METRIC_TASKS } from './content';
import { checkAnswer, formatAnswer, toleranceLabel, type AnswerCheck } from './grading';
import type { MetricSolution, MetricTask } from './types';

interface Draft {
  sql: string;
  answers: Record<string, string>;
}

const defaultSql = (t: MetricTask) =>
  `-- ${t.id}. ${t.title}\n-- Посчитай метрику запросом и перенеси число в форму ответа.\n\n`;

function parseDraft(raw: string | undefined, task: MetricTask): Draft {
  if (raw) {
    try {
      const d = JSON.parse(raw) as Partial<Draft>;
      if (typeof d.sql === 'string') {
        const answers: Record<string, string> = {};
        for (const f of task.answers) {
          const v = d.answers?.[f.key];
          if (typeof v === 'string') answers[f.key] = v;
        }
        return { sql: d.sql, answers };
      }
    } catch {
      return { sql: raw, answers: {} };
    }
  }
  return { sql: defaultSql(task), answers: {} };
}

const UNIT_SUFFIX: Record<string, string> = { '%': '%', '₸': '₸', $: '$', '': '' };

export default function MetricTaskPage() {
  const { id } = useParams();
  const task = id ? METRIC_TASK_BY_ID.get(id.toUpperCase()) : undefined;
  if (!task) {
    return (
      <div className="mx-auto max-w-xl text-center">
        <p className="text-lg">Задача не найдена.</p>
        <Link
          to="/metrics?tab=tasks"
          className="mt-3 inline-block text-indigo-600 underline dark:text-indigo-400"
        >
          Ко всем задачам на расчёт
        </Link>
      </div>
    );
  }
  return <TaskView key={task.id} task={task} />;
}

type CheckMsg = { kind: 'ok' | 'bad' | 'info'; text: string };

function TaskView({ task }: { task: MetricTask }) {
  const settings = useSettings();
  const dark = useIsDark();
  const maxScore = LEVEL_POINTS[task.level];
  const openedAt = useRef(Date.now());
  const solvedRef = useRef(false);
  const draftRef = useRef<Draft>({ sql: '', answers: {} });
  const dirty = useRef(false);
  const saveTimer = useRef<number | undefined>(undefined);

  const [progress, setProgress] = useState<TaskProgress>();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [results, setResults] = useState<Record<string, AnswerCheck> | null>(null);
  const [msg, setMsg] = useState<CheckMsg | null>(null);
  const [solution, setSolution] = useState<MetricSolution | null>(null);
  const [giveUpOpen, setGiveUpOpen] = useState(false);
  const [timerOn, setTimerOn] = useState(settings.interviewMode);
  const [solvedNowAt, setSolvedNowAt] = useState<number>();
  const [busy, setBusy] = useState(false);

  const idx = METRIC_TASKS.findIndex((t) => t.id === task.id);
  const prev = METRIC_TASKS[idx - 1];
  const next = METRIC_TASKS[idx + 1];

  useEffect(() => {
    let alive = true;
    void (async () => {
      const p = await updateProgress('metrics', task.id, maxScore, (x) => x, { silent: true });
      if (!alive) return;
      const d = parseDraft(p.draft, task);
      draftRef.current = d;
      solvedRef.current = p.status === 'solved';
      setProgress(p);
      setDraft(d);
      if (p.revealed) {
        const sol = await loadSolution(task);
        if (alive) setSolution(sol);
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
      if (saveTimer.current !== undefined) window.clearTimeout(saveTimer.current);
      saveTimer.current = undefined;
      const pending = dirty.current;
      const raw = JSON.stringify(draftRef.current);
      void updateProgress(
        'metrics',
        task.id,
        maxScore,
        (p) => ({
          ...p,
          draft: pending ? raw : p.draft,
          timeSpentMs:
            p.status === 'solved' ? p.timeSpentMs : p.timeSpentMs + (Date.now() - opened),
        }),
        { silent: true },
      );
    };
  }, [task.id, maxScore]);

  const save = useCallback(
    (d: Draft) => {
      draftRef.current = d;
      dirty.current = true;
      setDraft(d);
      if (saveTimer.current !== undefined) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = undefined;
        dirty.current = false;
        const raw = JSON.stringify(draftRef.current);
        void updateProgress('metrics', task.id, maxScore, (p) => ({ ...p, draft: raw }), {
          silent: true,
        });
      }, 500);
    },
    [task.id, maxScore],
  );

  const onSql = useCallback((sql: string) => save({ ...draftRef.current, sql }), [save]);

  const setAnswer = (key: string, value: string) => {
    setResults((r) => (r ? { ...r, [key]: { status: 'empty' } } : r));
    save({ ...draftRef.current, answers: { ...draftRef.current.answers, [key]: value } });
  };

  const doCheck = async () => {
    if (busy) return;
    const answers = draftRef.current.answers;
    if (task.answers.some((f) => !(answers[f.key] ?? '').trim())) {
      setMsg({ kind: 'info', text: 'Заполни все поля ответа.' });
      return;
    }
    setBusy(true);
    try {
      const sol = await loadSolution(task);
      const res = Object.fromEntries(
        task.answers.map((f) => [f.key, checkAnswer(f, answers[f.key] ?? '', sol.answers[f.key])]),
      );
      setResults(res);
      if (Object.values(res).some((r) => r.error)) {
        setMsg({ kind: 'info', text: 'Не получилось разобрать число — исправь поле с ошибкой.' });
        return;
      }
      const ok = Object.values(res).every((r) => r.status === 'ok');
      const now = Date.now();
      const wasSolved = solvedRef.current;
      await addAttempt({
        module: 'metrics',
        taskId: task.id,
        ts: now,
        correct: ok,
        elapsedMs: now - openedAt.current,
        level: task.level,
        tags: task.cards,
      });
      const p = await updateProgress('metrics', task.id, maxScore, (x) => {
        x.checks += 1;
        if (x.status === 'solved') return x;
        if (ok) {
          x.status = 'solved';
          x.solvedAt = now;
          x.score = x.revealedBeforeSolve ? 0 : scoreFor(task.level, x.hintsUsed);
          x.timeSpentMs += now - openedAt.current;
        } else x.failedChecks += 1;
        return x;
      });
      setProgress(p);
      if (ok && !wasSolved) {
        solvedRef.current = true;
        setSolvedNowAt(now);
      }
      if (ok) {
        setMsg({
          kind: 'ok',
          text: !wasSolved
            ? p.score > 0
              ? `Верно! +${p.score} баллов.`
              : 'Верно! Баллы не начислены: эталон был открыт до решения.'
            : 'Верно! Задача уже была решена раньше.',
        });
      } else {
        const bad = task.answers.filter((f) => res[f.key].status !== 'ok').length;
        const left = Math.max(0, FREE_REVEAL_AFTER - p.failedChecks);
        setMsg({
          kind: 'bad',
          text:
            `${bad === task.answers.length ? 'Ответ не совпадает' : `Не совпадает полей: ${bad} из ${task.answers.length}`}. Сверь определение в условии: знаменатель, фильтр по статусу, границы периода.` +
            (p.status === 'solved'
              ? ''
              : left > 0
                ? ` Ещё ${left} ${plural(left, 'неудачная проверка', 'неудачные проверки', 'неудачных проверок')} — и эталон можно будет открыть без «сдаюсь».`
                : ' Эталон можно открыть без «сдаюсь» — баллы за задачу при этом не начисляются.'),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const takeHint = async () => {
    const p = await updateProgress('metrics', task.id, maxScore, (x) => ({
      ...x,
      hintsUsed: Math.min(task.hints.length, x.hintsUsed + 1),
    }));
    setProgress(p);
  };

  const reveal = async () => {
    const sol = await loadSolution(task);
    const p = await updateProgress('metrics', task.id, maxScore, (x) => ({
      ...x,
      revealed: true,
      revealedBeforeSolve: x.revealedBeforeSolve || x.status !== 'solved',
    }));
    setProgress(p);
    setSolution(sol);
    setGiveUpOpen(false);
  };

  const hintsUsed = progress?.hintsUsed ?? 0;
  const solved = progress?.status === 'solved';
  const freeReveal = solved || (progress?.failedChecks ?? 0) >= FREE_REVEAL_AFTER;
  const hintsTotal = task.hints.length;

  return (
    <div className="mx-auto max-w-[1440px]">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/metrics?tab=tasks"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <IconArrowLeft size={16} /> Задачи на расчёт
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
              to={`/metrics/task/${prev.id}`}
              className="rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              title={prev.title}
            >
              ← {prev.id}
            </Link>
          )}
          {next && (
            <Link
              to={`/metrics/task/${next.id}`}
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
        {task.cards.map((c) => (
          <Tag key={c}>{CARD_BY_ID.get(c)?.term ?? c}</Tag>
        ))}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="min-w-0 space-y-4">
          <Card>
            <Markdown>{task.description}</Markdown>
          </Card>

          <Card>
            <h2 className="text-sm font-semibold">Ответ</h2>
            {!draft ? (
              <div className="flex justify-center py-6">
                <Spinner className="text-slate-400" />
              </div>
            ) : (
              <form
                className="mt-3 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void doCheck();
                }}
              >
                {task.answers.map((f) => {
                  const r = results?.[f.key];
                  return (
                    <div key={f.key}>
                      <label className="flex flex-wrap items-center gap-2">
                        <span className="w-44 shrink-0 text-sm font-medium">{f.label}</span>
                        <span className="flex items-center gap-1.5">
                          {f.unit === '$' && <span className="text-sm text-slate-500">$</span>}
                          <input
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={draft.answers[f.key] ?? ''}
                            onChange={(e) => setAnswer(f.key, e.target.value)}
                            className={cx(
                              'w-40 rounded-lg border bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums dark:bg-slate-950',
                              r?.status === 'ok'
                                ? 'border-emerald-400 dark:border-emerald-600'
                                : r?.status === 'bad'
                                  ? 'border-rose-400 dark:border-rose-600'
                                  : 'border-slate-300 dark:border-slate-700',
                            )}
                            aria-invalid={r?.status === 'bad'}
                          />
                          {f.unit !== '$' && (
                            <span className="w-4 text-sm text-slate-500">
                              {UNIT_SUFFIX[f.unit]}
                            </span>
                          )}
                          {r?.status === 'ok' && (
                            <IconCheck
                              size={16}
                              className="text-emerald-600 dark:text-emerald-400"
                            />
                          )}
                        </span>
                      </label>
                      <div className="mt-0.5 text-xs text-slate-500 sm:pl-46 dark:text-slate-400">
                        {r?.error ??
                          (r?.percentHint
                            ? 'Похоже, это доля, а нужны проценты: 0,07 → 7.'
                            : r?.near
                              ? 'Очень близко — проверь округление и границы периода.'
                              : toleranceLabel(f))}
                      </div>
                    </div>
                  );
                })}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button type="submit" variant="success" disabled={busy || !progress}>
                    {busy ? <Spinner /> : <IconCheck size={16} />} Проверить
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => void takeHint()}
                    disabled={!progress || hintsUsed >= hintsTotal}
                    title={solved ? 'Задача решена — подсказки уже не снижают баллы' : undefined}
                  >
                    <IconBulb size={16} />
                    {hintsUsed >= hintsTotal
                      ? `Подсказки: ${hintsTotal}/${hintsTotal}`
                      : `Подсказка ${hintsUsed + 1}/${hintsTotal}${solved ? '' : ` · −${nextHintPenalty(hintsUsed)}%`}`}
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
                </div>
                {msg && (
                  <div
                    className={cx(
                      'rounded-lg border p-3 text-sm',
                      msg.kind === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : msg.kind === 'bad'
                          ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200',
                    )}
                    role="status"
                  >
                    {msg.text}
                  </div>
                )}
              </form>
            )}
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

          {solution && (
            <Card>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold">Эталон</h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {progress?.revealedBeforeSolve
                    ? 'открыт до решения — баллы за задачу не начисляются'
                    : 'открыт после решения'}
                </span>
              </div>
              <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {task.answers.map((f) => (
                  <div key={f.key} className="contents">
                    <dt className="text-slate-500 dark:text-slate-400">{f.label}</dt>
                    <dd className="font-mono tabular-nums">
                      {formatAnswer(f, solution.answers[f.key])}
                    </dd>
                  </div>
                ))}
              </dl>
              <CodeEditor
                value={solution.sql}
                readOnly
                dark={dark}
                minHeight={120}
                ariaLabel="Эталонный запрос"
              />
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Эталонный запрос — один из возможных. Засчитывается любой способ расчёта, если число
                попало в допуск.
              </p>
            </Card>
          )}
        </div>

        <div className="min-w-0">
          {draft && (
            <SqlConsole
              dataset={task.dataset}
              tables={task.tables}
              value={draft.sql}
              onChange={onSql}
              emptyText="Нажми значок таблицы в схеме, чтобы посмотреть первые 20 строк, или напиши запрос и нажми «Запустить»."
            />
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
        Эталон откроется сразу, но баллы за задачу не начислятся, даже если потом ответ сойдётся.
        Без подтверждения эталон открывается после {FREE_REVEAL_AFTER} неудачных проверок (сейчас:{' '}
        {progress?.failedChecks ?? 0}).
      </Modal>
    </div>
  );
}
