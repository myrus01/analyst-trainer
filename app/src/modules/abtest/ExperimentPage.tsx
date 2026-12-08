import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import type { CodeEditorHandle } from '../../components/CodeEditor';
import { IconArrowLeft, IconCheck, IconEye, IconX } from '../../components/icons';
import { Markdown } from '../../components/Markdown';
import { SqlConsole } from '../../components/SqlConsole';
import { Button, Card, Modal, Spinner, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import { addAttempt, updateProgress, type TaskProgress } from '../../lib/progress/db';
import type { QueryResult } from '../../lib/sql/types';
import { AB_MAX_SCORE, EXP_BY_ID, EXPERIMENTS, loadRef } from './experiments';
import {
  gradeExperiment,
  gradeScore,
  MIN_WHY,
  type FieldGrade,
  type Grade,
  type ItemStatus,
  type NumericKey,
} from './grading';
import { fmtInt, fmtNum, fmtP } from './lib';
import { StatsPanel } from './StatsPanel';
import {
  COUNTER_LABEL,
  DECISION_LABEL,
  EMPTY_FORM,
  SRM_LABEL,
  TEST_LABEL,
  type CounterConclusion,
  type Decision,
  type ExpForm,
  type Experiment,
  type ExperimentRef,
  type MetricKind,
  type SectionId,
  type SrmConclusion,
  type TestId,
} from './types';

interface Draft {
  form: ExpForm;
  sql: string;
}

const DATASET_LABEL = { marketplace: 'маркетплейс', subscriptions: 'подписки' } as const;

function starterSql(exp: Experiment): string {
  const assign = exp.dataset === 'subscriptions' ? 'sub_ab_assignments' : 'ab_assignments';
  return `-- ${exp.id}: таблицы ${exp.tables.join(', ')}\nSELECT *\nFROM ${assign}\nWHERE experiment_id = '${exp.id}'\nLIMIT 20;\n`;
}

function parseDraft(exp: Experiment, raw?: string): Draft {
  try {
    const d = raw ? (JSON.parse(raw) as Partial<Draft>) : {};
    return {
      form: { ...EMPTY_FORM, ...(d.form ?? {}) },
      sql: typeof d.sql === 'string' && d.sql.trim() ? d.sql : starterSql(exp),
    };
  } catch {
    return { form: EMPTY_FORM, sql: starterSql(exp) };
  }
}

// ------------------------------------------------------------------ мелкие элементы

function StatusMark({ status }: { status?: ItemStatus }) {
  if (!status) return null;
  const map = {
    ok: ['bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300', 'верно'],
    bad: ['bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300', 'есть ошибка'],
    empty: ['bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300', 'не заполнено'],
    skip: ['bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300', 'не оценивается'],
  } as const;
  const [cls, label] = map[status];
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs', cls)}>
      {status === 'ok' && <IconCheck size={12} />}
      {status === 'bad' && <IconX size={12} />}
      {label}
    </span>
  );
}

function Section(props: { n: number; title: string; status?: ItemStatus; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
          {props.n}
        </span>
        <h3 className="font-semibold">{props.title}</h3>
        <span className="ml-auto">
          <StatusMark status={props.status} />
        </span>
      </div>
      <div className="mt-3 space-y-3">{props.children}</div>
    </section>
  );
}

function Choice<T extends string>(props: {
  name: string;
  legend: string;
  value: T | '';
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-slate-700 dark:text-slate-200">
        {props.legend}
      </legend>
      <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
        {props.options.map((o) => (
          <label
            key={o.value}
            className={cx(
              'flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm',
              props.value === o.value
                ? 'border-indigo-300 bg-indigo-50/60 dark:border-indigo-700 dark:bg-indigo-950/30'
                : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50',
            )}
          >
            <input
              type="radio"
              name={props.name}
              value={o.value}
              className="mt-0.5 accent-indigo-600"
              checked={props.value === o.value}
              onChange={() => props.onChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Field(props: {
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
  grade?: FieldGrade;
  placeholder?: string;
}) {
  const id = useId();
  const g = props.grade;
  return (
    <div>
      <label htmlFor={id} className="block text-sm text-slate-700 dark:text-slate-200">
        {props.label}
      </label>
      <div className="mt-1 flex items-center gap-1.5">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={props.value}
          placeholder={props.placeholder}
          onChange={(e) => props.onChange(e.target.value)}
          className={cx(
            'w-full min-w-0 rounded-lg border bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums outline-none focus:ring-2 focus:ring-indigo-500/40 dark:bg-slate-900',
            g?.status === 'ok'
              ? 'border-emerald-400 dark:border-emerald-700'
              : g?.status === 'bad'
                ? 'border-rose-400 dark:border-rose-700'
                : 'border-slate-300 dark:border-slate-700',
          )}
        />
        {props.unit && (
          <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{props.unit}</span>
        )}
        {g?.status === 'ok' && (
          <IconCheck size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
        )}
        {g?.status === 'bad' && (
          <IconX size={16} className="shrink-0 text-rose-600 dark:text-rose-400" />
        )}
      </div>
      {g?.error && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{g.error}</p>}
      {g?.percentHint && (
        <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
          Похоже, это доля — здесь нужны проценты (60,5, а не 0,605)
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ разбор

function fmtValue(kind: MetricKind, x: number) {
  return kind === 'prop' ? `${fmtNum(100 * x, 2)}%` : `${fmtNum(x, 2)} ₸`;
}
function fmtDiff(kind: MetricKind, x: number) {
  const sign = x > 0 ? '+' : '';
  return kind === 'prop' ? `${sign}${fmtNum(100 * x, 2)} п.п.` : `${sign}${fmtNum(x, 2)} ₸`;
}

function ReferenceCard(props: {
  exp: Experiment;
  refData: ExperimentRef;
  onUseSql: (sql: string) => void;
}) {
  const { exp, refData: r, onUseSql } = props;
  const pk = exp.primary.kind;
  const rows: [string, ReactNode][] = [
    [
      'SRM',
      `${fmtInt(r.srm.n_control)} / ${fmtInt(r.srm.n_test)} · χ² = ${fmtNum(r.srm.chi2, 4)} · p ${fmtP(r.srm.p)} — ${SRM_LABEL[r.srm.conclusion]}`,
    ],
    [
      'Тест',
      `${TEST_LABEL[r.tests.best]}${r.tests.ok.length ? ` (допустимо: ${r.tests.ok.map((t) => TEST_LABEL[t]).join(', ')})` : ''}`,
    ],
    [
      exp.primary.name + (r.skip_effect ? ' (для справки)' : ''),
      `${fmtValue(pk, r.primary.control)} → ${fmtValue(pk, r.primary.test)} · ${fmtDiff(pk, r.primary.diff)} · 95% ДИ [${fmtDiff(pk, r.primary.ci[0])}; ${fmtDiff(pk, r.primary.ci[1])}] · p ${fmtP(r.primary.p)}`,
    ],
    [
      exp.counter.name + (r.skip_effect ? ' (для справки)' : ''),
      `${fmtValue('prop', r.counter.control)} → ${fmtValue('prop', r.counter.test)} · p ${fmtP(r.counter.p)} — ${COUNTER_LABEL[r.counter.conclusion]}`,
    ],
    ['Решение', DECISION_LABEL[r.decision]],
  ];
  return (
    <Card>
      <h2 className="flex items-center gap-2 font-semibold">
        <IconEye size={18} className="text-indigo-500" /> Разбор
      </h2>
      <div className="mt-3">
        <Markdown>{r.explanation}</Markdown>
      </div>
      <dl className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 text-sm dark:divide-slate-800 dark:border-slate-800">
        {rows.map(([k, v]) => (
          <div key={k} className="grid gap-1 px-3 py-2 sm:grid-cols-[200px_1fr]">
            <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
            <dd className="tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-5 text-sm font-semibold">Эталонные запросы</h3>
      <div className="mt-2 space-y-3">
        {r.sql.map((q) => (
          <div key={q.key}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-slate-600 dark:text-slate-300">{q.title}</span>
              <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => onUseSql(q.sql)}>
                В консоль
              </Button>
            </div>
            <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-50 p-3 font-mono text-[12.5px] leading-5 dark:bg-slate-800/60">
              {q.sql}
            </pre>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ страница

function ExperimentView({ exp }: { exp: Experiment }) {
  const idx = EXPERIMENTS.findIndex((e) => e.id === exp.id);
  const prev = EXPERIMENTS[idx - 1];
  const next = EXPERIMENTS[idx + 1];
  const pk = exp.primary.kind;

  const [progress, setProgress] = useState<TaskProgress | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [refData, setRefData] = useState<ExperimentRef | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const editor = useRef<CodeEditorHandle>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const pending = useRef<Draft | null>(null);
  const openedAt = useRef(Date.now());
  const lastMark = useRef(Date.now());
  const refCard = useRef<HTMLDivElement>(null);

  const flush = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    const d = pending.current;
    if (!d) return;
    pending.current = null;
    void updateProgress(
      'abtest',
      exp.id,
      AB_MAX_SCORE,
      (p) => ({ ...p, draft: JSON.stringify(d) }),
      { silent: true },
    );
  }, [exp.id]);

  useEffect(() => {
    let alive = true;
    void updateProgress('abtest', exp.id, AB_MAX_SCORE, (p) => p, { silent: true }).then(
      async (p) => {
        if (!alive) return;
        setProgress(p);
        setDraft(parseDraft(exp, p.draft));
        if (p.revealed) {
          const r = await loadRef(exp);
          if (alive) setRefData(r);
        }
      },
    );
    return () => {
      alive = false;
      flush();
    };
  }, [exp, flush]);

  const commit = (d: Draft) => {
    setDraft(d);
    pending.current = d;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flush, 500);
  };

  const update = (patch: Partial<ExpForm>) => {
    if (draft) commit({ ...draft, form: { ...draft.form, ...patch } });
  };

  const onSql = (sql: string) => {
    if (draft) commit({ ...draft, sql });
  };

  const onResult = useCallback((r: QueryResult | null) => setResult(r), []);

  const doCheck = async () => {
    if (!draft || busy) return;
    setBusy(true);
    try {
      const r = await loadRef(exp);
      const g = gradeExperiment(exp, r, draft.form);
      setGrade(g);
      const now = Date.now();
      await addAttempt({
        module: 'abtest',
        taskId: exp.id,
        ts: now,
        correct: g.allOk,
        elapsedMs: now - openedAt.current,
        tags: [exp.primary.kind],
      });
      pending.current = null;
      const p = await updateProgress('abtest', exp.id, AB_MAX_SCORE, (p) => {
        const counts = !p.revealedBeforeSolve;
        const solvedNow = g.allOk && counts;
        return {
          ...p,
          draft: JSON.stringify(draft),
          checks: p.checks + 1,
          failedChecks: p.failedChecks + (g.allOk ? 0 : 1),
          score: counts ? Math.max(p.score, gradeScore(g)) : p.score,
          status: p.status === 'solved' || solvedNow ? 'solved' : 'started',
          solvedAt: p.solvedAt ?? (solvedNow ? now : undefined),
          timeSpentMs:
            p.status === 'solved' ? p.timeSpentMs : p.timeSpentMs + (now - lastMark.current),
        };
      });
      lastMark.current = now;
      setProgress(p);
    } finally {
      setBusy(false);
    }
  };

  const reveal = async () => {
    setConfirm(false);
    const r = await loadRef(exp);
    setRefData(r);
    const p = await updateProgress('abtest', exp.id, AB_MAX_SCORE, (p) => ({
      ...p,
      revealed: true,
      revealedBeforeSolve: p.revealedBeforeSolve || p.status !== 'solved',
    }));
    setProgress(p);
    requestAnimationFrame(() => refCard.current?.scrollIntoView({ behavior: 'smooth' }));
  };

  const askReveal = () => (progress?.status === 'solved' ? void reveal() : setConfirm(true));

  const loadIntoConsole = (sql: string) => {
    editor.current?.setValue(sql);
    onSql(sql);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!draft || !progress) {
    return (
      <div className="mt-16 flex justify-center">
        <Spinner className="text-slate-400" />
      </div>
    );
  }

  const form = draft.form;
  const fg = (k: NumericKey) => grade?.fields[k];
  // «не оценивается» показываем, только если пользователь сам признал тест сломанным
  const st = (s: SectionId): ItemStatus | undefined => {
    const v = grade?.sections[s];
    if (v === 'skip' && form.srmConclusion !== 'srm') return undefined;
    return v;
  };
  const valueUnit = pk === 'prop' ? '%' : '₸';
  const diffUnit = pk === 'prop' ? 'п.п.' : '₸';
  const solved = progress.status === 'solved';
  const linkCls =
    'rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800';

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/ab?tab=exp"
          className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400"
        >
          <IconArrowLeft size={16} /> Все эксперименты
        </Link>
        <div className="ml-auto flex items-center gap-1">
          {prev && (
            <Link to={`/ab/${prev.id}`} className={linkCls} title={prev.title}>
              ← {prev.id}
            </Link>
          )}
          {next && (
            <Link to={`/ab/${next.id}`} className={linkCls} title={next.title}>
              {next.id} →
            </Link>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="font-mono text-sm text-slate-500">{exp.id}</span>
        <h1 className="text-xl font-semibold md:text-2xl">{exp.title}</h1>
        {solved && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
            <IconCheck size={13} /> Разобран · {progress.score}/{AB_MAX_SCORE} б.
          </span>
        )}
        {!solved && progress.revealed && (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            разбор открыт · {progress.score}/{AB_MAX_SCORE} б.
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <span>{DATASET_LABEL[exp.dataset]}</span>
        <span>·</span>
        <span>
          {exp.period[0]} — {exp.period[1]}
        </span>
        <span>·</span>
        {exp.tables.map((t) => (
          <Tag key={t}>{t}</Tag>
        ))}
      </div>

      <Card className="mt-5">
        <Markdown>{exp.brief}</Markdown>
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SqlConsole
          dataset={exp.dataset}
          tables={exp.tables}
          value={draft.sql}
          onChange={onSql}
          onResult={onResult}
          editorRef={editor}
          placeholder="-- например: SELECT variant, COUNT(*) FROM ab_assignments GROUP BY variant"
          emptyText="Посчитай размеры групп и метрики запросами. Последний результат доступен в панели «Статистика → Из запроса»."
        />
        <StatsPanel result={result} />
      </div>

      <Card className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Чек-лист анализа</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Черновик сохраняется автоматически. Если тест сломан, разделы 2–4 можно не заполнять.
          </span>
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <Section n={1} title="SRM: сплит соответствует плану?" status={st('srm')}>
            <div className="max-w-56">
              <Field
                label="χ² (критерий согласия, df = 1)"
                unit=""
                value={form.srmChi2}
                onChange={(v) => update({ srmChi2: v })}
                grade={fg('srmChi2')}
              />
            </div>
            <Choice<SrmConclusion>
              name={`${exp.id}-srm`}
              legend="Вывод"
              value={form.srmConclusion}
              onChange={(v) => update({ srmConclusion: v })}
              options={(['ok', 'srm'] as const).map((v) => ({ value: v, label: SRM_LABEL[v] }))}
            />
          </Section>

          <Section n={2} title="Какой тест и почему" status={st('test')}>
            <Choice<TestId>
              name={`${exp.id}-test`}
              legend={`Тест для основной метрики (${exp.primary.name.toLowerCase()})`}
              value={form.test}
              onChange={(v) => update({ test: v })}
              options={(['z', 'welch', 'bootstrap', 'mannwhitney'] as const).map((v) => ({
                value: v,
                label: TEST_LABEL[v],
              }))}
            />
            <label className="block">
              <span className="text-sm text-slate-700 dark:text-slate-200">Почему</span>
              <textarea
                value={form.testWhy}
                onChange={(e) => update({ testWhy: e.target.value })}
                rows={3}
                placeholder="Тип метрики, независимость наблюдений, размер выборки, форма распределения…"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-900"
              />
            </label>
            {grade &&
              st('test') === 'empty' &&
              form.test &&
              form.testWhy.trim().length < MIN_WHY && (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Добавь пару слов, почему этот тест.
                </p>
              )}
            {grade?.testNote === 'acceptable' && (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Допустимо, но есть более стандартный выбор — сравни с разбором.
              </p>
            )}
          </Section>

          <Section n={3} title={`Эффект: ${exp.primary.name}`} status={st('primary')}>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Разница и границы 95% ДИ — «тест − контроль»
              {pk === 'prop' ? ', в процентных пунктах' : ', в тенге'}.
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field
                label="Контроль"
                unit={valueUnit}
                value={form.pControl}
                onChange={(v) => update({ pControl: v })}
                grade={fg('pControl')}
              />
              <Field
                label="Тест"
                unit={valueUnit}
                value={form.pTest}
                onChange={(v) => update({ pTest: v })}
                grade={fg('pTest')}
              />
              <Field
                label="Разница"
                unit={diffUnit}
                value={form.pDiff}
                onChange={(v) => update({ pDiff: v })}
                grade={fg('pDiff')}
              />
              <Field
                label="95% ДИ: от"
                unit={diffUnit}
                value={form.pCiLow}
                onChange={(v) => update({ pCiLow: v })}
                grade={fg('pCiLow')}
              />
              <Field
                label="95% ДИ: до"
                unit={diffUnit}
                value={form.pCiHigh}
                onChange={(v) => update({ pCiHigh: v })}
                grade={fg('pCiHigh')}
              />
              <Field
                label="p-value"
                unit=""
                value={form.pP}
                onChange={(v) => update({ pP: v })}
                grade={fg('pP')}
                placeholder="0,03 или < 0,001"
              />
            </div>
          </Section>

          <Section n={4} title={`Контрметрика: ${exp.counter.name}`} status={st('counter')}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field
                label="Контроль"
                unit="%"
                value={form.cControl}
                onChange={(v) => update({ cControl: v })}
                grade={fg('cControl')}
              />
              <Field
                label="Тест"
                unit="%"
                value={form.cTest}
                onChange={(v) => update({ cTest: v })}
                grade={fg('cTest')}
              />
              <Field
                label="p-value"
                unit=""
                value={form.cP}
                onChange={(v) => update({ cP: v })}
                grade={fg('cP')}
              />
            </div>
            <Choice<CounterConclusion>
              name={`${exp.id}-counter`}
              legend="Вывод по контрметрике"
              value={form.cConclusion}
              onChange={(v) => update({ cConclusion: v })}
              options={(['worse', 'same', 'better'] as const).map((v) => ({
                value: v,
                label: COUNTER_LABEL[v],
              }))}
            />
          </Section>
        </div>

        <div className="mt-4">
          <Section n={5} title="Решение" status={st('decision')}>
            <Choice<Decision>
              name={`${exp.id}-decision`}
              legend="Что делаем с изменением"
              value={form.decision}
              onChange={(v) => update({ decision: v })}
              options={(['rollout', 'rollout_caution', 'no_rollout', 'broken'] as const).map(
                (v) => ({ value: v, label: DECISION_LABEL[v] }),
              )}
            />
            <label className="block">
              <span className="text-sm text-slate-700 dark:text-slate-200">
                Обоснование для команды (не проверяется, но пригодится на собеседовании)
              </span>
              <textarea
                value={form.decisionWhy}
                onChange={(e) => update({ decisionWhy: e.target.value })}
                rows={3}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-900"
              />
            </label>
          </Section>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="success" onClick={() => void doCheck()} disabled={busy}>
            {busy ? <Spinner /> : <IconCheck size={16} />} Проверить
          </Button>
          <Button
            onClick={askReveal}
            disabled={progress.checks === 0 || Boolean(refData)}
            title={progress.checks === 0 ? 'Разбор открывается после первой проверки' : undefined}
          >
            <IconEye size={16} /> {refData ? 'Разбор открыт' : 'Разбор'}
          </Button>
          {progress.checks > 0 && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              проверок: {progress.checks} · лучший результат {progress.score}/{AB_MAX_SCORE}
            </span>
          )}
        </div>
        {grade && (
          <div
            className={cx(
              'mt-3 rounded-lg border px-4 py-3 text-sm',
              grade.allOk
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
            )}
            role="status"
          >
            {grade.allOk ? (
              <>
                <b>Чек-лист пройден.</b> Сравни свои рассуждения с разбором.
              </>
            ) : (
              <>
                <b>
                  Пройдено разделов: {grade.passed} из {grade.total}.
                </b>{' '}
                Ошибки отмечены красным, эталонные числа не показываются — перепроверь определения
                метрик в брифе и окно дат.
              </>
            )}
          </div>
        )}
      </Card>

      {refData && (
        <div ref={refCard} className="mt-5 scroll-mt-4">
          <ReferenceCard exp={exp} refData={refData} onUseSql={loadIntoConsole} />
        </div>
      )}

      <Modal
        open={confirm}
        title="Открыть разбор?"
        onClose={() => setConfirm(false)}
        actions={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Ещё подумаю
            </Button>
            <Button variant="primary" onClick={() => void reveal()}>
              Открыть
            </Button>
          </>
        }
      >
        Эксперимент ещё не разобран полностью. После открытия разбора баллы за него больше не растут
        — останется лучший результат: {progress.score}/{AB_MAX_SCORE}.
      </Modal>
    </div>
  );
}

export default function ExperimentPage() {
  const { expId } = useParams();
  const exp = EXP_BY_ID.get(expId ?? '');
  if (!exp) return <Navigate to="/ab?tab=exp" replace />;
  return <ExperimentView key={exp.id} exp={exp} />;
}
