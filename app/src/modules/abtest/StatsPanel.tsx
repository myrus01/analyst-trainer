import { useMemo, useState, type ReactNode } from 'react';
import { Button, Card, Spinner } from '../../components/ui';
import type { QueryResult } from '../../lib/sql/types';
import { mulberry32, randomSeed } from '../../lib/stats/random';
import {
  bootstrapMeanDiff,
  chiSquareGOF,
  mannWhitneyU,
  summarize,
  twoPropZTest,
  welchTTest,
} from '../../lib/stats/tests';
import { check, fmtInt, fmtNum, fmtP, parseNum, parsePct, type Parsed } from './lib';
import { NumField, Segmented } from './ui';

type Tool = 'prop' | 'welch' | 'srm' | 'raw';

function Out({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-slate-50 p-3 font-mono text-[13px] dark:bg-slate-800/60">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="font-sans text-slate-500 dark:text-slate-400">{k}</dt>
          <dd className="tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const isInt = (min: number) => (v: number) => Number.isInteger(v) && v >= min;
const pp = (x: number) => `${x > 0 ? '+' : ''}${fmtNum(100 * x, 3)} п.п.`;
const ci = (lo: string, hi: string) => `[${lo}; ${hi}]`;

function PropTool() {
  const [v, setV] = useState({ xc: '', nc: '', xt: '', nt: '' });
  const f = {
    xc: check(parseNum(v.xc), isInt(0), 'Целое ≥ 0'),
    nc: check(parseNum(v.nc), isInt(1), 'Целое ≥ 1'),
    xt: check(parseNum(v.xt), isInt(0), 'Целое ≥ 0'),
    nt: check(parseNum(v.nt), isInt(1), 'Целое ≥ 1'),
  };
  const shown = (k: keyof typeof v): Parsed | undefined => (v[k].trim() ? f[k] : undefined);
  const { xc, nc, xt, nt } = f;
  const r =
    xc.ok && nc.ok && xt.ok && nt.ok && xc.value <= nc.value && xt.value <= nt.value
      ? twoPropZTest(xc.value, nc.value, xt.value, nt.value)
      : null;
  const field = (k: keyof typeof v, label: string) => (
    <NumField
      label={label}
      value={v[k]}
      onChange={(x) => setV((s) => ({ ...s, [k]: x }))}
      parsed={shown(k)}
      width="w-full"
    />
  );
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {field('xc', 'Контроль: успехи x')}
        {field('nc', 'Контроль: всего n')}
        {field('xt', 'Тест: успехи x')}
        {field('nt', 'Тест: всего n')}
      </div>
      {r && (
        <Out
          rows={[
            ['доли', `${fmtNum(100 * r.p1, 3)}% → ${fmtNum(100 * r.p2, 3)}%`],
            ['разница', pp(r.diff)],
            ['95% ДИ (Wald)', ci(pp(r.ci[0]), pp(r.ci[1]))],
            ['z (pooled)', fmtNum(r.z, 3)],
            ['p, двусторонний', fmtP(r.p)],
          ]}
        />
      )}
    </>
  );
}

function WelchTool() {
  const [v, setV] = useState({ nc: '', mc: '', sc: '', nt: '', mt: '', st: '' });
  const f = {
    nc: check(parseNum(v.nc), isInt(2), 'Целое ≥ 2'),
    mc: parseNum(v.mc),
    sc: check(parseNum(v.sc), (x) => x >= 0, 'Не меньше 0'),
    nt: check(parseNum(v.nt), isInt(2), 'Целое ≥ 2'),
    mt: parseNum(v.mt),
    st: check(parseNum(v.st), (x) => x >= 0, 'Не меньше 0'),
  };
  const shown = (k: keyof typeof v): Parsed | undefined => (v[k].trim() ? f[k] : undefined);
  const r =
    f.nc.ok && f.mc.ok && f.sc.ok && f.nt.ok && f.mt.ok && f.st.ok && f.sc.value + f.st.value > 0
      ? welchTTest(
          { n: f.nc.value, mean: f.mc.value, variance: f.sc.value ** 2 },
          { n: f.nt.value, mean: f.mt.value, variance: f.st.value ** 2 },
        )
      : null;
  const field = (k: keyof typeof v, label: string) => (
    <NumField
      label={label}
      value={v[k]}
      onChange={(x) => setV((s) => ({ ...s, [k]: x }))}
      parsed={shown(k)}
      width="w-full"
    />
  );
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        {field('nc', 'Контроль: n')}
        {field('mc', 'среднее')}
        {field('sc', 'std (ddof=1)')}
        {field('nt', 'Тест: n')}
        {field('mt', 'среднее')}
        {field('st', 'std (ddof=1)')}
      </div>
      {r && (
        <Out
          rows={[
            ['разница', fmtNum(r.diff, 2)],
            ['лифт', `${fmtNum(100 * r.lift, 2)}%`],
            ['95% ДИ', ci(fmtNum(r.ci[0], 2), fmtNum(r.ci[1], 2))],
            ['t', fmtNum(r.t, 3)],
            ['df', fmtNum(r.df, 1)],
            ['p, двусторонний', fmtP(r.p)],
          ]}
        />
      )}
    </>
  );
}

function SrmTool() {
  const [v, setV] = useState({ nc: '', nt: '', share: '50' });
  const f = {
    nc: check(parseNum(v.nc), isInt(1), 'Целое ≥ 1'),
    nt: check(parseNum(v.nt), isInt(1), 'Целое ≥ 1'),
    share: check(parsePct(v.share), (x) => x > 0 && x < 1, 'От 0 до 100%'),
  };
  const shown = (k: keyof typeof v): Parsed | undefined => (v[k].trim() ? f[k] : undefined);
  const r =
    f.nc.ok && f.nt.ok && f.share.ok
      ? chiSquareGOF([f.nc.value, f.nt.value], [1 - f.share.value, f.share.value])
      : null;
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        <NumField
          label="Контроль: n"
          value={v.nc}
          onChange={(x) => setV((s) => ({ ...s, nc: x }))}
          parsed={shown('nc')}
          width="w-full"
        />
        <NumField
          label="Тест: n"
          value={v.nt}
          onChange={(x) => setV((s) => ({ ...s, nt: x }))}
          parsed={shown('nt')}
          width="w-full"
        />
        <NumField
          label="План: доля теста, %"
          value={v.share}
          onChange={(x) => setV((s) => ({ ...s, share: x }))}
          parsed={shown('share')}
          width="w-full"
        />
      </div>
      {r && (
        <Out
          rows={[
            ['ожидали', `${fmtNum(r.expected[0], 1)} / ${fmtNum(r.expected[1], 1)}`],
            ['χ² (df = 1)', fmtNum(r.chi2, 4)],
            ['p', fmtP(r.p)],
          ]}
        />
      )}
    </>
  );
}

type RawOut =
  | { kind: 'welch'; r: ReturnType<typeof welchTTest>; nc: number; nt: number }
  | { kind: 'boot'; r: ReturnType<typeof bootstrapMeanDiff> }
  | { kind: 'mw'; r: ReturnType<typeof mannWhitneyU> };

function RawTool({ result }: { result: QueryResult | null }) {
  const cols = useMemo(() => result?.columns.map((c) => c.name) ?? [], [result]);
  const [groupCol, setGroupCol] = useState('');
  const [valueCol, setValueCol] = useState('');
  const [controlLabel, setControlLabel] = useState('control');
  const [out, setOut] = useState<RawOut | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const g = cols.includes(groupCol)
    ? groupCol
    : (cols.find((c) => /variant|group/i.test(c)) ?? cols[0] ?? '');
  const val = cols.includes(valueCol)
    ? valueCol
    : (cols.find(
        (c) => c !== g && result?.rows.some((r) => typeof r[cols.indexOf(c)] === 'number'),
      ) ?? '');

  const split = useMemo(() => {
    if (!result || !g || !val) return null;
    const gi = cols.indexOf(g);
    const vi = cols.indexOf(val);
    const groups = new Map<string, number[]>();
    for (const row of result.rows) {
      const x = row[vi];
      if (typeof x !== 'number' || !Number.isFinite(x)) continue;
      const key = String(row[gi]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(x);
    }
    return groups;
  }, [result, cols, g, val]);

  const labels = split ? [...split.keys()] : [];
  const ctrl = labels.includes(controlLabel) ? controlLabel : labels[0];
  const test = labels.find((l) => l !== ctrl);
  const a = ctrl ? split?.get(ctrl) : undefined;
  const b = test ? split?.get(test) : undefined;

  const runTool = (kind: RawOut['kind']) => {
    if (!a || !b || a.length < 2 || b.length < 2) return;
    setBusy(true);
    setError(null);
    window.setTimeout(() => {
      try {
        if (kind === 'welch') {
          setOut({ kind, r: welchTTest(summarize(a), summarize(b)), nc: a.length, nt: b.length });
        } else if (kind === 'boot') {
          setOut({ kind, r: bootstrapMeanDiff(a, b, mulberry32(randomSeed()), 1000) });
        } else {
          setOut({ kind, r: mannWhitneyU(a, b) });
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    }, 20);
  };

  if (!result) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Выполни в консоли запрос, который возвращает по строке на наблюдение: колонку группы
        (например, <code>variant</code>) и числовую колонку значения (например, стоимость заказа).
        Здесь появятся Уэлч, бутстрап и Манн — Уитни по этим данным.
      </p>
    );
  }
  const selectCls =
    'w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900';
  return (
    <>
      <div className="grid grid-cols-3 gap-3 text-sm">
        <label className="block">
          <span className="font-medium text-slate-700 dark:text-slate-200">Группа</span>
          <select className={selectCls} value={g} onChange={(e) => setGroupCol(e.target.value)}>
            {cols.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="font-medium text-slate-700 dark:text-slate-200">Значение</span>
          <select className={selectCls} value={val} onChange={(e) => setValueCol(e.target.value)}>
            {cols.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="font-medium text-slate-700 dark:text-slate-200">Контроль</span>
          <select
            className={selectCls}
            value={ctrl ?? ''}
            onChange={(e) => setControlLabel(e.target.value)}
          >
            {labels.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        {labels.length === 2 && a && b
          ? `${ctrl}: ${fmtInt(a.length)} наблюдений · ${test}: ${fmtInt(b.length)}`
          : `Нужно ровно две группы, сейчас: ${labels.length}. Числовая колонка значения обязательна.`}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {(
          [
            ['welch', 't-тест Уэлча'],
            ['boot', 'Бутстрап (1000)'],
            ['mw', 'Манн — Уитни'],
          ] as const
        ).map(([k, label]) => (
          <Button
            key={k}
            onClick={() => runTool(k)}
            disabled={busy || labels.length !== 2 || !a || !b || a.length < 2 || b.length < 2}
          >
            {label}
          </Button>
        ))}
        {busy && <Spinner className="self-center text-slate-400" />}
      </div>
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
      {out?.kind === 'welch' && (
        <Out
          rows={[
            ['n', `${fmtInt(out.nc)} / ${fmtInt(out.nt)}`],
            ['разница средних', fmtNum(out.r.diff, 2)],
            ['лифт', `${fmtNum(100 * out.r.lift, 2)}%`],
            ['95% ДИ', ci(fmtNum(out.r.ci[0], 2), fmtNum(out.r.ci[1], 2))],
            ['t / df', `${fmtNum(out.r.t, 3)} / ${fmtNum(out.r.df, 1)}`],
            ['p, двусторонний', fmtP(out.r.p)],
          ]}
        />
      )}
      {out?.kind === 'boot' && (
        <Out
          rows={[
            ['разница средних', fmtNum(out.r.diff, 2)],
            ['95% ДИ (перцентили)', ci(fmtNum(out.r.ci[0], 2), fmtNum(out.r.ci[1], 2))],
            ['итераций', fmtInt(out.r.iterations)],
          ]}
        />
      )}
      {out?.kind === 'mw' && (
        <Out
          rows={[
            ['U (тест)', fmtNum(out.r.u, 1)],
            ['z', fmtNum(out.r.z, 3)],
            ['p, двусторонний', fmtP(out.r.p)],
          ]}
        />
      )}
    </>
  );
}

/** Калькуляторы статистики: считают, но решать, что и зачем считать, — тебе. */
export function StatsPanel({ result }: { result: QueryResult | null }) {
  const [tool, setTool] = useState<Tool>('prop');
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Статистика</h2>
        <Segmented
          size="sm"
          ariaLabel="Инструмент"
          value={tool}
          onChange={setTool}
          options={[
            { value: 'prop', label: 'Доли' },
            { value: 'welch', label: 'Средние' },
            { value: 'srm', label: 'SRM' },
            { value: 'raw', label: 'Из запроса' },
          ]}
        />
      </div>
      <p className="mt-1 mb-3 text-xs text-slate-500 dark:text-slate-400">
        {tool === 'prop' && 'z-тест для двух долей: числа успехов и размеры групп.'}
        {tool === 'welch' && 't-тест Уэлча по сводке: n, среднее и стандартное отклонение групп.'}
        {tool === 'srm' && 'χ²-критерий согласия: фактический сплит против плана.'}
        {tool === 'raw' && 'Тесты по сырым значениям из последнего результата консоли.'}
      </p>
      {tool === 'prop' && <PropTool />}
      {tool === 'welch' && <WelchTool />}
      {tool === 'srm' && <SrmTool />}
      {tool === 'raw' && <RawTool result={result} />}
    </Card>
  );
}
