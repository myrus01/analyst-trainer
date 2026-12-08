/** Дерево метрик: вычисление узлов по значениям листьев и изолированный эффект каждого листа. */
import { evalExpr } from '../../lib/expr';
import type { MetricTree, TreeNode } from './types';

export type Values = Record<string, number>;

export const isLeaf = (n: TreeNode) => !n.formula;

export const treeLeaves = (tree: MetricTree) => tree.nodes.filter(isLeaf);

export function baseLeafValues(tree: MetricTree): Values {
  return Object.fromEntries(treeLeaves(tree).map((n) => [n.id, n.value ?? NaN]));
}

/** Значения всех узлов дерева при заданных значениях листьев (не заданные — базовые). */
export function evaluateTree(tree: MetricTree, leafValues: Values): Values {
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const out: Values = {};
  const visit = (id: string, path: Set<string>): number => {
    if (Object.hasOwn(out, id)) return out[id];
    const n = byId.get(id);
    if (!n) throw new Error(`нет узла ${id}`);
    if (path.has(id)) throw new Error(`цикл через узел ${id}`);
    let v: number;
    if (!n.formula) v = leafValues[id] ?? n.value ?? NaN;
    else {
      path.add(id);
      const env: Values = {};
      for (const c of n.children ?? []) env[c] = visit(c, path);
      path.delete(id);
      v = evalExpr(n.formula, env);
    }
    out[id] = v;
    return v;
  };
  for (const n of tree.nodes) visit(n.id, new Set());
  return out;
}

/** Относительное изменение x к базе: 0,1 = +10%. */
export function relChange(x: number, base: number): number {
  if (base === 0) return x === 0 ? 0 : Number.NaN;
  return x / base - 1;
}

/**
 * Эффект каждого изменённого листа по отдельности: насколько изменился бы корень,
 * если бы поменялся только этот лист, а остальные остались базовыми.
 */
export function isolatedEffects(tree: MetricTree, base: Values, current: Values): Values {
  const root0 = evaluateTree(tree, base)[tree.root];
  const out: Values = {};
  for (const leaf of treeLeaves(tree)) {
    if (current[leaf.id] === base[leaf.id]) continue;
    const v = evaluateTree(tree, { ...base, [leaf.id]: current[leaf.id] })[tree.root];
    out[leaf.id] = relChange(v, root0);
  }
  return out;
}

function compact(x: number, digits: number): string {
  const abs = Math.abs(x);
  const f = (v: number, d: number) => v.toLocaleString('ru-RU', { maximumFractionDigits: d });
  if (abs >= 1e9) return `${f(x / 1e9, 2)} млрд`;
  if (abs >= 1e6) return `${f(x / 1e6, 2)} млн`;
  return f(x, digits);
}

/** Значение узла для показа: 3,5% · $0,80 · 84 млн ₸ · 120 000 чел. */
export function formatNodeValue(n: Pick<TreeNode, 'format' | 'unit'>, x: number): string {
  if (!Number.isFinite(x)) return '—';
  const unit = n.unit ? ` ${n.unit}` : '';
  switch (n.format) {
    case 'pct':
      return `${(x * 100).toLocaleString('ru-RU', { maximumFractionDigits: Math.abs(x) < 0.1 ? 2 : 1 })}%`;
    case 'int':
      return `${compact(Math.round(x), 0)}${unit}`;
    case 'money': {
      const s =
        Math.abs(x) >= 1000
          ? compact(x, 0)
          : x.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return n.unit === '$' ? `$${s}` : `${s}${unit}`;
    }
    default:
      return `${x.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}${unit}`;
  }
}

/** «+12,5%» / «−3%» / «0%». */
export function formatChange(r: number): string {
  if (!Number.isFinite(r)) return '—';
  const pct = r * 100;
  if (Math.abs(pct) < 0.05) return '0%';
  const s = Math.abs(pct).toLocaleString('ru-RU', {
    maximumFractionDigits: Math.abs(pct) < 10 ? 1 : 0,
  });
  return `${pct > 0 ? '+' : '−'}${s}%`;
}
