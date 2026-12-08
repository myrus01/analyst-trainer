import { TOPIC_MODULES, type TopicModule, type TrainPick } from './topics';

/** Подборка «Тренировать слабые темы»: живёт до пересборки, решённое отмечается галочкой. */
export interface TrainingSet {
  createdAt: number;
  /** Ключи слабых тем на момент сборки. */
  topics: string[];
  items: TrainPick[];
}

const KEY = 'at.training';
type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): KV | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/** Сохранённая подборка; задачи, которых больше нет в тренажёре, отбрасываются. */
export function loadTraining(
  exists: (module: TopicModule, id: string) => boolean,
  storage: KV | undefined = defaultStorage(),
): TrainingSet | undefined {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return undefined;
    const x = JSON.parse(raw) as Partial<TrainingSet>;
    if (typeof x.createdAt !== 'number' || !Array.isArray(x.items)) return undefined;
    const items = x.items.filter(
      (p): p is TrainPick =>
        typeof p?.id === 'string' &&
        (TOPIC_MODULES as string[]).includes(p.module) &&
        exists(p.module, p.id),
    );
    if (items.length === 0) return undefined;
    const topics = Array.isArray(x.topics)
      ? x.topics.filter((t): t is string => typeof t === 'string')
      : [];
    return { createdAt: x.createdAt, topics, items };
  } catch {
    return undefined; // битая запись — как будто подборки нет
  }
}

export function saveTraining(set: TrainingSet | undefined, storage = defaultStorage()): void {
  try {
    if (set) storage?.setItem(KEY, JSON.stringify(set));
    else storage?.removeItem(KEY);
  } catch {
    /* приватный режим — подборка живёт до перезагрузки */
  }
}
