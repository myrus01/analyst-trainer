import { engine } from '../../lib/engine/browserEngine';
import { unsealText } from '../../lib/crypto';
import { resultHash } from '../../lib/sql/hash';
import type { QueryResult } from '../../lib/sql/types';
import { solutionSalt, type SqlTask } from './types';

export interface Reference {
  result: QueryResult;
  /** Хэш эталона совпадает с expected_result_hash (данные не перегенерированы). */
  hashOk: boolean;
}

const cache = new Map<string, Promise<Reference>>();

export function revealSolution(task: SqlTask): Promise<string> {
  return unsealText(task.solution_enc, solutionSalt(task.id));
}

/** Эталонный результат: расшифровываем запрос и выполняем его в том же движке (кэш на сессию). */
export function getReference(task: SqlTask): Promise<Reference> {
  let p = cache.get(task.id);
  if (!p) {
    p = revealSolution(task)
      .then((sql) => engine.query(sql))
      .then(async (result) => ({
        result,
        hashOk: (await resultHash(result, task.ordered)) === task.expected_result_hash,
      }));
    cache.set(task.id, p);
    p.catch(() => cache.delete(task.id));
  }
  return p;
}
