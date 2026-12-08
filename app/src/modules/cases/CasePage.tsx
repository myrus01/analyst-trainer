import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ClaudeGradePanel, VerdictNote } from '../../components/ClaudeGrade';
import { CodeEditor } from '../../components/CodeEditor';
import { IconArrowLeft, IconCheck, IconRefresh, IconX } from '../../components/icons';
import { Markdown } from '../../components/Markdown';
import { SqlConsole } from '../../components/SqlConsole';
import { Button, Card, Modal, Spinner } from '../../components/ui';
import type { CaseAiGrade } from '../../lib/claude/caseGrade';
import { cx } from '../../lib/cx';
import { plural } from '../../lib/format';
import { addAttempt, updateProgress, type TaskProgress } from '../../lib/progress/db';
import { useIsDark } from '../../lib/settings';
import { DATASETS } from '../../lib/sql/setup';
import { Timer } from '../sql/Timer';
import { COMPANY_LABEL } from '../sql/types';
import { caseGradeInput } from './aiInput';
import { CASE_BY_ID, CASES, loadCaseSolution } from './content';
import { blankDraft, draftScore, filledSections, parseCaseDraft, type CaseDraft } from './draft';
import {
  CASE_MAX_SCORE,
  countMatches,
  DATA_POINTS,
  dataPoints,
  fieldMatches,
  normalizeField,
} from './grading';
import {
  CASE_SECTIONS,
  KIND_LABEL,
  type Case,
  type CaseField,
  type CaseSectionKey,
  type CaseSolution,
} from './types';

type Msg = { kind: 'ok' | 'bad' | 'info'; text: string };

const MSG_STYLE: Record<Msg['kind'], string> = {
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200',
  bad: 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200',
  info: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200',
};

function Note({ msg }: { msg: Msg }) {
  return (
    <div className={cx('rounded-lg border p-3 text-sm', MSG_STYLE[msg.kind])} role="status">
      {msg.text}
    </div>
  );
}

/** `код` внутри пункта рубрики — без полного Markdown. */
function InlineCode({ text }: { text: string }) {
  const parts = text.split('`');
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <code
            key={i}
            className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.88em] dark:bg-slate-800"
          >
            {p}
          </code>
        ) : (
          p
        ),
      )}
    </>
  );
}

const INPUT =
  'w-44 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm disabled:opacity-70 dark:border-slate-700 dark:bg-slate-950';

function FieldInput(props: {
  f: CaseField;
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
  min?: string;
  max?: string;
}) {
  const { f, value, disabled, onChange, min, max } = props;
  if (f.type === 'select') {
    return (
      <select
        className={INPUT}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">— выбрать —</option>
        {f.options?.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  }
  const month = f.type === 'month';
  return (
    <input
      type={f.type}
      className={INPUT}
      value={value}
      min={month ? min?.slice(0, 7) : min}
      max={month ? max?.slice(0, 7) : max}
      placeholder={month ? 'ГГГГ-ММ' : 'ГГГГ-ММ-ДД'}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function SectionTitle({ n, children }: { n: number; children: ReactNode }) {
  return (
    <span className="flex items-start gap-2 text-sm font-medium">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
        {n}
      </span>
      {children}
    </span>
  );
}

export default function CasePage() {
  const { id } = useParams();
  const c = id ? CASE_BY_ID.get(id.toUpperCase()) : undefined;
  if (!c) {
    return (
      <div className="mx-auto max-w-xl text-center">
        <p className="text-lg">Кейс не найден.</p>
        <Link
          to="/cases"
          className="mt-3 inline-block text-indigo-600 underline dark:text-indigo-400"
        >
          Ко всем кейсам
        </Link>
      </div>
    );
  }
  return <CaseView key={c.id} c={c} />;
}

function CaseView({ c }: { c: Case }) {
  const dark = useIsDark();
  const openedAt = useRef(Date.now());
  const loaded = useRef(false);
  const existed = useRef(false);
  const draftRef = useRef<CaseDraft>(blankDraft(c));
  const dirty = useRef(false);
  const saveTimer = useRef<number | undefined>(undefined);

  const [progress, setProgress] = useState<TaskProgress>();
  const [draft, setDraft] = useState<CaseDraft | null>(null);
  const [solution, setSolution] = useState<CaseSolution | null>(null);
  const [dataMsg, setDataMsg] = useState<Msg | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [restartOpen, setRestartOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const idx = CASES.findIndex((x) => x.id === c.id);
  const prev = CASES[idx - 1];
  const next = CASES[idx + 1];
  const [minDate, maxDate] = DATASETS[c.dataset].period.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
  const fields = c.fields ?? [];

  useEffect(() => {
    let alive = true;
    void (async () => {
      const p = await updateProgress('cases', c.id, CASE_MAX_SCORE, (x) => x, { silent: true });
      if (!alive) return;
      const d = parseCaseDraft(p.draft, c);
      draftRef.current = d;
      existed.current = Boolean(p.draft);
      loaded.current = true;
      openedAt.current = Date.now();
      setProgress(p);
      setDraft(d);
      if (d.submittedAt !== undefined) {
        try {
          const sol = await loadCaseSolution(c);
          if (alive) setSolution(sol);
        } catch (e) {
          if (alive) setError(`Не удалось открыть разбор: ${(e as Error).message}`);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [c]);

  // при уходе со страницы: дописать черновик и время работы над прохождением
  useEffect(() => {
    return () => {
      if (saveTimer.current !== undefined) window.clearTimeout(saveTimer.current);
      saveTimer.current = undefined;
      if (!loaded.current) return;
      const d = draftRef.current;
      const session = Date.now() - openedAt.current;
      if (!dirty.current && !existed.current && session < 10_000) return;
      const live = d.submittedAt === undefined;
      const raw = JSON.stringify(live ? { ...d, elapsedMs: d.elapsedMs + session } : d);
      void updateProgress(
        'cases',
        c.id,
        CASE_MAX_SCORE,
        (p) => ({
          ...p,
          draft: raw,
          timeSpentMs: live && d.round === 1 ? p.timeSpentMs + session : p.timeSpentMs,
        }),
        { silent: true },
      );
    };
  }, [c.id]);

  /** Черновик при наборе текста: сохраняется с задержкой. */
  const save = useCallback(
    (d: CaseDraft) => {
      draftRef.current = d;
      dirty.current = true;
      setDraft(d);
      if (saveTimer.current !== undefined) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = undefined;
        dirty.current = false;
        existed.current = true;
        const raw = JSON.stringify(draftRef.current);
        void updateProgress('cases', c.id, CASE_MAX_SCORE, (p) => ({ ...p, draft: raw }), {
          silent: true,
        });
      }, 500);
    },
    [c.id],
  );

  /** Черновик вместе с прогрессом — сразу (проверка данных, отправка, рубрика). */
  const commit = useCallback(
    async (d: CaseDraft, fn?: (p: TaskProgress) => TaskProgress) => {
      if (saveTimer.current !== undefined) window.clearTimeout(saveTimer.current);
      saveTimer.current = undefined;
      dirty.current = false;
      existed.current = true;
      draftRef.current = d;
      setDraft(d);
      const raw = JSON.stringify(d);
      const p = await updateProgress('cases', c.id, CASE_MAX_SCORE, (x) => ({
        ...(fn ? fn({ ...x }) : x),
        draft: raw,
      }));
      setProgress(p);
      return p;
    },
    [c.id],
  );

  const onSql = useCallback((sql: string) => save({ ...draftRef.current, sql }), [save]);

  const setSection = (k: CaseSectionKey, v: string) => {
    const d = draftRef.current;
    if (d.submittedAt !== undefined) return;
    save({ ...d, sections: { ...d.sections, [k]: v } });
  };

  const setField = (k: string, v: string) => {
    const d = draftRef.current;
    if (d.submittedAt !== undefined || d.dataSolved) return;
    setDataMsg(null);
    save({ ...d, data: { ...d.data, [k]: v } });
  };

  const checkData = async () => {
    const d = draftRef.current;
    if (busy || d.submittedAt !== undefined || d.dataSolved || fields.length === 0) return;
    if (fields.some((f) => !(d.data[f.key] ?? '').trim())) {
      setDataMsg({ kind: 'info', text: 'Заполни все поля задания.' });
      return;
    }
    const bad = fields.find((f) => normalizeField(f, d.data[f.key] ?? '') === null);
    if (bad) {
      setDataMsg({
        kind: 'info',
        text:
          bad.type === 'month'
            ? `«${bad.label}»: нужен месяц в формате ГГГГ-ММ.`
            : bad.type === 'date'
              ? `«${bad.label}»: нужна дата в формате ГГГГ-ММ-ДД.`
              : `«${bad.label}»: выбери значение из списка.`,
      });
      return;
    }
    setBusy(true);
    try {
      const sol = await loadCaseSolution(c);
      const k = countMatches(fields, d.data, sol.data?.answers ?? {});
      const ok = k === fields.length;
      const now = Date.now();
      await addAttempt({
        module: 'cases',
        taskId: c.id,
        ts: now,
        correct: ok,
        elapsedMs: d.elapsedMs + (now - openedAt.current),
        tags: ['data'],
      });
      const cur = draftRef.current;
      const nd: CaseDraft = {
        ...cur,
        dataSolved: ok,
        dataFails: ok ? cur.dataFails : cur.dataFails + 1,
      };
      await commit(nd, (x) => ({
        ...x,
        checks: x.checks + 1,
        failedChecks: x.failedChecks + (ok ? 0 : 1),
      }));
      const first = nd.round === 1;
      setDataMsg(
        ok
          ? {
              kind: 'ok',
              text: first
                ? `Всё сходится: сегмент и даты найдены. За задание на данных — ${dataPoints(true, nd.dataFails)} из ${DATA_POINTS} баллов, они войдут в балл после отправки ответа.`
                : 'Всё сходится: сегмент и даты найдены.',
            }
          : {
              kind: 'bad',
              text:
                `Совпало ${k} из ${fields.length}. Сверь определения в задании: что считается сегментом, как считается метрика, границы дат.` +
                (first
                  ? ` Если следующая проверка сойдётся — ${dataPoints(true, nd.dataFails)} из ${DATA_POINTS} баллов за данные.`
                  : ''),
            },
      );
    } catch (e) {
      setDataMsg({ kind: 'info', text: `Не удалось проверить: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setSubmitOpen(false);
    if (busy || draftRef.current.submittedAt !== undefined) return;
    setBusy(true);
    try {
      const sol = await loadCaseSolution(c);
      const now = Date.now();
      const d = draftRef.current;
      const session = now - openedAt.current;
      openedAt.current = now;
      const nd: CaseDraft = {
        ...d,
        submittedAt: now,
        elapsedMs: d.elapsedMs + session,
        ticked: [],
      };
      const first = d.round === 1;
      await addAttempt({
        module: 'cases',
        taskId: c.id,
        ts: now,
        correct: true,
        elapsedMs: nd.elapsedMs,
        tags: ['submit'],
      });
      await commit(nd, (x) =>
        first
          ? {
              ...x,
              status: 'solved',
              solvedAt: now,
              revealed: true,
              score: draftScore(c, nd, sol.rubric.length),
              timeSpentMs: x.timeSpentMs + session,
            }
          : { ...x, revealed: true },
      );
      setSolution(sol);
      setDataMsg(null);
    } catch (e) {
      setError(`Не удалось открыть разбор: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const toggleTick = (i: number) => {
    const d = draftRef.current;
    if (d.submittedAt === undefined || !solution) return;
    const ticked = d.ticked.includes(i)
      ? d.ticked.filter((x) => x !== i)
      : [...d.ticked, i].sort((a, b) => a - b);
    const nd = { ...d, ticked };
    void commit(nd, (x) =>
      nd.round === 1 ? { ...x, score: draftScore(c, nd, solution.rubric.length) } : x,
    );
  };

  /** Оценка Claude пишется прямо в прогресс: запрос может закончиться уже после ухода со страницы. */
  const persistAi = (submittedAt: number) => async (g: CaseAiGrade) => {
    await updateProgress(
      'cases',
      c.id,
      CASE_MAX_SCORE,
      (p) => {
        const d = parseCaseDraft(p.draft, c);
        return d.submittedAt === submittedAt ? { ...p, draft: JSON.stringify({ ...d, ai: g }) } : p;
      },
      { silent: true },
    );
  };

  /** Оценка пришла, пока страница открыта, — в локальный черновик (в прогрессе она уже есть). */
  const onAiResult = (submittedAt: number) => (g: CaseAiGrade) => {
    const d = draftRef.current;
    if (d.submittedAt !== submittedAt) return;
    const nd = { ...d, ai: g };
    draftRef.current = nd;
    setDraft(nd);
  };

  const acceptAi = (items: number[]) => {
    const d = draftRef.current;
    if (d.submittedAt === undefined || !solution) return;
    const nd = { ...d, ticked: items.filter((i) => i < solution.rubric.length) };
    void commit(nd, (x) =>
      nd.round === 1 ? { ...x, score: draftScore(c, nd, solution.rubric.length) } : x,
    );
  };

  const restart = () => {
    setRestartOpen(false);
    const d = draftRef.current;
    openedAt.current = Date.now();
    setDataMsg(null);
    void commit(blankDraft(c, d.round + 1, d.sql));
  };

  const submitted = draft?.submittedAt !== undefined;
  const round = draft?.round ?? 1;
  const filled = draft ? filledSections(draft) : 0;
  const total = solution?.rubric.length ?? 0;
  const tickedCount = draft ? draft.ticked.filter((i) => i < total).length : 0;
  const roundScore = draft && solution ? draftScore(c, draft, total) : 0;
  const solved = progress?.status === 'solved';
  const dataLocked = !draft || submitted || draft.dataSolved;

  return (
    <div className="mx-auto max-w-[1440px]">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/cases"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <IconArrowLeft size={16} /> Кейсы
        </Link>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {draft && (
            <Timer
              startedAt={(draft.submittedAt ?? openedAt.current) - draft.elapsedMs}
              limitMs={c.minutes * 60_000}
              stoppedAt={draft.submittedAt}
              doneLabel="ответ за"
            />
          )}
          {prev && (
            <Link
              to={`/cases/${prev.id}`}
              className="rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              title={prev.title}
            >
              ← {prev.id}
            </Link>
          )}
          {next && (
            <Link
              to={`/cases/${next.id}`}
              className="rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              title={next.title}
            >
              {next.id} →
            </Link>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="font-mono text-sm text-slate-500">{c.id}</span>
        <h1 className="text-xl font-semibold md:text-2xl">{c.title}</h1>
        {solved && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
            <IconCheck size={13} /> Разобрано · {progress?.score}/{CASE_MAX_SCORE}
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <span>{COMPANY_LABEL[c.source_company]}</span>
        <span>·</span>
        <span>{KIND_LABEL[c.kind]}</span>
        <span>·</span>
        <span>
          {c.minutes} {plural(c.minutes, 'минута', 'минуты', 'минут')}
        </span>
        {round > 1 && (
          <>
            <span>·</span>
            <span>прохождение {round}</span>
          </>
        )}
      </div>

      {error && (
        <div className="mt-4">
          <Note msg={{ kind: 'bad', text: error }} />
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <Card>
            <h2 className="mb-2 text-sm font-semibold">Ситуация</h2>
            <Markdown>{c.situation}</Markdown>
          </Card>

          {c.kind === 'data' && (
            <Card>
              <h2 className="text-sm font-semibold">Задание на данных</h2>
              <div className="mt-2">
                <Markdown>{c.data_task ?? ''}</Markdown>
              </div>
              <form
                className="mt-3 space-y-2.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void checkData();
                }}
              >
                {fields.map((f) => (
                  <label key={f.key} className="flex flex-wrap items-center gap-2">
                    <span className="w-56 shrink-0 text-sm font-medium">{f.label}</span>
                    <FieldInput
                      f={f}
                      value={draft?.data[f.key] ?? ''}
                      disabled={dataLocked}
                      onChange={(v) => setField(f.key, v)}
                      min={minDate}
                      max={maxDate}
                    />
                    {f.type === 'date' && (f.tol_days ?? 0) > 0 && (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        ± {f.tol_days} {plural(f.tol_days ?? 0, 'день', 'дня', 'дней')}
                      </span>
                    )}
                  </label>
                ))}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={busy || !progress || dataLocked}
                  >
                    {busy ? <Spinner /> : <IconCheck size={16} />} Проверить
                  </Button>
                  {draft?.dataSolved && (
                    <span className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-300">
                      <IconCheck size={15} /> найдено
                    </span>
                  )}
                  {draft && !draft.dataSolved && draft.dataFails > 0 && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      неудачных проверок: {draft.dataFails}
                    </span>
                  )}
                </div>
                {dataMsg && <Note msg={dataMsg} />}
                {submitted && !draft?.dataSolved && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ответ отправлен — правильные сегмент и даты в разборе ниже.
                  </p>
                )}
              </form>
            </Card>
          )}

          <Card>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold">Ответ</h2>
              <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {submitted ? 'отправлен' : `заполнено ${filled} из ${CASE_SECTIONS.length}`}
              </span>
            </div>
            {!draft ? (
              <div className="flex justify-center py-6">
                <Spinner className="text-slate-400" />
              </div>
            ) : (
              <>
                <ol className="mt-3 space-y-4">
                  {CASE_SECTIONS.map((s, i) => (
                    <li key={s.key}>
                      {submitted ? (
                        <>
                          <SectionTitle n={i + 1}>{s.title}</SectionTitle>
                          <div className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap dark:bg-slate-800/60">
                            {draft.sections[s.key].trim() || (
                              <span className="text-slate-400 dark:text-slate-500">— пусто —</span>
                            )}
                          </div>
                        </>
                      ) : (
                        <label className="block">
                          <SectionTitle n={i + 1}>{s.title}</SectionTitle>
                          <textarea
                            value={draft.sections[s.key]}
                            onChange={(e) => setSection(s.key, e.target.value)}
                            placeholder={c.section_hints?.[s.key] ?? s.hint}
                            rows={3}
                            className="mt-1.5 block field-sizing-content min-h-[4.75rem] w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm leading-relaxed placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:placeholder:text-slate-500"
                          />
                        </label>
                      )}
                    </li>
                  ))}
                </ol>
                {!submitted && (
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <Button
                      variant="success"
                      onClick={() => setSubmitOpen(true)}
                      disabled={busy || !progress}
                    >
                      {busy ? <Spinner /> : <IconCheck size={16} />} Отправить ответ
                    </Button>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Черновик сохраняется автоматически. После отправки откроются рубрика и разбор.
                    </span>
                  </div>
                )}
              </>
            )}
          </Card>

          {submitted && draft && solution && (
            <Card>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold">Самопроверка</h2>
                <span className="text-sm text-slate-600 tabular-nums dark:text-slate-300">
                  отмечено {tickedCount} из {total} ·{' '}
                  <b className="text-slate-900 dark:text-slate-100">{roundScore}</b>/
                  {CASE_MAX_SCORE}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Отметь пункты, которые действительно есть в ответе выше — по смыслу, а не по словам.
                {c.kind === 'data' &&
                  ` За задание на данных: ${dataPoints(draft.dataSolved, draft.dataFails)} из ${DATA_POINTS}, рубрика даёт ещё до ${CASE_MAX_SCORE - DATA_POINTS}.`}
              </p>
              <ul className="mt-3 space-y-1">
                {solution.rubric.map((r, i) => {
                  const on = draft.ticked.includes(i);
                  return (
                    <li key={i}>
                      <label
                        className={cx(
                          'flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm leading-relaxed transition-colors',
                          on
                            ? 'bg-emerald-50 dark:bg-emerald-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => toggleTick(i)}
                          className="mt-1 shrink-0 accent-emerald-600"
                        />
                        <span className="min-w-0 flex-1">
                          <InlineCode text={r} />
                          <VerdictNote grade={draft.ai} index={i} />
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {draft.submittedAt !== undefined && (
                <ClaudeGradePanel
                  key={`cases:${c.id}:${draft.submittedAt}`}
                  jobKey={`cases:${c.id}:${draft.submittedAt}`}
                  grade={draft.ai}
                  ticked={draft.ticked}
                  build={async () =>
                    caseGradeInput(c, draftRef.current.sections, await loadCaseSolution(c))
                  }
                  persist={persistAi(draft.submittedAt)}
                  onResult={onAiResult(draft.submittedAt)}
                  onAccept={acceptAi}
                />
              )}
              {round > 1 && (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  Прохождение {round} — тренировочное: балл за кейс не меняется, засчитано первое (
                  {progress?.score ?? 0}/{CASE_MAX_SCORE}).
                </p>
              )}
              <div className="mt-3">
                <Button variant="ghost" onClick={() => setRestartOpen(true)}>
                  <IconRefresh size={16} /> Пройти заново
                </Button>
              </div>
            </Card>
          )}

          {submitted && draft && solution && (
            <Card>
              <h2 className="text-sm font-semibold">Эталонный разбор</h2>
              {c.kind === 'data' && solution.data && (
                <div className="mt-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                  <h3 className="text-sm font-semibold">Задание на данных</h3>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-1 pr-3 font-medium">Поле</th>
                          <th className="py-1 pr-3 font-medium">Эталон</th>
                          <th className="py-1 font-medium">Ответ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {fields.map((f) => {
                          const mine = draft.data[f.key] ?? '';
                          const want = solution.data?.answers[f.key] ?? '';
                          const ok = fieldMatches(f, mine, want);
                          return (
                            <tr
                              key={f.key}
                              className="border-t border-slate-100 dark:border-slate-800"
                            >
                              <td className="py-1 pr-3">{f.label}</td>
                              <td className="py-1 pr-3 font-mono whitespace-nowrap">
                                {want}
                                {f.type === 'date' && (f.tol_days ?? 0) > 0 && (
                                  <span className="text-slate-400"> ±{f.tol_days}</span>
                                )}
                              </td>
                              <td className="py-1 font-mono whitespace-nowrap">
                                <span
                                  className={cx(
                                    'inline-flex items-center gap-1',
                                    ok
                                      ? 'text-emerald-700 dark:text-emerald-300'
                                      : 'text-rose-700 dark:text-rose-300',
                                  )}
                                >
                                  {ok ? <IconCheck size={14} /> : <IconX size={14} />}
                                  {mine || '—'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-3">
                    <CodeEditor
                      value={solution.data.sql}
                      readOnly
                      dark={dark}
                      minHeight={120}
                      ariaLabel="Эталонный запрос"
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Эталонный запрос — один из возможных: засчитывается любой способ, если сегмент и
                    даты совпали.
                  </p>
                </div>
              )}
              <div className="mt-3">
                <Markdown>{solution.reference}</Markdown>
              </div>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-2">
          {c.kind === 'open' && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Данные — чтобы проверить гипотезы и прикинуть порядок цифр. Главное в этом кейсе —
              структура ответа.
            </p>
          )}
          {draft && (
            <SqlConsole
              dataset={c.dataset}
              tables={c.tables}
              value={draft.sql}
              onChange={onSql}
              emptyText="Нажми значок таблицы в схеме, чтобы посмотреть первые 20 строк, или напиши запрос и нажми «Запустить»."
            />
          )}
        </div>
      </div>

      <Modal
        open={submitOpen}
        title="Отправить ответ?"
        onClose={() => setSubmitOpen(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setSubmitOpen(false)}>
              Ещё поработать
            </Button>
            <Button variant="success" onClick={() => void submit()}>
              Отправить
            </Button>
          </>
        }
      >
        <p>
          После отправки ответ зафиксируется, откроются рубрика самопроверки и эталонный разбор.
        </p>
        {filled < CASE_SECTIONS.length && (
          <p className="mt-2">
            Заполнено разделов: {filled} из {CASE_SECTIONS.length}.
          </p>
        )}
        {c.kind === 'data' && round === 1 && !draft?.dataSolved && (
          <p className="mt-2">
            Задание на данных не решено — баллы за него (до {DATA_POINTS}) не начислятся, а ответ
            откроется в разборе.
          </p>
        )}
        {round > 1 && (
          <p className="mt-2">Это повторное прохождение — балл за кейс не изменится.</p>
        )}
      </Modal>

      <Modal
        open={restartOpen}
        title="Пройти кейс заново?"
        onClose={() => setRestartOpen(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setRestartOpen(false)}>
              Отмена
            </Button>
            <Button variant="primary" onClick={restart}>
              Начать заново
            </Button>
          </>
        }
      >
        Ответ, проверка данных и отметки рубрики очистятся, таймер начнётся сначала; запросы в
        консоли останутся. Балл за кейс не изменится — засчитывается первое прохождение (
        {progress?.score ?? 0}/{CASE_MAX_SCORE}).
      </Modal>
    </div>
  );
}
