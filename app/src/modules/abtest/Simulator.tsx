import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { IconEye, IconPlay } from '../../components/icons';
import { Button, Card, Spinner } from '../../components/ui';
import { cx } from '../../lib/cx';
import { plural } from '../../lib/format';
import { cohensH, normalIndPower } from '../../lib/stats/power';
import { randomSeed } from '../../lib/stats/random';
import { simulateAB, type SimInput, type SimResult } from '../../lib/stats/simulate';
import {
  check,
  fmtInt,
  fmtNum,
  fmtPct,
  fmtSignedPct,
  parseNum,
  parsePct,
  useChartColors,
  usePersistentState,
} from './lib';
import { BigStat, ChartTooltipBox, NumField, Segmented } from './ui';

const DEFAULTS = {
  p0: '10',
  effect: '10',
  nPerDay: '1000',
  days: '14',
  alpha: '5',
  sims: '1000',
  peek: false,
};

const PATHS = 20;
const P_MIN = 0.001;

function parseInputs(s: typeof DEFAULTS) {
  const p0 = check(parsePct(s.p0), (v) => v > 0 && v < 1, 'Конверсия — от 0 до 100%');
  const effect = check(parsePct(s.effect), (v) => v > -1, 'Эффект не может быть меньше −100%');
  const nPerDay = check(
    parseNum(s.nPerDay),
    (v) => Number.isInteger(v) && v >= 10 && v <= 1_000_000,
    'Целое от 10 до 1 000 000',
  );
  const days = check(
    parseNum(s.days),
    (v) => Number.isInteger(v) && v >= 2 && v <= 90,
    'Целое от 2 до 90',
  );
  const alpha = check(parsePct(s.alpha), (v) => v > 0 && v < 0.5, 'α — от 0 до 50%');
  let p1Error: string | null = null;
  let input: Omit<SimInput, 'seed'> | null = null;
  if (p0.ok && effect.ok) {
    const p1 = p0.value * (1 + effect.value);
    if (p1 >= 1) p1Error = 'С таким эффектом конверсия теста выходит за 100%';
    else if (nPerDay.ok && days.ok && alpha.ok) {
      input = {
        p0: p0.value,
        p1,
        nPerDay: nPerDay.value,
        days: days.value,
        alpha: alpha.value,
        sims: Number(s.sims),
        keepPaths: PATHS,
      };
    }
  }
  return { p0, effect, nPerDay, days, alpha, p1Error, input };
}

interface Run {
  key: string;
  input: Omit<SimInput, 'seed'>;
  r: SimResult;
}

function RateChart({ run, peek }: { run: Run; peek: boolean }) {
  const c = useChartColors();
  const data = run.r.sigOnDay.map((s, i) => ({
    day: i + 1,
    fixed: 100 * s,
    peek: 100 * run.r.stoppedBy[i],
  }));
  const nullEffect = run.input.p1 === run.input.p0;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 16, bottom: 22, left: 4 }}>
          <CartesianGrid stroke={c.grid} strokeDasharray="3 3" />
          <XAxis
            dataKey="day"
            type="number"
            domain={[1, run.r.days]}
            allowDecimals={false}
            stroke={c.axis}
            tick={{ fill: c.text, fontSize: 12 }}
            label={{
              value: 'день теста',
              position: 'insideBottom',
              offset: -14,
              fill: c.text,
              fontSize: 12,
            }}
          />
          <YAxis
            domain={[0, (max: number) => Math.min(100, Math.max(10, Math.ceil(max / 10) * 10))]}
            stroke={c.axis}
            tick={{ fill: c.text, fontSize: 12 }}
            tickFormatter={(v: number) => `${v}%`}
            width={46}
          />
          <Tooltip
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!active || !p) return null;
              return (
                <ChartTooltipBox>
                  <div className="font-medium">День {p.day}</div>
                  <div>
                    Значимо, если смотреть только сегодня: <b>{fmtNum(p.fixed, 1)}%</b>
                  </div>
                  {peek && (
                    <div>
                      Остановились к этому дню: <b>{fmtNum(p.peek, 1)}%</b>
                    </div>
                  )}
                </ChartTooltipBox>
              );
            }}
          />
          <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: 12 }} />
          <ReferenceLine
            y={100 * run.input.alpha}
            stroke={c.accent}
            strokeDasharray="4 4"
            label={{
              value: `α = ${fmtNum(100 * run.input.alpha, 0)}%`,
              position: 'insideTopRight',
              fill: c.accent,
              fontSize: 11,
            }}
          />
          <Line
            name={nullEffect ? 'Ложных срабатываний в день d' : 'Значимых, если смотреть в день d'}
            dataKey="fixed"
            stroke={c.primary}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          {peek && (
            <Line
              name="Подглядывание: остановились к дню d"
              dataKey="peek"
              stroke={c.secondary}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function PathsChart({ run, peek }: { run: Run; peek: boolean }) {
  const c = useChartColors();
  const { paths, days } = run.r;
  const data = Array.from({ length: days }, (_, d) => {
    const row: Record<string, number> = { day: d + 1 };
    paths.forEach((p, i) => (row[`s${i}`] = Math.max(P_MIN, p.p[d])));
    return row;
  });
  const alpha = run.input.alpha;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 16, bottom: 22, left: 4 }}>
          <CartesianGrid stroke={c.grid} strokeDasharray="3 3" />
          <XAxis
            dataKey="day"
            type="number"
            domain={[1, days]}
            allowDecimals={false}
            stroke={c.axis}
            tick={{ fill: c.text, fontSize: 12 }}
            label={{
              value: 'день теста',
              position: 'insideBottom',
              offset: -14,
              fill: c.text,
              fontSize: 12,
            }}
          />
          <YAxis
            type="number"
            scale="log"
            domain={[P_MIN, 1]}
            ticks={[0.001, 0.01, alpha, 0.2, 1]}
            allowDataOverflow
            stroke={c.axis}
            tick={{ fill: c.text, fontSize: 12 }}
            tickFormatter={(v: number) => fmtNum(v, v < 0.01 ? 3 : 2)}
            width={46}
          />
          <ReferenceLine y={alpha} stroke={c.accent} strokeDasharray="4 4" />
          {paths.map((p, i) => (
            <Line
              key={i}
              dataKey={`s${i}`}
              stroke={p.stopDay !== null ? c.secondary : c.muted}
              strokeWidth={p.stopDay !== null ? 1.6 : 1.2}
              strokeOpacity={p.stopDay !== null ? 0.95 : 0.8}
              dot={false}
              isAnimationActive={false}
              legendType="none"
            />
          ))}
          {peek &&
            paths.map((p, i) =>
              p.stopDay !== null ? (
                <ReferenceDot
                  key={`stop${i}`}
                  x={p.stopDay}
                  y={Math.max(P_MIN, p.p[p.stopDay - 1])}
                  r={4}
                  fill={c.accent}
                  stroke="none"
                />
              ) : null,
            )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function Simulator() {
  const [s, set] = usePersistentState('at.ab.sim', DEFAULTS);
  const { p0, effect, nPerDay, days, alpha, p1Error, input } = useMemo(() => parseInputs(s), [s]);
  const key = input ? JSON.stringify(input) : '';
  // первый прогон — сразу при открытии, с сохранёнными параметрами
  const [run, setRun] = useState<Run | null>(() =>
    input ? { key, input, r: simulateAB({ ...input, seed: randomSeed() }) } : null,
  );
  const [running, setRunning] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const start = useCallback(() => {
    if (!input) return;
    setRunning(true);
    window.clearTimeout(timer.current);
    // даём браузеру нарисовать спиннер, затем считаем синхронно (1000 симуляций — доли секунды)
    timer.current = window.setTimeout(() => {
      const r = simulateAB({ ...input, seed: randomSeed() });
      setRun({ key: JSON.stringify(input), input, r });
      setRunning(false);
    }, 30);
  }, [input]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const stale = run !== null && run.key !== key;
  const res = run?.r;
  const nullEffect = run ? run.input.p1 === run.input.p0 : false;
  const nTotal = run ? run.input.nPerDay * run.input.days : 0;
  const theory = run
    ? normalIndPower(cohensH(run.input.p1, run.input.p0), nTotal, run.input.alpha)
    : 0;
  const trueLift = run ? run.input.p1 / run.input.p0 - 1 : 0;
  const inflation = res && run ? res.peekRate / run.input.alpha : 0;

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Параметры симуляции</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Каждый день в обе группы приходят новые пользователи; после каждого дня — z-тест для
            двух долей на накопленных данных.
          </span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
          <NumField
            label="Базовая конверсия"
            value={s.p0}
            onChange={(v) => set({ p0: v })}
            parsed={p0}
            width="w-20"
            suffix={<span className="text-sm text-slate-500">%</span>}
          />
          <NumField
            label="Истинный эффект"
            value={s.effect}
            onChange={(v) => set({ effect: v })}
            parsed={p1Error ? { ok: false, error: p1Error } : effect}
            width="w-20"
            suffix={<span className="text-sm text-slate-500">% отн.</span>}
            hint={
              <button
                type="button"
                className="text-indigo-600 underline decoration-dotted hover:no-underline dark:text-indigo-400"
                onClick={() => set({ effect: '0' })}
              >
                поставить 0 (A/A-тест)
              </button>
            }
          />
          <NumField
            label="В день на группу"
            value={s.nPerDay}
            onChange={(v) => set({ nPerDay: v })}
            parsed={nPerDay}
            width="w-24"
            suffix={<span className="text-sm text-slate-500">польз.</span>}
          />
          <NumField
            label="Длительность"
            value={s.days}
            onChange={(v) => set({ days: v })}
            parsed={days}
            width="w-16"
            suffix={<span className="text-sm text-slate-500">дн.</span>}
          />
          <NumField
            label="α"
            value={s.alpha}
            onChange={(v) => set({ alpha: v })}
            parsed={alpha}
            width="w-16"
            suffix={<span className="text-sm text-slate-500">%</span>}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={start} disabled={!input || running}>
            {running ? <Spinner /> : <IconPlay size={16} />}
            Запустить {fmtInt(Number(s.sims))}{' '}
            {plural(Number(s.sims), 'симуляцию', 'симуляции', 'симуляций')}
          </Button>
          <Segmented
            size="sm"
            ariaLabel="Число симуляций"
            value={s.sims}
            onChange={(v) => set({ sims: v })}
            options={['500', '1000', '2000', '5000'].map((v) => ({
              value: v,
              label: fmtInt(Number(v)),
            }))}
          />
          <button
            type="button"
            onClick={() => set({ peek: !s.peek })}
            aria-pressed={s.peek}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
              s.peek
                ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200'
                : 'border-slate-300 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800',
            )}
            title="Проверяем p-value каждый день и останавливаем тест при первом p < α"
          >
            <IconEye size={16} />
            Подглядывание: {s.peek ? 'вкл' : 'выкл'}
          </button>
          {stale && !running && (
            <span className="text-xs text-amber-700 dark:text-amber-300">
              Параметры изменились — перезапусти симуляцию
            </span>
          )}
        </div>
      </Card>

      {res && run && (
        <div className={cx('space-y-5 transition-opacity', (running || stale) && 'opacity-60')}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {nullEffect ? (
              <BigStat
                label="Ложноположительных без подглядывания"
                value={fmtPct(res.fixedRate)}
                sub={`ожидаем ≈ α = ${fmtPct(run.input.alpha, 0)}`}
                tone="good"
              />
            ) : (
              <BigStat
                label="Мощность (решение в конце теста)"
                value={fmtPct(res.fixedRate)}
                sub={`теория ≈ ${fmtPct(theory)}`}
                tone={res.fixedRate >= 0.8 ? 'good' : 'warn'}
              />
            )}
            {s.peek ? (
              nullEffect ? (
                <BigStat
                  label="Ложноположительных с подглядыванием"
                  value={fmtPct(res.peekRate)}
                  sub={`в ${fmtNum(inflation, 1)} раза больше α`}
                  tone="bad"
                />
              ) : (
                <BigStat
                  label="«Значимых» с подглядыванием"
                  value={fmtPct(res.peekRate)}
                  sub="выглядит лучше — но ложных тоже больше, проверь на эффекте 0"
                  tone="warn"
                />
              )
            ) : (
              <BigStat
                label="Подглядывание выключено"
                value="—"
                sub="включи кнопку выше, чтобы сравнить"
              />
            )}
            <BigStat
              label="Выборка за тест"
              value={fmtInt(nTotal)}
              sub={`на группу · ${run.input.days} ${plural(run.input.days, 'день', 'дня', 'дней')}`}
            />
            {s.peek && res.meanStopDay !== null ? (
              <BigStat
                label="Средний день остановки"
                value={fmtNum(res.meanStopDay, 1)}
                sub={
                  nullEffect
                    ? res.meanAbsLiftPeek !== null
                      ? `в момент остановки «эффект» в среднем ±${fmtPct(res.meanAbsLiftPeek)} — которого нет`
                      : undefined
                    : res.meanLiftPeek !== null
                      ? `наблюдаемый лифт ${fmtSignedPct(res.meanLiftPeek)} при истинном ${fmtSignedPct(trueLift)}`
                      : undefined
                }
              />
            ) : (
              <BigStat
                label="Наблюдаемый лифт у значимых"
                value={res.meanLiftFixed !== null ? fmtSignedPct(res.meanLiftFixed) : '—'}
                sub={`истинный ${fmtSignedPct(trueLift)}`}
              />
            )}
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <h3 className="font-semibold">
                {nullEffect
                  ? 'Доля ложных срабатываний по дням'
                  : 'Доля значимых результатов по дням'}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Синяя линия — если решение принимать только в этот день.
                {s.peek
                  ? ' Жёлтая — если смотреть каждый день и останавливаться при первом p < α: она только растёт.'
                  : ' Включи подглядывание, чтобы увидеть накопленную долю остановок.'}
              </p>
              <RateChart run={run} peek={s.peek} />
            </Card>
            <Card>
              <h3 className="font-semibold">p-value по дням в {PATHS} симуляциях</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Жёлтые линии хотя бы раз опускались ниже α (пунктир).
                {s.peek
                  ? ' Красные точки — где тест остановили бы при подглядывании.'
                  : ' Без подглядывания важен только последний день.'}{' '}
                Шкала логарифмическая.
              </p>
              <PathsChart run={run} peek={s.peek} />
            </Card>
          </div>

          <Card className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              Почему подглядывание ломает тест
            </h3>
            <p className="mt-2">
              α = 5% — это вероятность ошибки для <b>одной</b> проверки в заранее выбранный момент.
              Если смотреть на p-value каждый день, у теста {run.input.days} попыток случайно
              «пробить» порог, и вероятность хотя бы одного ложного срабатывания растёт с каждым
              днём. К тому же тест, остановленный на пике шума, завышает эффект. Лечится заранее
              зафиксированной длительностью или последовательными методами (поправки
              O’Brien–Fleming, mSPRT), где порог на каждом шаге строже.
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
