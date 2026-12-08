import { useMemo, useState } from 'react';
import { Markdown } from '../../components/Markdown';
import { Button, Card, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import { TREES } from './content';
import {
  baseLeafValues,
  evaluateTree,
  formatChange,
  formatNodeValue,
  isLeaf,
  isolatedEffects,
  relChange,
  type Values,
} from './tree';
import type { MetricTree, TreeNode } from './types';

/** Цвет изменения: зелёный — к лучшему, красный — к худшему (у CAC лучше вниз). */
function changeClass(n: TreeNode, r: number): string {
  if (!Number.isFinite(r) || Math.abs(r) < 0.0005) return 'text-slate-400';
  const good = r > 0 === (n.better !== 'down');
  return good ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400';
}

const round = (x: number) => Number(x.toFixed(6));

function LeafControl({
  node,
  value,
  onChange,
}: {
  node: TreeNode;
  value: number;
  onChange: (x: number) => void;
}) {
  const k = node.format === 'pct' ? 100 : 1;
  const [text, setText] = useState<string | null>(null);
  const min = node.min as number;
  const max = node.max as number;
  const suffix = node.format === 'pct' ? '%' : node.unit === '$' ? '' : (node.unit ?? '');
  return (
    <div className="mt-2 flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={node.step}
        value={value}
        onChange={(e) => {
          setText(null);
          onChange(Number(e.target.value));
        }}
        className="min-w-0 flex-1 accent-indigo-600"
        aria-label={node.label}
      />
      <label className="flex shrink-0 items-center gap-1 text-sm text-slate-500 dark:text-slate-400">
        {node.unit === '$' && '$'}
        <input
          type="number"
          inputMode="decimal"
          step="any"
          min={round(min * k)}
          max={round(max * k)}
          value={text ?? String(round(value * k))}
          onChange={(e) => {
            setText(e.target.value);
            const x = Number(e.target.value.replace(',', '.')) / k;
            if (e.target.value.trim() !== '' && Number.isFinite(x) && x >= min && x <= max) {
              onChange(x);
            }
          }}
          onBlur={() => setText(null)}
          className="w-24 rounded-md border border-slate-300 bg-white px-2 py-1 text-right text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          aria-label={`${node.label}, значение`}
        />
        {suffix}
      </label>
    </div>
  );
}

interface TreeCtx {
  byId: Map<string, TreeNode>;
  values: Values;
  current: Values;
  base: Values;
  setLeaf: (id: string, x: number) => void;
}

function NodeRow({ id, ctx }: { id: string; ctx: TreeCtx }) {
  const n = ctx.byId.get(id) as TreeNode;
  const v = ctx.current[id];
  const r = relChange(v, ctx.base[id]);
  const leaf = isLeaf(n);
  return (
    <li>
      <div
        className={cx(
          'rounded-lg border px-3 py-2',
          leaf
            ? 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
            : 'border-transparent bg-slate-50 dark:bg-slate-800/60',
        )}
      >
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">{n.label}</span>
          {n.display && (
            <span className="text-xs text-slate-500 dark:text-slate-400">= {n.display}</span>
          )}
          <span className="ml-auto font-semibold whitespace-nowrap tabular-nums">
            {formatNodeValue(n, v)}
          </span>
          <span className={cx('w-14 text-right text-xs tabular-nums', changeClass(n, r))}>
            {formatChange(r)}
          </span>
        </div>
        {n.hint && <div className="text-xs text-slate-500 dark:text-slate-400">{n.hint}</div>}
        {leaf && (
          <LeafControl node={n} value={ctx.values[id]} onChange={(x) => ctx.setLeaf(id, x)} />
        )}
      </div>
      {n.children && n.children.length > 0 && (
        <ul className="mt-2 ml-3 space-y-2 border-l-2 border-slate-200 pl-3 sm:ml-5 sm:pl-4 dark:border-slate-800">
          {n.children.map((c) => (
            <NodeRow key={c} id={c} ctx={ctx} />
          ))}
        </ul>
      )}
    </li>
  );
}

function TreeView({ tree }: { tree: MetricTree }) {
  const baseLeaves = useMemo(() => baseLeafValues(tree), [tree]);
  const [values, setValues] = useState<Values>(baseLeaves);
  const [preset, setPreset] = useState<string | null>(null);
  const byId = useMemo(() => new Map(tree.nodes.map((n) => [n.id, n])), [tree]);
  const base = useMemo(() => evaluateTree(tree, baseLeaves), [tree, baseLeaves]);
  const current = useMemo(() => evaluateTree(tree, values), [tree, values]);
  const effects = useMemo(
    () => isolatedEffects(tree, baseLeaves, values),
    [tree, baseLeaves, values],
  );
  const root = byId.get(tree.root) as TreeNode;
  const total = relChange(current[tree.root], base[tree.root]);
  const changed = Object.keys(effects);
  const ctx: TreeCtx = {
    byId,
    values,
    current,
    base,
    setLeaf: (id, x) => {
      setPreset(null);
      setValues((v) => ({ ...v, [id]: x }));
    },
  };

  return (
    <div className="space-y-4">
      <Card>
        <Markdown>{tree.description}</Markdown>
      </Card>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <ul className="space-y-2">
            <NodeRow id={tree.root} ctx={ctx} />
          </ul>
        </Card>
        <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Card>
            <div className="text-sm text-slate-500 dark:text-slate-400">{root.label}</div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
              <span className="text-3xl font-semibold tabular-nums">
                {formatNodeValue(root, current[tree.root])}
              </span>
              <span className={cx('text-lg font-semibold tabular-nums', changeClass(root, total))}>
                {formatChange(total)}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              база: {formatNodeValue(root, base[tree.root])}
            </div>
          </Card>

          {tree.presets && tree.presets.length > 0 && (
            <Card>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">Сценарии</h2>
                <Button
                  variant="ghost"
                  className="ml-auto px-2 py-1 text-xs"
                  onClick={() => {
                    setValues(baseLeaves);
                    setPreset(null);
                  }}
                  disabled={changed.length === 0}
                >
                  Сбросить
                </Button>
              </div>
              <div className="mt-2 space-y-2">
                {tree.presets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setValues({ ...baseLeaves, ...p.values });
                      setPreset(p.label);
                    }}
                    aria-pressed={preset === p.label}
                    className={cx(
                      'block w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors',
                      preset === p.label
                        ? 'border-indigo-400 bg-indigo-50 dark:border-indigo-600 dark:bg-indigo-950/50'
                        : 'border-slate-200 hover:border-indigo-300 dark:border-slate-700 dark:hover:border-indigo-700',
                    )}
                  >
                    <span className="font-medium">{p.label}</span>
                    {p.description && (
                      <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                        {p.description}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </Card>
          )}

          <Card>
            <h2 className="text-sm font-semibold">Вклад каждого изменения</h2>
            {changed.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                Подвигай любой лист дерева или выбери сценарий — здесь появится, как каждое
                изменение по отдельности двигает {root.label}.
              </p>
            ) : (
              <>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {changed.map((id) => {
                    const n = byId.get(id) as TreeNode;
                    return (
                      <li key={id} className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-medium">{n.label}</span>
                        <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {formatNodeValue(n, baseLeaves[id])} → {formatNodeValue(n, values[id])}
                        </span>
                        <span
                          className={cx(
                            'ml-auto font-semibold tabular-nums',
                            changeClass(root, effects[id]),
                          )}
                        >
                          {root.label} {formatChange(effects[id])}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-2 flex items-baseline border-t border-slate-200 pt-2 text-sm dark:border-slate-800">
                  <span className="font-medium">Все вместе</span>
                  <span
                    className={cx('ml-auto font-semibold tabular-nums', changeClass(root, total))}
                  >
                    {root.label} {formatChange(total)}
                  </span>
                </div>
                {changed.length > 1 && (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    В произведении эффекты перемножаются, а не складываются: (1 + a)(1 + b) − 1.
                    Поэтому сумма отдельных вкладов не равна итогу.
                  </p>
                )}
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

export function TreeTab() {
  const [id, setId] = useState(TREES[0]?.id);
  const tree = TREES.find((t) => t.id === id) ?? TREES[0];
  if (!tree) return null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {TREES.map((t) => (
          <Tag key={t.id} active={t.id === tree.id} onClick={() => setId(t.id)}>
            {t.title}
          </Tag>
        ))}
      </div>
      <TreeView key={tree.id} tree={tree} />
    </div>
  );
}
