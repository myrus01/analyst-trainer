/**
 * Идущие оценки Claude. Запрос живёт дольше страницы: если уйти и вернуться, панель
 * подхватит ту же оценку, а результат сохранится в прогресс в любом случае.
 */
import type { CaseAiGrade } from './caseGrade';

export interface GradeJob {
  promise: Promise<CaseAiGrade>;
  ctrl: AbortController;
  startedAt: number;
}

const jobs = new Map<string, GradeJob>();

export const gradeJob = (key: string): GradeJob | undefined => jobs.get(key);

/**
 * Запускает оценку, если по этому ключу ещё ничего не идёт. persist сохраняет результат
 * в прогресс — он не зависит от того, открыта ли страница.
 */
export function runGradeJob(
  key: string,
  run: (signal: AbortSignal) => Promise<CaseAiGrade>,
  persist: (g: CaseAiGrade) => Promise<void>,
): GradeJob {
  const running = jobs.get(key);
  if (running) return running;
  const ctrl = new AbortController();
  const promise = run(ctrl.signal)
    .then(async (g) => {
      await persist(g);
      return g;
    })
    .finally(() => jobs.delete(key));
  // ошибку покажет открытая панель; если страницу закрыли — не шумим в консоли
  promise.catch(() => undefined);
  const job: GradeJob = { promise, ctrl, startedAt: Date.now() };
  jobs.set(key, job);
  return job;
}
