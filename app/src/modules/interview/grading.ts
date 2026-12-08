/** Проверка завершённого собеседования: SQL — в DuckDB против эталона, остальное — по формулам. */
import { engine } from '../../lib/engine/browserEngine';
import { compareResults } from '../../lib/sql/compare';
import { resultHash } from '../../lib/sql/hash';
import { loadSolution, TEMPLATE_BY_ID } from '../probability/templates';
import { getReference } from '../sql/reference';
import { TASK_BY_ID } from '../sql/tasks';
import type { SqlTask } from '../sql/types';
import { gradeAb, makeAbQuestion } from './ab';
import { caseAnswered, caseResult, gradeProb, isBlankSql, scoreResult } from './session';
import type { MockAttempt } from './store';
import { BLOCKS, type BlockResult, type MockSession } from './types';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const short = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n)}…` : s);

interface SqlGrade {
  ok: boolean;
  note: string;
  /** Запрос выполнялся — проверка идёт в статистику. */
  checked: boolean;
}

export async function gradeSql(task: SqlTask, sql: string): Promise<SqlGrade> {
  try {
    await engine.ensure();
  } catch (e) {
    return { ok: false, note: `не удалось запустить DuckDB: ${short(errText(e))}`, checked: false };
  }
  let user;
  try {
    user = await engine.query(sql);
  } catch (e) {
    return { ok: false, note: `запрос с ошибкой: ${short(errText(e))}`, checked: true };
  }
  if ((await resultHash(user, task.ordered)) === task.expected_result_hash) {
    return { ok: true, note: 'результат совпал с эталоном', checked: true };
  }
  try {
    const ref = await getReference(task);
    const outcome = compareResults(user, ref.result, task.ordered);
    return {
      ok: outcome.ok,
      note: outcome.ok ? 'результат совпал с эталоном' : outcome.message,
      checked: true,
    };
  } catch {
    return { ok: false, note: 'результат не совпал с эталоном', checked: true };
  }
}

/**
 * Оценки по блокам и проверки для статистики. Кейс остаётся «ждёт самопроверки»:
 * баллы за него — после отметок по рубрике в отчёте.
 */
export async function gradeSession(
  s: MockSession,
): Promise<{ session: MockSession; attempts: MockAttempt[] }> {
  const results: BlockResult[] = [];
  const attempts: MockAttempt[] = [];
  for (const [i, b] of s.blocks.entries()) {
    const max = BLOCKS[i].points;
    const elapsedMs = s.spentMs[i] ?? 0;
    const empty: BlockResult = { points: 0, max, status: 'empty', note: 'нет ответа' };
    if (b.kind === 'sql') {
      const task = TASK_BY_ID.get(b.taskId);
      if (!task || isBlankSql(b.sql)) {
        results.push(empty);
        continue;
      }
      const g = await gradeSql(task, b.sql);
      results.push({ points: g.ok ? max : 0, max, status: g.ok ? 'ok' : 'wrong', note: g.note });
      if (g.checked) {
        attempts.push({
          module: 'sql',
          taskId: task.id,
          correct: g.ok,
          elapsedMs,
          level: task.level,
          tags: task.tags,
        });
      }
    } else if (b.kind === 'prob') {
      const tpl = TEMPLATE_BY_ID.get(b.templateId);
      if (!tpl) {
        results.push(empty);
        continue;
      }
      const g = gradeProb(tpl, await loadSolution(tpl), b);
      results.push(scoreResult(max, g));
      if (g.answered) {
        attempts.push({
          module: 'probability',
          taskId: tpl.id,
          correct: g.correct === g.total,
          elapsedMs,
          level: tpl.level,
          tags: [tpl.topic],
        });
      }
    } else if (b.kind === 'ab') {
      results.push(scoreResult(max, gradeAb(makeAbQuestion(b.type, b.seed), b.inputs, b.choice)));
    } else {
      // самопроверка кейса уже была — её оценка остаётся при повторной проверке остальных блоков
      const prev = s.results?.[i];
      results.push(
        s.caseTicked !== undefined && prev ? prev : caseResult(max, caseAnswered(b), undefined, 0),
      );
    }
  }
  return { session: { ...s, results }, attempts };
}
