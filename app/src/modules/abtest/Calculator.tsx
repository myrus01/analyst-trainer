import { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../../components/ui';
import { normPpf } from '../../lib/stats/distributions';
import { mdeForN1, sampleSize } from '../../lib/stats/power';
import { plural } from '../../lib/format';
import {
  check,
  fmtCompact,
  fmtInt,
  fmtNum,
  fmtPct,
  logTicks,
  parseNum,
  parsePct,
  useChartColors,
  usePersistentState,
  type Parsed,
} from './lib';
import { BigStat, ChartTooltipBox, NumField, Segmented } from './ui';

type MdeMode = 'abs' | 'rel';
type Sides = 'two' | 'one';

const DEFAULTS = {
  p0: '10',
  mde: '1',
  mdeMode: 'abs' as MdeMode,
  alpha: '5',
  power: '80',
  sides: 'two' as Sides,
  traffic: '5000',
  ratio: '1',
};

/** Число для поля ввода: без разрядных пробелов, с запятой. */
const toInput = (x: number) => String(Number(x.toFixed(4))).replace('.', ',');

interface Design {
  p0: number;
  p1: number;
  alpha: number;
  power: number;
  ratio: number;
  traffic: number;
  twoSided: boolean;
  mdeMode: MdeMode;
}

/** Абсолютный эффект → единицы, в которых пользователь задаёт MDE. */
const toUnit = (d: Design, abs: number) => (d.mdeMode === 'abs' ? 100 * abs : (100 * abs) / d.p0);

function parseInputs(s: typeof DEFAULTS) {
  const p0 = check(parsePct(s.p0), (v) => v > 0 && v < 1, 'Конверсия — от 0 до 100%');
  const mde = check(parsePct(s.mde), (v) => v > 0, 'MDE должен быть больше нуля');
  const alpha = check(parsePct(s.alpha), (v) => v > 0 && v < 0.5, 'α — от 0 до 50%');
  const power = check(parsePct(s.power), (v) => v > 0.5 && v < 1, 'Мощность — от 50 до 100%');
  const traffic = check(parseNum(s.traffic), (v) => v >= 1, 'Нужен хотя бы 1 пользователь в день');
  const ratio = check(
    parseNum(s.ratio),
    (v) => v >= 0.05 && v <= 20,
    'Соотношение — от 0,05 до 20',
  );
  let p1: Parsed | undefined;
  if (p0.ok && mde.ok) {
    const v = s.mdeMode === 'abs' ? p0.value + mde.value : p0.value * (1 + mde.value);
    p1 =
      v < 1
        ? { ok: true, value: v }
        : { ok: false, error: 'С таким MDE конверсия теста выходит за 100%' };
  }
  const design: Design | null =
    p0.ok && p1?.ok && alpha.ok && power.ok && traffic.ok && ratio.ok
      ? {
          p0: p0.value,
          p1: p1.value,
          alpha: alpha.value,
          power: power.value,
          ratio: ratio.value,
          traffic: traffic.value,
          twoSided: s.sides === 'two',
          mdeMode: s.mdeMode,
        }
      : null;
  return { p0, mde, alpha, power, traffic, ratio, p1, design };
}

function MdeChart({ d, n1 }: { d: Design; n1: number }) {
  const c = useChartColors();
  const unit = d.mdeMode === 'abs' ? 'п.п.' : '%';
  const data = useMemo(() => {
    const out: { n: number; mde: number }[] = [];
    for (let k = -16; k <= 16; k++) {
      const n = n1 * 2 ** (k / 4);
      if (n < 10) continue;
      const m = mdeForN1(d.p0, n, d.alpha, d.power, d.ratio, d.twoSided);
      if (Number.isFinite(m)) out.push({ n, mde: toUnit(d, m) });
    }
    return out;
  }, [d, n1]);
  if (data.length < 2) return null;
  const minN = data[0].n;
  const maxN = data[data.length - 1].n;
  const current = toUnit(d, d.p1 - d.p0);
  const daysFor = (n: number) => Math.ceil((n * (1 + d.ratio)) / d.traffic);

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 16, bottom: 22, left: 4 }}>
          <CartesianGrid stroke={c.grid} strokeDasharray="3 3" />
          <XAxis
            dataKey="n"
            type="number"
            scale="log"
            domain={[minN, maxN]}
            ticks={logTicks(minN, maxN)}
            tickFormatter={fmtCompact}
            stroke={c.axis}
            tick={{ fill: c.text, fontSize: 12 }}
            label={{
              value: 'пользователей в контроле (лог. шкала)',
              position: 'insideBottom',
              offset: -14,
              fill: c.text,
              fontSize: 12,
            }}
            allowDataOverflow
          />
          <YAxis
            dataKey="mde"
            stroke={c.axis}
            tick={{ fill: c.text, fontSize: 12 }}
            tickFormatter={(v: number) => fmtNum(v, v === 0 ? 0 : v < 1 ? 2 : 1)}
            width={52}
            label={{
              value: `MDE, ${unit}`,
              angle: -90,
              position: 'insideLeft',
              fill: c.text,
              fontSize: 12,
              dx: 4,
            }}
          />
          <Tooltip
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as { n: number; mde: number } | undefined;
              if (!active || !p) return null;
              return (
                <ChartTooltipBox>
                  <div>
                    Контроль: <b>{fmtInt(Math.ceil(p.n))}</b>
                    {d.ratio !== 1 && <> · тест: {fmtInt(Math.ceil(p.n * d.ratio))}</>}
                  </div>
                  <div>
                    MDE: <b>{fmtNum(p.mde, 2)}</b> {unit}
                  </div>
                  <div className="text-slate-500">≈ {daysFor(p.n)} дн. при текущем трафике</div>
                </ChartTooltipBox>
              );
            }}
          />
          <ReferenceLine x={n1} stroke={c.secondary} strokeDasharray="4 4" />
          <ReferenceLine y={current} stroke={c.secondary} strokeDasharray="4 4" />
          <Line
            type="monotone"
            dataKey="mde"
            stroke={c.primary}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          <ReferenceDot x={n1} y={current} r={5} fill={c.secondary} stroke="none" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function Calculator() {
  const [s, set] = usePersistentState('at.ab.calc', DEFAULTS);

  const { p0, mde, alpha, power, traffic, ratio, p1, design } = useMemo(() => parseInputs(s), [s]);
  const res = useMemo(
    () =>
      design &&
      sampleSize({
        p0: design.p0,
        p1: design.p1,
        alpha: design.alpha,
        power: design.power,
        ratio: design.ratio,
        alternative: design.twoSided ? 'two-sided' : 'one-sided',
      }),
    [design],
  );

  const switchMode = (mode: MdeMode) => {
    if (mode === s.mdeMode) return;
    if (p0.ok && mde.ok) {
      const v = mode === 'rel' ? mde.value / p0.value : mde.value * p0.value;
      set({ mdeMode: mode, mde: toInput(100 * v) });
    } else set({ mdeMode: mode });
  };

  const total = res ? res.n1 + res.n2 : 0;
  const days = res && design ? Math.ceil(total / design.traffic) : 0;
  const weeks = Math.ceil(days / 7);
  const za = design ? normPpf(1 - (design.twoSided ? design.alpha / 2 : design.alpha)) : 0;
  const zb = design ? normPpf(design.power) : 0;
  const zaLabel = design?.twoSided ? 'z₁₋α/₂' : 'z₁₋α';

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <h2 className="font-semibold">Параметры теста</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-2">
            <NumField
              label="Базовая конверсия"
              value={s.p0}
              onChange={(v) => set({ p0: v })}
              parsed={p0}
              suffix={<span className="text-sm text-slate-500">%</span>}
            />
            <div>
              <NumField
                label="MDE — минимальный эффект"
                value={s.mde}
                onChange={(v) => set({ mde: v })}
                parsed={p1 && !p1.ok ? p1 : mde}
                suffix={
                  <Segmented
                    size="sm"
                    ariaLabel="Единицы MDE"
                    value={s.mdeMode}
                    onChange={switchMode}
                    options={[
                      { value: 'abs', label: 'п.п.', title: 'Абсолютный: процентные пункты' },
                      { value: 'rel', label: '%', title: 'Относительный: % от базовой конверсии' },
                    ]}
                  />
                }
                hint={
                  design &&
                  `p₁ = ${fmtPct(design.p1, 2)}: ${s.mdeMode === 'abs' ? `+${fmtPct((design.p1 - design.p0) / design.p0)} относительно` : `+${fmtNum(100 * (design.p1 - design.p0), 2)} п.п.`}`
                }
              />
            </div>
            <NumField
              label="Уровень значимости α"
              value={s.alpha}
              onChange={(v) => set({ alpha: v })}
              parsed={alpha}
              suffix={<span className="text-sm text-slate-500">%</span>}
              hint="Доля ложноположительных при нулевом эффекте"
            />
            <NumField
              label="Мощность 1 − β"
              value={s.power}
              onChange={(v) => set({ power: v })}
              parsed={power}
              suffix={<span className="text-sm text-slate-500">%</span>}
              hint="Шанс увидеть эффект размером MDE"
            />
            <NumField
              label="Трафик в день (обе группы)"
              value={s.traffic}
              onChange={(v) => set({ traffic: v })}
              parsed={traffic}
              width="w-32"
              suffix={<span className="text-sm text-slate-500">польз.</span>}
            />
            <NumField
              label="Тест : контроль"
              value={s.ratio}
              onChange={(v) => set({ ratio: v })}
              parsed={ratio}
              width="w-20"
              suffix={<span className="text-sm text-slate-500">: 1</span>}
              hint="1 — поровну; 0,25 — в тест 20% трафика"
            />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Гипотеза</span>
            <Segmented
              ariaLabel="Гипотеза"
              value={s.sides}
              onChange={(v) => set({ sides: v })}
              options={[
                { value: 'two', label: 'двусторонняя' },
                { value: 'one', label: 'односторонняя' },
              ]}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Односторонняя проверяет только рост — выборка меньше, но падение метрики тест «не
            заметит». По умолчанию в продуктовых командах — двусторонняя.
          </p>
        </Card>

        <Card>
          <h2 className="font-semibold">Результат</h2>
          {res && design && Number.isFinite(res.n1Exact) ? (
            <>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {design.ratio === 1 ? (
                  <BigStat label="На группу" value={fmtInt(res.n1)} sub="пользователей" />
                ) : (
                  <BigStat
                    label="Контроль / тест"
                    value={
                      <>
                        {fmtInt(res.n1)} <span className="text-slate-400">/</span> {fmtInt(res.n2)}
                      </>
                    }
                    sub="пользователей"
                  />
                )}
                <BigStat label="Всего в тесте" value={fmtInt(total)} sub="пользователей" />
                <BigStat
                  label="Длительность"
                  value={`${fmtInt(days)} ${plural(days, 'день', 'дня', 'дней')}`}
                  sub={
                    days < 7
                      ? 'меньше недели — всё равно держи 7 дней из-за недельной сезонности'
                      : `≈ ${weeks} ${plural(weeks, 'неделя', 'недели', 'недель')} — округли до полных недель`
                  }
                  tone={days > 56 ? 'warn' : 'default'}
                />
                <BigStat
                  label="Классическая формула"
                  value={fmtInt(Math.ceil(res.n1Classic - 1e-9))}
                  sub={`через дисперсии долей · ${fmtNum((100 * (res.n1Classic - res.n1Exact)) / res.n1Exact, 2)}% к statsmodels`}
                />
              </div>
              {days > 56 && (
                <p className="mt-3 text-sm text-amber-800 dark:text-amber-300">
                  Больше 8 недель: эффект новизны, сезонность и утечка пользователей между группами
                  исказят результат. Увеличь MDE или трафик либо выбери более чувствительную
                  метрику.
                </p>
              )}

              <div className="mt-4 rounded-lg bg-slate-50 p-3 font-mono text-[13px] leading-6 dark:bg-slate-800/60">
                <div className="mb-1 font-sans text-xs text-slate-500 dark:text-slate-400">
                  Как в statsmodels: NormalIndPower + размер эффекта Коэна h
                </div>
                <div>
                  h = 2·arcsin√p₁ − 2·arcsin√p₀ = 2·arcsin√{fmtNum(design.p1, 4)} − 2·arcsin√
                  {fmtNum(design.p0, 4)} = <b>{fmtNum(res.h, 4)}</b>
                </div>
                <div>
                  n₁ = ({zaLabel} + z₁₋β)² · (1 + 1/r) / h² = ({fmtNum(za, 3)} + {fmtNum(zb, 3)})² ·{' '}
                  {fmtNum(1 + 1 / design.ratio, 2)} / {fmtNum(res.h, 4)}² ≈ {fmtNum(res.n1Exact, 1)}{' '}
                  → <b>{fmtInt(res.n1)}</b>
                </div>
                {design.ratio !== 1 && (
                  <div>
                    n₂ = r · n₁ = {fmtNum(design.ratio, 2)} · {fmtInt(res.n1)} →{' '}
                    <b>{fmtInt(res.n2)}</b>
                  </div>
                )}
                <div>
                  дни = ⌈(n₁ + n₂) / трафик⌉ = ⌈{fmtInt(total)} / {fmtInt(design.traffic)}⌉ ={' '}
                  <b>{fmtInt(days)}</b>
                </div>
              </div>
            </>
          ) : (
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
              Исправь параметры слева — результат пересчитается сразу.
            </p>
          )}
        </Card>
      </div>

      {res && design && Number.isFinite(res.n1Exact) && (
        <Card>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">MDE и размер выборки</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Вдвое меньший эффект требует вчетверо больше пользователей: n ∝ 1/MDE²
            </span>
          </div>
          <MdeChart d={design} n1={res.n1} />
        </Card>
      )}
    </div>
  );
}
