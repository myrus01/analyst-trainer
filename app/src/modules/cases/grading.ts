/** Проверка задания на данных и баллы за кейс. Чистые функции — покрыты тестами. */
import type { CaseField, CaseKind } from './types';

export const CASE_MAX_SCORE = 100;
/** Баллы за задание на данных: 30 с первой проверки, −10 за каждую неудачную, но не меньше 10. */
export const DATA_POINTS = 30;
export const DATA_POINTS_MIN = 10;
export const DATA_FAIL_PENALTY = 10;

const pad = (n: number) => String(n).padStart(2, '0');

function validYmd(y: number, m: number, d: number): boolean {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** «2025-08-11», «2025-8-11», «11.08.2025» → «2025-08-11»; иначе null. */
export function normalizeDate(raw: string): string | null {
  const s = raw.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validYmd(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s);
  if (m) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validYmd(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  return null;
}

/** «2025-08», «2025-8», «08.2025», «8/2025» → «2025-08»; иначе null. */
export function normalizeMonth(raw: string): string | null {
  const s = raw.trim();
  let m = /^(\d{4})-(\d{1,2})$/.exec(s);
  if (m) {
    const [y, mo] = [Number(m[1]), Number(m[2])];
    return mo >= 1 && mo <= 12 ? `${y}-${pad(mo)}` : null;
  }
  m = /^(\d{1,2})[./](\d{4})$/.exec(s);
  if (m) {
    const [mo, y] = [Number(m[1]), Number(m[2])];
    return mo >= 1 && mo <= 12 ? `${y}-${pad(mo)}` : null;
  }
  return null;
}

/** Дни между двумя датами ГГГГ-ММ-ДД. */
export function daysApart(a: string, b: string): number {
  return Math.round(
    Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000,
  );
}

/** Нормализованное значение поля или null, если ввод не разобрать. */
export function normalizeField(f: CaseField, raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (f.type === 'date') return normalizeDate(s);
  if (f.type === 'month') return normalizeMonth(s);
  return f.options?.includes(s) ? s : null;
}

export function fieldMatches(f: CaseField, raw: string, expected: string): boolean {
  const v = normalizeField(f, raw);
  if (v === null) return false;
  if (f.type === 'date') {
    const want = normalizeDate(expected);
    return want !== null && daysApart(v, want) <= (f.tol_days ?? 0);
  }
  if (f.type === 'month') return v === normalizeMonth(expected);
  return v === expected;
}

/** Сколько полей совпало. Какие именно — не сообщаем: иначе поиск превращается в перебор. */
export function countMatches(
  fields: CaseField[],
  values: Record<string, string>,
  answers: Record<string, string>,
): number {
  return fields.filter((f) => fieldMatches(f, values[f.key] ?? '', answers[f.key] ?? '')).length;
}

export function dataPoints(solved: boolean, failedChecks: number): number {
  if (!solved) return 0;
  return Math.max(DATA_POINTS_MIN, DATA_POINTS - DATA_FAIL_PENALTY * failedChecks);
}

/**
 * Балл за кейс из 100. Разбор: доля отмеченных пунктов рубрики.
 * Кейс на данных: до 30 баллов за найденные сегмент и даты + 70 × доля пунктов рубрики.
 */
export function caseScore(opts: {
  kind: CaseKind;
  ticked: number;
  total: number;
  dataSolved?: boolean;
  dataFails?: number;
}): number {
  const share = opts.total > 0 ? Math.min(opts.ticked, opts.total) / opts.total : 0;
  if (opts.kind === 'open') return Math.round(CASE_MAX_SCORE * share);
  return (
    dataPoints(Boolean(opts.dataSolved), opts.dataFails ?? 0) +
    Math.round((CASE_MAX_SCORE - DATA_POINTS) * share)
  );
}

/** Формулировки, по которым видно род: тексты кейсов обращаются к пользователю нейтрально. */
const GENDERED = new Set(
  [
    'упомянул упомянула назвал назвала проверил проверила предложил предложила учёл учел учла',
    'нашёл нашел нашла посчитал посчитала разложил разложила сделал сделала выбрал выбрала',
    'оценил оценила сравнил сравнила указал указала описал описала разобрал разобрала понял поняла',
    'сформулировал сформулировала рассмотрел рассмотрела уточнил уточнила отметил отметила',
    'привёл привел привела забыл забыла смог смогла сам сама готов готова уверен уверена',
    'справился справилась ответил ответила',
  ]
    .join(' ')
    .split(' '),
);

/** Слова из текста, выдающие род адресата («упомянул», «сам»…). */
export function genderedWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-zа-яё]+/)
    .filter((w) => GENDERED.has(w));
}
