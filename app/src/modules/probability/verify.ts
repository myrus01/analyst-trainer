/** Самопроверка шаблона: формулы, контрольные примеры, генерация и подстановка во множестве вариантов. */
import {
  expectedAnswers,
  generateVariant,
  renderText,
  solveVariant,
  textExpressions,
  validateTemplate,
} from './engine';
import { exprVariables } from '../../lib/expr';
import type { ProbSolution, ProbTemplate } from './types';

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(1e-12, 1e-9 * Math.abs(b));
}

export function verifyTemplate(
  tpl: ProbTemplate,
  sol: ProbSolution,
  opts: { variants?: number; draft?: boolean } = {},
): string[] {
  const errs = validateTemplate(tpl, sol, { draft: opts.draft });
  if (errs.length) return errs;

  for (const [i, c] of (sol.checks ?? []).entries()) {
    try {
      const got = expectedAnswers(sol, c.params);
      for (const [k, v] of Object.entries(c.expect)) {
        if (!close(got[k], v)) errs.push(`check #${i + 1}: ${k} = ${got[k]}, ожидалось ${v}`);
      }
    } catch (e) {
      errs.push(`check #${i + 1}: ${(e as Error).message}`);
    }
  }
  const texts = [tpl.question, tpl.hint ?? '', sol.steps];
  const n = opts.variants ?? 200;
  for (let seed = 1; seed <= n && errs.length < 5; seed++) {
    try {
      const v = generateVariant(tpl, seed, sol);
      const env = solveVariant(sol, v.params);
      if (tpl.kind === 'numeric') {
        for (const f of tpl.answers) {
          const x = env[f.key];
          if (!Number.isFinite(x)) errs.push(`seed ${seed}: ответ ${f.key} = ${x}`);
          if (f.kind === 'prob' && (x < -1e-12 || x > 1 + 1e-12)) {
            errs.push(`seed ${seed}: вероятность ${f.key} = ${x} вне [0, 1]`);
          }
          if (f.kind === 'int' && !Number.isInteger(x)) {
            errs.push(`seed ${seed}: ${f.key} = ${x} не целое`);
          }
        }
      } else {
        const shown = v.options ?? [];
        const right = shown.filter((i) => sol.options?.[i]?.correct).length;
        if (
          shown.length !== tpl.choice.correct + tpl.choice.wrong ||
          right !== tpl.choice.correct
        ) {
          errs.push(`seed ${seed}: неверный набор вариантов`);
        }
      }
      const all = [...texts, ...(sol.options ?? []).flatMap((o) => [o.text, o.why])];
      for (const t of all) {
        const out = renderText(t, env, { strict: true });
        if (/NaN|undefined|\{\{|\}\}/.test(out)) {
          errs.push(`seed ${seed}: плохая подстановка в «${out.slice(0, 80)}…»`);
          break;
        }
      }
    } catch (e) {
      errs.push(`seed ${seed}: ${(e as Error).message}`);
    }
  }
  // все выражения в текстах (и в невыпавших ветках условий) ссылаются только на известные имена
  const known = new Set([
    ...tpl.params.map((p) => p.name),
    ...Object.keys(sol.derived ?? {}),
    ...Object.keys(sol.answers ?? {}),
  ]);
  for (const t of [...texts, ...(sol.options ?? []).flatMap((o) => [o.text, o.why])]) {
    for (const e of textExpressions(t)) {
      try {
        const unknown = exprVariables(e).filter((v) => !known.has(v));
        if (unknown.length) errs.push(`«{{${e}}}»: неизвестные имена ${unknown.join(', ')}`);
      } catch (err) {
        errs.push(`«{{${e}}}»: ${(err as Error).message}`);
      }
    }
  }
  return errs;
}
