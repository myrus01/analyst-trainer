/**
 * Оценка письменного ответа на кейс по рубрике через Claude API.
 *
 * SDK грузится лениво — отдельным чанком, только когда пользователь нажимает «Оценить».
 * Запрос уходит напрямую из браузера на api.anthropic.com с ключом пользователя.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { modelInfo } from './config';

export type Verdict = 'yes' | 'partial' | 'no';

export interface CaseGradeInput {
  title: string;
  situation: string;
  dataTask?: string;
  rubric: string[];
  reference: string;
  /** Разделы ответа в порядке формы: заголовок и текст. */
  sections: { title: string; text: string }[];
}

/** Итог оценки — сохраняется в прогрессе рядом с ответом. */
export interface CaseAiGrade {
  /** Модель, которая выдала ответ (после отказа выбранной — резервная). */
  model: string;
  at: number;
  /** Вердикт по каждому пункту рубрики; null — модель пропустила пункт. */
  verdicts: (Verdict | null)[];
  comments: string[];
  summary: string;
  nextSteps: string[];
  inputTokens: number;
  outputTokens: number;
  /** Стоимость запроса, $; нет — цена модели неизвестна. */
  costUsd?: number;
  /** Ответ выдала резервная модель после отказа выбранной. */
  fallback?: boolean;
}

export type ClaudeErrorKind =
  | 'no-key'
  | 'auth'
  | 'billing'
  | 'permission'
  | 'not-found'
  | 'rate-limit'
  | 'overloaded'
  | 'server'
  | 'bad-request'
  | 'timeout'
  | 'network'
  | 'aborted'
  | 'refusal'
  | 'max-tokens'
  | 'parse'
  | 'unknown';

export class ClaudeError extends Error {
  readonly kind: ClaudeErrorKind;
  constructor(kind: ClaudeErrorKind, message: string) {
    super(message);
    this.name = 'ClaudeError';
    this.kind = kind;
  }
}

export const API_URL = 'https://api.anthropic.com';
export const MAX_TOKENS = 16000;
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const TIMEOUT_MS = 180_000;

export const GRADE_SYSTEM = [
  'Ты — интервьюер на собеседованиях продуктовых аналитиков. Ты проверяешь письменный ответ кандидата на продуктовый кейс по рубрике и даёшь обратную связь, которая помогает тренироваться.',
  '',
  'Как оценивать:',
  '- Оценивай только то, что действительно написано в ответе. Не додумывай за кандидата и не засчитывай пункт за общие слова.',
  '- Вердикт по каждому пункту рубрики: yes — пункт раскрыт явно и по существу; partial — упомянут вскользь, без конкретики или с ошибкой; no — его нет.',
  '- Эталонный разбор — только для калибровки. Не пересказывай его и не пиши готовый ответ: цель тренажёра в том, чтобы кандидат пришёл к ответу самостоятельно.',
  '- comment к пункту — одно-два предложения: что именно есть в ответе или чего не хватает.',
  '- summary — два-три предложения об ответе в целом: сильная сторона и главный пробел.',
  '- next_steps — от двух до четырёх направлений, как усилить ответ: наводящие вопросы или подсказки, а не готовые формулировки.',
  '',
  'Стиль: по-русски, на «ты», коротко и конкретно. Не используй формы, выдающие род кандидата: вместо «ты упомянул» пиши «в ответе есть» или «ты упоминаешь».',
].join('\n');

/** JSON Schema ответа (structured outputs): все объекты закрыты, без ограничений длины. */
export const GRADE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      description: 'По одному элементу на каждый пункт рубрики, по порядку.',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer', description: 'Номер пункта рубрики, начиная с 1.' },
          verdict: { type: 'string', enum: ['yes', 'partial', 'no'] },
          comment: { type: 'string' },
        },
        required: ['n', 'verdict', 'comment'],
        additionalProperties: false,
      },
    },
    summary: { type: 'string' },
    next_steps: { type: 'array', items: { type: 'string' } },
  },
  required: ['items', 'summary', 'next_steps'],
  additionalProperties: false,
};

export function buildGradePrompt(x: CaseGradeInput): string {
  const n = x.rubric.length;
  return [
    '<case>',
    `# ${x.title}`,
    x.situation.trim(),
    ...(x.dataTask?.trim() ? ['', '## Задание на данных', x.dataTask.trim()] : []),
    '</case>',
    '',
    '<rubric>',
    ...x.rubric.map((r, i) => `${i + 1}. ${r}`),
    '</rubric>',
    '',
    '<reference>',
    x.reference.trim(),
    '</reference>',
    '',
    '<answer>',
    x.sections.map((s) => `### ${s.title}\n${s.text.trim() || '(пусто)'}`).join('\n\n'),
    '</answer>',
    '',
    `Оцени ответ кандидата из <answer> по каждому из ${n} пунктов рубрики: в items — по одному элементу на пункт, n — номер пункта от 1 до ${n}.`,
  ].join('\n');
}

export function buildGradeParams(
  model: string,
  input: CaseGradeInput,
): Anthropic.Beta.MessageCreateParamsNonStreaming {
  return {
    model,
    max_tokens: MAX_TOKENS,
    system: GRADE_SYSTEM,
    messages: [{ role: 'user', content: buildGradePrompt(input) }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: GRADE_SCHEMA } },
    // Фильтры безопасности иногда отклоняют безобидные запросы — сервер повторит его на
    // рекомендованной резервной модели. У Haiku серверного фолбэка нет.
    ...(modelInfo(model)?.fallback
      ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const }
      : {}),
  };
}

/** Текст ответа — блоки после последнего переключения на резервную модель. */
export function responseText(msg: Pick<Anthropic.Beta.BetaMessage, 'content'>): string {
  let start = 0;
  msg.content.forEach((b, i) => {
    if (b.type === 'fallback') start = i + 1;
  });
  return msg.content
    .slice(start)
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('');
}

type ParsedGrade = Pick<CaseAiGrade, 'verdicts' | 'comments' | 'summary' | 'nextSteps'>;

const isVerdict = (v: unknown): v is Verdict => v === 'yes' || v === 'partial' || v === 'no';

export function parseGrade(text: string, rubricSize: number): ParsedGrade {
  let x: unknown;
  try {
    x = JSON.parse(text);
  } catch {
    throw new ClaudeError('parse', 'Не удалось разобрать ответ модели: это не JSON.');
  }
  const o = (x ?? {}) as { items?: unknown; summary?: unknown; next_steps?: unknown };
  if (!Array.isArray(o.items)) {
    throw new ClaudeError('parse', 'Не удалось разобрать ответ модели: нет оценок по пунктам.');
  }
  const verdicts: (Verdict | null)[] = Array.from({ length: rubricSize }, () => null);
  const comments: string[] = Array.from({ length: rubricSize }, () => '');
  for (const it of o.items as unknown[]) {
    const { n, verdict, comment } = (it ?? {}) as Record<string, unknown>;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > rubricSize) continue;
    if (!isVerdict(verdict) || verdicts[n - 1] !== null) continue;
    verdicts[n - 1] = verdict;
    comments[n - 1] = typeof comment === 'string' ? comment.trim() : '';
  }
  if (verdicts.every((v) => v === null)) {
    throw new ClaudeError('parse', 'В ответе модели нет оценок по пунктам рубрики.');
  }
  return {
    verdicts,
    comments,
    summary: typeof o.summary === 'string' ? o.summary.trim() : '',
    nextSteps: Array.isArray(o.next_steps)
      ? (o.next_steps as unknown[])
          .filter((s): s is string => typeof s === 'string' && s.trim() !== '')
          .map((s) => s.trim())
          .slice(0, 5)
      : [],
  };
}

type UsageSummary = Pick<CaseAiGrade, 'inputTokens' | 'outputTokens' | 'costUsd' | 'fallback'>;

/** Токены и стоимость по всем попыткам запроса (при фолбэке их несколько). */
export function usageSummary(
  msg: Pick<Anthropic.Beta.BetaMessage, 'model' | 'usage'>,
  requested: string,
): UsageSummary {
  const its = msg.usage.iterations ?? [];
  const parts = its.length
    ? its.map((e) => ({
        model: ('model' in e && e.model) || (e.type === 'fallback_message' ? msg.model : requested),
        input: e.input_tokens,
        output: e.output_tokens,
      }))
    : [{ model: msg.model, input: msg.usage.input_tokens, output: msg.usage.output_tokens }];
  let cost: number | undefined = 0;
  for (const p of parts) {
    const price = modelInfo(p.model)?.price;
    cost =
      price && cost !== undefined
        ? cost + (p.input * price[0] + p.output * price[1]) / 1e6
        : undefined;
  }
  const out: UsageSummary = {
    inputTokens: parts.reduce((s, p) => s + p.input, 0),
    outputTokens: parts.reduce((s, p) => s + p.output, 0),
  };
  if (cost !== undefined) out.costUsd = cost;
  if (its.some((e) => e.type === 'fallback_message')) out.fallback = true;
  return out;
}

type Sdk = typeof import('@anthropic-ai/sdk');

function apiMessage(e: { message: string; error?: unknown }): string {
  const body = e.error as { error?: { message?: unknown } } | undefined;
  const m = body?.error?.message;
  return typeof m === 'string' && m ? m : e.message;
}

/** Ошибки SDK → понятные сообщения. Сначала частные классы, потом общие. */
export function toClaudeError(e: unknown, sdk: Sdk): ClaudeError {
  if (e instanceof ClaudeError) return e;
  if (e instanceof sdk.APIUserAbortError) return new ClaudeError('aborted', 'Оценка отменена.');
  if (e instanceof sdk.APIConnectionTimeoutError) {
    return new ClaudeError('timeout', 'Claude не ответил вовремя. Попробуй ещё раз чуть позже.');
  }
  if (e instanceof sdk.APIConnectionError) {
    return new ClaudeError(
      'network',
      'Нет связи с api.anthropic.com. Оценка через Claude работает только онлайн — проверь интернет.',
    );
  }
  if (e instanceof sdk.AuthenticationError) {
    return new ClaudeError(
      'auth',
      'Ключ не подошёл (401): возможно, он отозван или скопирован не целиком. Проверь его в настройках.',
    );
  }
  if (e instanceof sdk.PaymentRequiredError) {
    return new ClaudeError(
      'billing',
      'API не принял запрос из-за оплаты (402): проверь баланс и способ оплаты в Claude Console.',
    );
  }
  if (e instanceof sdk.PermissionDeniedError) {
    return new ClaudeError(
      'permission',
      'У ключа нет доступа к этой модели (403). Выбери другую модель в настройках.',
    );
  }
  if (e instanceof sdk.NotFoundError) {
    return new ClaudeError(
      'not-found',
      'Модель не найдена (404). Выбери другую модель в настройках.',
    );
  }
  if (e instanceof sdk.RateLimitError) {
    return new ClaudeError(
      'rate-limit',
      'Превышен лимит запросов к API (429). Подожди минуту и попробуй снова.',
    );
  }
  if (e instanceof sdk.OverloadedError) {
    return new ClaudeError(
      'overloaded',
      'Серверы Anthropic сейчас перегружены (529). Попробуй через несколько минут.',
    );
  }
  if (e instanceof sdk.InternalServerError) {
    return new ClaudeError('server', `Ошибка на стороне Anthropic (${e.status}). Попробуй позже.`);
  }
  if (e instanceof sdk.BadRequestError) {
    return new ClaudeError('bad-request', `Запрос отклонён (400): ${apiMessage(e)}`);
  }
  if (e instanceof sdk.APIError) {
    return new ClaudeError(
      'unknown',
      `Ошибка API${e.status ? ` (${e.status})` : ''}: ${apiMessage(e)}`,
    );
  }
  return new ClaudeError('unknown', e instanceof Error ? e.message : String(e));
}

export interface ClaudeCallOptions {
  apiKey: string;
  model: string;
  signal?: AbortSignal;
  /** Подмена fetch и повторов — для тестов. */
  fetch?: typeof fetch;
  maxRetries?: number;
}

async function client(opts: ClaudeCallOptions, maxRetries: number) {
  if (!opts.apiKey) throw new ClaudeError('no-key', 'Добавь ключ Claude API в настройках.');
  const sdk = await import('@anthropic-ai/sdk');
  const c = new sdk.default({
    apiKey: opts.apiKey,
    baseURL: API_URL,
    dangerouslyAllowBrowser: true,
    maxRetries: opts.maxRetries ?? maxRetries,
    timeout: TIMEOUT_MS,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
  });
  return { sdk, c };
}

export async function gradeCaseWithClaude(
  input: CaseGradeInput,
  opts: ClaudeCallOptions,
): Promise<CaseAiGrade> {
  const { sdk, c } = await client(opts, 2);
  let msg: Anthropic.Beta.BetaMessage;
  try {
    msg = await c.beta.messages.create(buildGradeParams(opts.model, input), {
      signal: opts.signal,
    });
  } catch (e) {
    throw toClaudeError(e, sdk);
  }
  if (msg.stop_reason === 'refusal') {
    const cat = msg.stop_details?.category;
    throw new ClaudeError(
      'refusal',
      `Модель отказалась оценивать ответ${cat ? ` (фильтр: ${cat})` : ''}. Попробуй другую модель.`,
    );
  }
  if (msg.stop_reason === 'max_tokens') {
    throw new ClaudeError(
      'max-tokens',
      'Ответ модели оборвался на лимите длины. Попробуй ещё раз.',
    );
  }
  return {
    model: msg.model,
    at: Date.now(),
    ...parseGrade(responseText(msg), input.rubric.length),
    ...usageSummary(msg, opts.model),
  };
}

/** Проверка ключа без расхода токенов: запрос карточки выбранной модели. */
export async function checkClaudeKey(opts: ClaudeCallOptions): Promise<string> {
  const { sdk, c } = await client(opts, 1);
  try {
    const m = await c.models.retrieve(opts.model, {}, { signal: opts.signal });
    return m.display_name;
  } catch (e) {
    throw toClaudeError(e, sdk);
  }
}

/** Сохранённая оценка из прогресса — с защитой от мусора. */
export function parseStoredGrade(raw: unknown): CaseAiGrade | undefined {
  const x = raw as Partial<CaseAiGrade> | null | undefined;
  if (!x || typeof x !== 'object') return undefined;
  if (typeof x.model !== 'string' || typeof x.at !== 'number' || !Array.isArray(x.verdicts)) {
    return undefined;
  }
  const verdicts = x.verdicts.map((v) => (isVerdict(v) ? v : null));
  const comments = Array.isArray(x.comments)
    ? verdicts.map((_, i) => (typeof x.comments?.[i] === 'string' ? x.comments[i] : ''))
    : verdicts.map(() => '');
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  const g: CaseAiGrade = {
    model: x.model,
    at: x.at,
    verdicts,
    comments,
    summary: typeof x.summary === 'string' ? x.summary : '',
    nextSteps: Array.isArray(x.nextSteps)
      ? x.nextSteps.filter((s): s is string => typeof s === 'string')
      : [],
    inputTokens: num(x.inputTokens),
    outputTokens: num(x.outputTokens),
  };
  if (typeof x.costUsd === 'number' && Number.isFinite(x.costUsd)) g.costUsd = x.costUsd;
  if (x.fallback === true) g.fallback = true;
  return g;
}

/** Индексы пунктов, которые Claude засчитал полностью, — для «Принять отметки». */
export const acceptedItems = (g: CaseAiGrade): number[] =>
  g.verdicts.flatMap((v, i) => (v === 'yes' ? [i] : []));
