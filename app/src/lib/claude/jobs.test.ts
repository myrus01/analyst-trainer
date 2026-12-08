import { describe, expect, it, vi } from 'vitest';
import type { CaseAiGrade } from './caseGrade';
import { gradeJob, runGradeJob } from './jobs';

const GRADE: CaseAiGrade = {
  model: 'claude-opus-5-5',
  at: 1,
  verdicts: ['yes'],
  comments: [''],
  summary: '',
  nextSteps: [],
  inputTokens: 1,
  outputTokens: 1,
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('фоновые оценки Claude', () => {
  it('один запрос на ключ; результат сохраняется до того, как его увидит страница', async () => {
    const d = deferred<CaseAiGrade>();
    const run = vi.fn(() => d.promise);
    const order: string[] = [];
    const persist = vi.fn(async () => {
      order.push('persist');
    });
    const job = runGradeJob('k1', run, persist);
    // повторный запуск (например, после возврата на страницу) подхватывает тот же запрос
    expect(runGradeJob('k1', run, persist)).toBe(job);
    expect(gradeJob('k1')).toBe(job);
    expect(run).toHaveBeenCalledTimes(1);

    const seen = job.promise.then((g) => {
      order.push('page');
      return g;
    });
    d.resolve(GRADE);
    expect(await seen).toBe(GRADE);
    expect(order).toEqual(['persist', 'page']);
    expect(persist).toHaveBeenCalledWith(GRADE);
    expect(gradeJob('k1')).toBeUndefined();
  });

  it('ошибка и отмена: ничего не сохраняется, ключ освобождается', async () => {
    const d = deferred<CaseAiGrade>();
    const persist = vi.fn(async () => undefined);
    const job = runGradeJob(
      'k2',
      (signal) => {
        signal.addEventListener('abort', () => d.reject(new Error('отменено')));
        return d.promise;
      },
      persist,
    );
    job.ctrl.abort();
    await expect(job.promise).rejects.toThrow('отменено');
    expect(persist).not.toHaveBeenCalled();
    expect(gradeJob('k2')).toBeUndefined();
  });
});
