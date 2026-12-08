import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  IconArrowLeft,
  IconBulb,
  IconCheck,
  IconEye,
  IconRefresh,
  IconX,
} from '../../components/icons';
import { Markdown } from '../../components/Markdown';
import { Button, Card, LevelBadge, Modal, Spinner, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import { addAttempt, updateProgress, type TaskProgress } from '../../lib/progress/db';
import { randomSeed } from '../../lib/stats/random';
import { COMPANY_LABEL } from '../sql/types';
import {
  checkField,
  formatValue,
  generateVariant,
  renderText,
  solveVariant,
  toleranceLabel,
  variantScore,
  type FieldResult,
} from './engine';
import { loadSolution, PROB_TEMPLATES, TEMPLATE_BY_ID } from './templates';
import { PROB_POINTS, TOPIC_LABEL, type ProbSolution, type ProbTemplate } from './types';

// ------------------------------------------------------------------ зерно варианта

/**
 * Числа меняются при каждом открытии задачи. Исключение — перезагрузка вкладки
 * (или возврат к выгруженной вкладке на телефоне): тогда вариант восстанавливается.
 */
const SESSION_KEY = 'at.prob.variant';
let restored: { id: string; seed: number } | null | undefined;

function restoredAfterReload(): { id: string; seed: number } | null {
  if (restored !== undefined) return restored;
  restored = null;
  try {
    const nav = performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined;
    if (nav && (nav.type === 'reload' || nav.type === 'back_forward')) {
      const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as {
        id?: unknown;
        seed?: unknown;
      } | null;
      if (typeof saved?.id === 'string' && Number.isInteger(saved.seed)) {
        restored = { id: saved.id, seed: saved.seed as number };
      }
    }
  } catch {
    /* нет sessionStorage — просто новый вариант */
  }
  return restored;
}

function initialSeed(id: string): number {
  const r = restoredAfterReload();
  return r && r.id === id ? r.seed : randomSeed();
}

function rememberSeed(id: string, seed: number) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id, seed }));
  } catch {
    /* приватный режим */
  }
}

// ------------------------------------------------------------------ состояние варианта

interface VariantState {
  attempts: number;
  wrong: number;
  hint: boolean;
  stepsShown: boolean;
  solved: boolean;
  /** Баллы, начисленные за этот вариант (null — ещё не решён). */
  score: number | null;
}

const freshState = (): VariantState => ({
  attempts: 0,
  wrong: 0,
  hint: false,
  stepsShown: false,
  solved: false,
  score: null,
});

type CheckView =
  { kind: 'numeric'; ok: boolean; fields: FieldResult[] } | { kind: 'choice'; ok: boolean };

// ------------------------------------------------------------------ страница

export default function ProbTaskPage() {
  const { id } = useParams();
  const tpl = id ? TEMPLATE_BY_ID.get(id.toUpperCase()) : undefined;
  if (!tpl) {
    return (
      <div className="mx-auto max-w-xl text-center">
        <p className="text-lg">Задача не найдена.</p>
        <Link
          to="/probability"
          className="mt-3 inline-block text-indigo-600 underline dark:text-indigo-400"
        >
          К списку задач
        </Link>
      </div>
    );
  }
  return <TaskView key={tpl.id} tpl={tpl} />;
}

function TaskView({ tpl }: { tpl: ProbTemplate }) {
  const maxScore = PROB_POINTS[tpl.level];
  const [sol, setSol] = useState<ProbSolution | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [seed, setSeed] = useState(() => initialSeed(tpl.id));
  const [vs, setVs] = useState<VariantState>(freshState);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [check, setCheck] = useState<CheckView | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [progress, setProgress] = useState<TaskProgress | null>(null);
  const [confirmSteps, setConfirmSteps] = useState(false);
  const [busy, setBusy] = useState(false);
  const openedAt = useRef(Date.now());
  const lastMark = useRef(Date.now());
  const stepsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    restored = null; // восстановление после перезагрузки — только для первой открытой задачи
  }, []);

  useEffect(() => {
    let alive = true;
    loadSolution(tpl).then(
      (s) => alive && setSol(s),
      (e: unknown) => alive && setLoadError(e instanceof Error ? e.message : String(e)),
    );
    void updateProgress('probability', tpl.id, maxScore, (p) => p, { silent: true }).then(
      (p) => alive && setProgress(p),
    );
    return () => {
      alive = false;
    };
  }, [tpl, maxScore]);

  useEffect(() => rememberSeed(tpl.id, seed), [tpl.id, seed]);

  const variant = useMemo(() => (sol ? generateVariant(tpl, seed, sol) : null), [tpl, seed, sol]);
  const env = useMemo(
    () => (sol && variant ? solveVariant(sol, variant.params) : null),
    [sol, variant],
  );

  const idx = PROB_TEMPLATES.findIndex((t) => t.id === tpl.id);
  const prev = PROB_TEMPLATES[idx - 1];
  const next = PROB_TEMPLATES[idx + 1];
  const solvedEver = progress?.status === 'solved';
  const potential = variantScore(tpl.level, vs);

  const newVariant = () => {
    setSeed(randomSeed());
    setVs(freshState());
    setInputs({});
    setSelected([]);
    setCheck(null);
    setInputError(null);
    openedAt.current = Date.now();
  };

  const doCheck = async () => {
    if (!sol || !variant || !env || vs.solved || busy) return;
    let ok: boolean;
    let view: CheckView;
    if (tpl.kind === 'numeric') {
      const fields = tpl.answers.map((f) => checkField(f, inputs[f.key] ?? '', env[f.key]));
      const bad = fields.find((r) => r.error);
      if (bad) {
        const f = tpl.answers.find((a) => a.key === bad.key);
        setInputError(`${f?.label}: ${bad.error}`);
        return;
      }
      ok = fields.every((r) => r.ok);
      view = { kind: 'numeric', ok, fields };
    } else {
      if (selected.length === 0) {
        setInputError('Отметь хотя бы один вариант');
        return;
      }
      const shown = variant.options ?? [];
      const right = shown.filter((i) => sol.options?.[i]?.correct);
      ok = right.length === selected.length && right.every((i) => selected.includes(i));
      view = { kind: 'choice', ok };
    }
    setInputError(null);
    setCheck(view);
    setBusy(true);
    const now = Date.now();
    const gained = ok ? variantScore(tpl.level, vs) : 0;
    setVs((s) => ({
      ...s,
      attempts: s.attempts + 1,
      wrong: s.wrong + (ok ? 0 : 1),
      solved: ok,
      score: ok ? gained : null,
    }));
    try {
      await addAttempt({
        module: 'probability',
        taskId: tpl.id,
        ts: now,
        correct: ok,
        elapsedMs: now - openedAt.current,
        level: tpl.level,
        tags: [tpl.topic],
      });
      const solvedNow = ok && !vs.stepsShown;
      const p = await updateProgress('probability', tpl.id, maxScore, (p) => ({
        ...p,
        checks: p.checks + 1,
        failedChecks: p.failedChecks + (ok ? 0 : 1),
        score: Math.max(p.score, gained),
        status: p.status === 'solved' || solvedNow ? 'solved' : 'started',
        solvedAt: p.solvedAt ?? (solvedNow ? now : undefined),
        timeSpentMs:
          p.status === 'solved' ? p.timeSpentMs : p.timeSpentMs + (now - lastMark.current),
      }));
      lastMark.current = now;
      setProgress(p);
    } finally {
      setBusy(false);
    }
  };

  const takeHint = async () => {
    if (vs.hint) return;
    setVs((s) => ({ ...s, hint: true }));
    const p = await updateProgress('probability', tpl.id, maxScore, (p) => ({
      ...p,
      hintsUsed: p.hintsUsed + 1,
    }));
    setProgress(p);
  };

  const showSteps = async () => {
    setConfirmSteps(false);
    setVs((s) => ({ ...s, stepsShown: true }));
    const p = await updateProgress('probability', tpl.id, maxScore, (p) => ({
      ...p,
      revealed: true,
      revealedBeforeSolve: p.revealedBeforeSolve || p.status !== 'solved',
    }));
    setProgress(p);
    requestAnimationFrame(() => stepsRef.current?.scrollIntoView({ behavior: 'smooth' }));
  };

  const askSteps = () => (vs.solved ? void showSteps() : setConfirmSteps(true));

  const linkCls =
    'rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800';

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/probability"
          className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400"
        >
          <IconArrowLeft size={16} /> Все задачи
        </Link>
        <div className="ml-auto flex items-center gap-1">
          {prev && (
            <Link to={`/probability/${prev.id}`} className={linkCls} title={prev.title}>
              ← {prev.id}
            </Link>
          )}
          {next && (
            <Link to={`/probability/${next.id}`} className={linkCls} title={next.title}>
              {next.id} →
            </Link>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <LevelBadge level={tpl.level} />
        <span className="font-mono text-sm text-slate-500">{tpl.id}</span>
        <h1 className="text-xl font-semibold md:text-2xl">{tpl.title}</h1>
        {solvedEver && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
            <IconCheck size={13} /> Решено · {progress?.score}/{maxScore} б.
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <span>{TOPIC_LABEL[tpl.topic]}</span>
        <span>·</span>
        <span>{COMPANY_LABEL[tpl.source_company]}</span>
        <span>·</span>
        {tpl.tags.map((t) => (
          <Tag key={t}>{t}</Tag>
        ))}
      </div>

      {loadError && (
        <Card className="mt-5 border-rose-200 text-sm text-rose-800 dark:border-rose-900 dark:text-rose-200">
          Не удалось загрузить задачу: {loadError}
        </Card>
      )}

      {!loadError && (!sol || !variant || !env) && (
        <div className="mt-10 flex justify-center">
          <Spinner className="text-slate-400" />
        </div>
      )}

      {sol && variant && env && (
        <div className="mt-5 space-y-4">
          <Card>
            <Markdown>{renderText(tpl.question, env)}</Markdown>
          </Card>

          {vs.hint && tpl.hint && (
            <Card>
              <h2 className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold">
                <IconBulb size={16} className="text-amber-500" /> Подсказка
              </h2>
              <Markdown>{renderText(tpl.hint, env)}</Markdown>
            </Card>
          )}

          <Card>
            {tpl.kind === 'numeric' ? (
              <div className="space-y-3">
                {tpl.answers.map((f) => {
                  const res =
                    check?.kind === 'numeric'
                      ? check.fields.find((r) => r.key === f.key)
                      : undefined;
                  return (
                    <div key={f.key}>
                      <label
                        htmlFor={`ans-${f.key}`}
                        className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                      >
                        {f.label}
                      </label>
                      <div className="mt-1 flex items-center gap-2">
                        <input
                          id={`ans-${f.key}`}
                          inputMode="decimal"
                          autoComplete="off"
                          spellCheck={false}
                          value={inputs[f.key] ?? ''}
                          disabled={vs.solved}
                          onChange={(e) => setInputs((s) => ({ ...s, [f.key]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void doCheck();
                          }}
                          className={cx(
                            'w-44 rounded-lg border bg-white px-3 py-2 font-mono text-sm tabular-nums outline-none focus:ring-2 focus:ring-indigo-500/40 dark:bg-slate-900',
                            res && !vs.solved
                              ? res.ok
                                ? 'border-emerald-400 dark:border-emerald-700'
                                : 'border-rose-400 dark:border-rose-700'
                              : 'border-slate-300 dark:border-slate-700',
                          )}
                          placeholder={
                            f.kind === 'prob'
                              ? '0,25 или 25%'
                              : f.kind === 'int'
                                ? 'целое'
                                : 'число'
                          }
                        />
                        {f.unit && <span className="text-sm text-slate-500">{f.unit}</span>}
                        {res && (
                          <span
                            className={
                              res.ok
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                            aria-label={res.ok ? 'верно' : 'неверно'}
                          >
                            {res.ok ? <IconCheck size={18} /> : <IconX size={18} />}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {toleranceLabel(f)}
                        {res?.percentHint &&
                          ' · похоже, это проценты: введи долю (0,25) или со знаком % (25%)'}
                        {res?.near && ' · близко — проверь округление промежуточных шагов'}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <fieldset>
                <legend className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {tpl.choice.multi ? 'Отметь все подходящие варианты' : 'Выбери один вариант'}
                </legend>
                <ul className="mt-2 space-y-2">
                  {(variant.options ?? []).map((i) => {
                    const o = sol.options![i];
                    const checked = selected.includes(i);
                    const reveal = vs.stepsShown;
                    return (
                      <li key={i}>
                        <label
                          className={cx(
                            'flex cursor-pointer gap-3 rounded-lg border px-3 py-2.5 text-sm',
                            reveal
                              ? o.correct
                                ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/30'
                                : 'border-slate-200 dark:border-slate-800'
                              : checked
                                ? 'border-indigo-300 bg-indigo-50/50 dark:border-indigo-700 dark:bg-indigo-950/30'
                                : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50',
                          )}
                        >
                          <input
                            type={tpl.choice.multi ? 'checkbox' : 'radio'}
                            name={`opt-${tpl.id}`}
                            className="mt-0.5 accent-indigo-600"
                            checked={checked}
                            disabled={vs.solved || reveal}
                            onChange={() =>
                              setSelected((s) =>
                                tpl.choice.multi
                                  ? s.includes(i)
                                    ? s.filter((x) => x !== i)
                                    : [...s, i]
                                  : [i],
                              )
                            }
                          />
                          <span className="min-w-0 flex-1">
                            <span>{renderText(o.text, env)}</span>
                            {reveal && (
                              <span className="mt-1 block text-xs text-slate-600 dark:text-slate-400">
                                <b
                                  className={
                                    o.correct ? 'text-emerald-700 dark:text-emerald-400' : ''
                                  }
                                >
                                  {o.correct ? 'Отметить. ' : 'Не отмечать. '}
                                </b>
                                {renderText(o.why, env)}
                              </span>
                            )}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            )}

            {inputError && (
              <p className="mt-3 text-sm text-rose-700 dark:text-rose-300">{inputError}</p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button variant="success" onClick={() => void doCheck()} disabled={vs.solved || busy}>
                <IconCheck size={16} /> Проверить
              </Button>
              {tpl.hint && (
                <Button
                  variant="ghost"
                  onClick={() => void takeHint()}
                  disabled={vs.hint || vs.solved}
                  title={vs.solved ? undefined : 'Подсказка снижает баллы за вариант на 20%'}
                >
                  <IconBulb size={16} /> Подсказка{!vs.hint && !vs.solved && ' · −20%'}
                </Button>
              )}
              <Button
                variant="ghost"
                onClick={askSteps}
                disabled={vs.attempts === 0 || vs.stepsShown}
                title={vs.attempts === 0 ? 'Разбор открывается после первой попытки' : undefined}
              >
                <IconEye size={16} /> {vs.stepsShown ? 'Разбор открыт' : 'Разбор'}
              </Button>
              <Button
                variant={vs.solved || vs.stepsShown ? 'primary' : 'secondary'}
                onClick={newVariant}
              >
                <IconRefresh size={16} /> Новые числа
              </Button>
              {!vs.solved && (
                <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">
                  {vs.stepsShown
                    ? 'вариант без баллов — разбор открыт'
                    : `за вариант: до ${potential} б.`}
                </span>
              )}
            </div>

            {check && (
              <CheckBanner check={check} vs={vs} maxScore={maxScore} best={progress?.score ?? 0} />
            )}
          </Card>

          {vs.stepsShown && (
            <div ref={stepsRef}>
              <Card>
                <h2 className="mb-2 text-sm font-semibold">Разбор</h2>
                <Markdown>{renderText(sol.steps, env)}</Markdown>
                {tpl.kind === 'numeric' && (
                  <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800/60">
                    {tpl.answers.map((f) => (
                      <div key={f.key}>
                        <span className="text-slate-500 dark:text-slate-400">{f.label}: </span>
                        <b className="font-mono tabular-nums">{formatValue(env[f.key])}</b>
                        {f.unit && ` ${f.unit}`}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}
        </div>
      )}

      <Modal
        open={confirmSteps}
        title="Открыть разбор?"
        onClose={() => setConfirmSteps(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmSteps(false)}>
              Ещё попробую
            </Button>
            <Button variant="primary" onClick={() => void showSteps()}>
              Показать разбор
            </Button>
          </>
        }
      >
        За этот вариант баллы не начислятся. После разбора нажми «Новые числа» и реши задачу
        самостоятельно — так она засчитается.
      </Modal>
    </div>
  );
}

function CheckBanner({
  check,
  vs,
  maxScore,
  best,
}: {
  check: CheckView;
  vs: VariantState;
  maxScore: number;
  best: number;
}) {
  if (check.ok) {
    return (
      <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
        <p className="font-medium">
          Верно!{' '}
          {vs.score && vs.score > 0
            ? `За вариант ${vs.score} из ${maxScore} б.`
            : 'Разбор уже был открыт, поэтому вариант без баллов.'}
          {best > (vs.score ?? 0) && ` Лучший результат по задаче — ${best} б.`}
        </p>
        <p className="mt-1 text-emerald-800/80 dark:text-emerald-300/80">
          {vs.score && vs.score > 0
            ? 'Посмотри разбор или закрепи на новых числах.'
            : 'Нажми «Новые числа» и реши вариант без разбора.'}
        </p>
      </div>
    );
  }
  return (
    <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
      <p className="font-medium">
        {check.kind === 'choice'
          ? 'Пока неверно: отмечены не все нужные варианты или есть лишние.'
          : 'Пока неверно — поля с ошибкой отмечены.'}
      </p>
      <p className="mt-1 text-rose-800/80 dark:text-rose-300/80">
        {vs.stepsShown
          ? 'Сверься с разбором.'
          : `Попробуй ещё раз${vs.hint ? '' : ' или возьми подсказку'}. Разбор теперь доступен — но за вариант с разбором баллы не начисляются.`}
      </p>
    </div>
  );
}
