import { useEffect, useState } from 'react';
import { loadSolution } from '../probability/templates';
import type { ProbSolution, ProbTemplate } from '../probability/types';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Расшифрованное решение шаблона: формулы ответов, варианты выбора и разбор. */
export function useProbSolution(tpl: ProbTemplate | undefined) {
  const [sol, setSol] = useState<ProbSolution | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!tpl) return;
    let alive = true;
    loadSolution(tpl).then(
      (s) => alive && setSol(s),
      (e: unknown) => alive && setError(errText(e)),
    );
    return () => {
      alive = false;
    };
  }, [tpl]);
  return { sol, error };
}
