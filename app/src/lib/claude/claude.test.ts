import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acceptedItems,
  buildGradeParams,
  buildGradePrompt,
  checkClaudeKey,
  ClaudeError,
  FALLBACK_BETA,
  GRADE_SCHEMA,
  gradeCaseWithClaude,
  parseGrade,
  parseStoredGrade,
  type CaseGradeInput,
} from './caseGrade';
import {
  CLAUDE_STORAGE_KEY,
  checkKeyFormat,
  forgetClaudeKey,
  getClaudeConfig,
  maskKey,
  saveClaudeKey,
  setClaudeModel,
} from './config';

const KEY = 'sk-ant-api03-test-key-0000000000000000000000';

const INPUT: CaseGradeInput = {
  title: 'Упали заказы',
  situation: 'Заказы в приложении упали на 12% за неделю.',
  rubric: ['Есть уточняющие вопросы', 'Проверены технические причины', 'Есть декомпозиция'],
  reference: 'Эталонный разбор.',
  sections: [
    { title: 'Уточняющие вопросы', text: 'Как считаем заказы?' },
    { title: 'Технические причины', text: '' },
  ],
};

const GRADE_JSON = {
  items: [
    { n: 1, verdict: 'yes', comment: 'Вопрос про расчёт метрики есть.' },
    { n: 2, verdict: 'no', comment: 'Раздел пустой.' },
    { n: 3, verdict: 'partial', comment: 'Декомпозиция только намечена.' },
  ],
  summary: 'Хорошее начало.',
  next_steps: ['Что могло сломаться в трекинге?', '  '],
};

function message(over: Record<string, unknown> = {}) {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'text', text: JSON.stringify(GRADE_JSON) }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    stop_details: null,
    usage: { input_tokens: 5000, output_tokens: 2000, iterations: null },
    ...over,
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'request-id': 'req_test' },
  });

const apiError = (status: number, type: string, msg: string) =>
  json(status, { type: 'error', error: { type, message: msg } });

interface Call {
  url: string;
  method: string;
  headers: Headers;
  body: Record<string, unknown> | null;
}

function mockFetch(reply: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body:
        typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null,
    });
    return reply();
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

const grade = (f: typeof fetch, model = 'claude-opus-5-5') =>
  gradeCaseWithClaude(INPUT, { apiKey: KEY, model, fetch: f, maxRetries: 0 });

async function errorOf(p: Promise<unknown>): Promise<ClaudeError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ClaudeError);
    return e as ClaudeError;
  }
  throw new Error('ожидалась ошибка');
}

describe('запрос оценки кейса', () => {
  it('Opus и Sonnet — со structured outputs, effort и серверным фолбэком', () => {
    for (const model of ['claude-opus-5-5', 'claude-sonnet-5-5']) {
      const p = buildGradeParams(model, INPUT);
      expect(p.model).toBe(model);
      expect(p.max_tokens).toBe(16000);
      expect(p.output_config).toEqual({
        effort: 'medium',
        format: { type: 'json_schema', schema: GRADE_SCHEMA },
      });
      expect(p.betas).toEqual([FALLBACK_BETA]);
      expect(p.fallbacks).toBe('default');
      expect(p).not.toHaveProperty('thinking');
    }
  });

  it('у Haiku нет серверного фолбэка — параметр не отправляем', () => {
    const p = buildGradeParams('claude-haiku-5-5', INPUT);
    expect(p).not.toHaveProperty('fallbacks');
    expect(p).not.toHaveProperty('betas');
  });

  it('схема ответа закрыта и без ограничений длины', () => {
    const banned = ['minLength', 'maxLength', 'minimum', 'maximum', 'minItems', 'maxItems'];
    const walk = (s: Record<string, unknown>) => {
      for (const k of banned) expect(s).not.toHaveProperty(k);
      if (s.type === 'object') {
        expect(s.additionalProperties).toBe(false);
        const props = s.properties as Record<string, Record<string, unknown>>;
        expect(s.required).toEqual(Object.keys(props));
        Object.values(props).forEach(walk);
      }
      if (s.type === 'array') walk(s.items as Record<string, unknown>);
    };
    walk(GRADE_SCHEMA);
  });

  it('в промпте нумерованная рубрика, разделы ответа и пустые разделы', () => {
    const t = buildGradePrompt(INPUT);
    expect(t).toContain('1. Есть уточняющие вопросы\n2. Проверены технические причины');
    expect(t).toContain('### Уточняющие вопросы\nКак считаем заказы?');
    expect(t).toContain('### Технические причины\n(пусто)');
    expect(t).toContain('по каждому из 3 пунктов');
    expect(t).not.toContain('Задание на данных');
    expect(buildGradePrompt({ ...INPUT, dataTask: 'Найди сегмент.' })).toContain(
      '## Задание на данных\nНайди сегмент.',
    );
  });
});

describe('вызов Claude API (fetch подменён)', () => {
  it('отправляет запрос из браузера на api.anthropic.com и разбирает оценку', async () => {
    const { fetch, calls } = mockFetch(() => json(200, message()));
    const g = await grade(fetch);
    expect(calls).toHaveLength(1);
    const c = calls[0];
    expect(c.method).toBe('POST');
    expect(c.url.startsWith('https://api.anthropic.com/v1/messages')).toBe(true);
    // SDK 1.x передаёт ключ заголовком Authorization: Bearer
    expect(c.headers.get('authorization')).toBe(`Bearer ${KEY}`);
    expect(c.headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
    expect(c.headers.get('anthropic-beta')).toContain(FALLBACK_BETA);
    expect(c.body).toMatchObject({ model: 'claude-opus-5-5', fallbacks: 'default' });
    expect(c.body).not.toHaveProperty('betas');

    expect(g.model).toBe('claude-opus-5-5');
    expect(g.verdicts).toEqual(['yes', 'no', 'partial']);
    expect(g.comments[2]).toBe('Декомпозиция только намечена.');
    expect(g.summary).toBe('Хорошее начало.');
    expect(g.nextSteps).toEqual(['Что могло сломаться в трекинге?']);
    expect(g.inputTokens).toBe(5000);
    expect(g.outputTokens).toBe(2000);
    expect(g.costUsd).toBeCloseTo(5000 * 4e-6 + 2000 * 20e-6, 10);
    expect(g.fallback).toBeUndefined();
    expect(acceptedItems(g)).toEqual([0]);
  });

  it('после отказа выбранной модели берёт текст резервной и суммирует попытки', async () => {
    const { fetch } = mockFetch(() =>
      json(
        200,
        message({
          model: 'claude-opus-4-8',
          content: [
            {
              type: 'fallback',
              from: { model: 'claude-opus-5-5' },
              to: { model: 'claude-opus-4-8' },
            },
            { type: 'text', text: JSON.stringify(GRADE_JSON) },
          ],
          usage: {
            input_tokens: 5000,
            output_tokens: 1500,
            iterations: [
              { type: 'message', model: 'claude-opus-5-5', input_tokens: 5000, output_tokens: 0 },
              {
                type: 'fallback_message',
                model: 'claude-opus-4-8',
                input_tokens: 5000,
                output_tokens: 1500,
              },
            ],
          },
        }),
      ),
    );
    const g = await grade(fetch);
    expect(g.model).toBe('claude-opus-4-8');
    expect(g.fallback).toBe(true);
    expect(g.inputTokens).toBe(10000);
    expect(g.outputTokens).toBe(1500);
    // цены резервной модели в таблице нет — стоимость не выдумываем
    expect(g.costUsd).toBeUndefined();
    expect(g.verdicts).toEqual(['yes', 'no', 'partial']);
  });

  it('Haiku — запрос без беты фолбэка', async () => {
    const { fetch, calls } = mockFetch(() => json(200, message({ model: 'claude-haiku-5-5' })));
    const g = await grade(fetch, 'claude-haiku-5-5');
    expect(calls[0].headers.get('anthropic-beta')).toBeNull();
    expect(calls[0].body).not.toHaveProperty('fallbacks');
    expect(g.costUsd).toBeCloseTo(5000 * 0.1e-6 + 2000 * 0.5e-6, 10);
  });

  it('отказ и обрыв по лимиту — понятные ошибки, а не пустая оценка', async () => {
    const refusal = mockFetch(() =>
      json(
        200,
        message({
          content: [],
          stop_reason: 'refusal',
          stop_details: { category: 'bio', explanation: null },
        }),
      ),
    );
    const e1 = await errorOf(grade(refusal.fetch));
    expect(e1.kind).toBe('refusal');
    expect(e1.message).toContain('bio');

    const cut = mockFetch(() =>
      json(200, message({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"it' }] })),
    );
    expect((await errorOf(grade(cut.fetch))).kind).toBe('max-tokens');
  });

  it('ошибки API переводятся в понятные сообщения', async () => {
    const cases: [Response, string][] = [
      [apiError(401, 'authentication_error', 'invalid x-api-key'), 'auth'],
      [apiError(402, 'billing_error', 'payment required'), 'billing'],
      [apiError(403, 'permission_error', 'no access'), 'permission'],
      [apiError(404, 'not_found_error', 'model: nope'), 'not-found'],
      [apiError(429, 'rate_limit_error', 'slow down'), 'rate-limit'],
      [apiError(529, 'overloaded_error', 'Overloaded'), 'overloaded'],
      [apiError(500, 'api_error', 'boom'), 'server'],
    ];
    for (const [res, kind] of cases) {
      const { fetch } = mockFetch(() => res);
      expect((await errorOf(grade(fetch))).kind).toBe(kind);
    }
    const bad = mockFetch(() =>
      apiError(400, 'invalid_request_error', 'Your credit balance is too low'),
    );
    const e = await errorOf(grade(bad.fetch));
    expect(e.kind).toBe('bad-request');
    expect(e.message).toContain('Your credit balance is too low');
  });

  it('нет сети, отмена и пустой ключ', async () => {
    const offline = mockFetch(() => {
      throw new TypeError('Failed to fetch');
    });
    expect((await errorOf(grade(offline.fetch))).kind).toBe('network');

    const ctrl = new AbortController();
    ctrl.abort();
    const aborted = mockFetch(() => json(200, message()));
    const e = await errorOf(
      gradeCaseWithClaude(INPUT, {
        apiKey: KEY,
        model: 'claude-opus-5-5',
        fetch: aborted.fetch,
        maxRetries: 0,
        signal: ctrl.signal,
      }),
    );
    expect(e.kind).toBe('aborted');

    const none = mockFetch(() => json(200, message()));
    const e2 = await errorOf(
      gradeCaseWithClaude(INPUT, { apiKey: '', model: 'claude-opus-5-5', fetch: none.fetch }),
    );
    expect(e2.kind).toBe('no-key');
    expect(none.calls).toHaveLength(0);
  });

  it('проверка ключа — бесплатный запрос карточки модели', async () => {
    const ok = mockFetch(() =>
      json(200, {
        type: 'model',
        id: 'claude-opus-5-5',
        display_name: 'Claude Opus 5.5',
        created_at: '2026-01-01T00:00:00Z',
      }),
    );
    const name = await checkClaudeKey({
      apiKey: KEY,
      model: 'claude-opus-5-5',
      fetch: ok.fetch,
      maxRetries: 0,
    });
    expect(name).toBe('Claude Opus 5.5');
    expect(ok.calls[0].method).toBe('GET');
    expect(ok.calls[0].url).toContain('/v1/models/claude-opus-5-5');

    const denied = mockFetch(() => apiError(401, 'authentication_error', 'invalid x-api-key'));
    const e = await errorOf(
      checkClaudeKey({ apiKey: KEY, model: 'claude-opus-5-5', fetch: denied.fetch, maxRetries: 0 }),
    );
    expect(e.kind).toBe('auth');
  });
});

describe('разбор ответа модели', () => {
  it('пропущенные и лишние пункты, повторы', () => {
    const g = parseGrade(
      JSON.stringify({
        items: [
          { n: 2, verdict: 'yes', comment: ' ок ' },
          { n: 2, verdict: 'no', comment: 'повтор' },
          { n: 7, verdict: 'yes', comment: 'вне рубрики' },
          { n: 0, verdict: 'yes', comment: '' },
          { n: 3, verdict: 'maybe', comment: '' },
        ],
        summary: 's',
        next_steps: 'не массив',
      }),
      3,
    );
    expect(g.verdicts).toEqual([null, 'yes', null]);
    expect(g.comments).toEqual(['', 'ок', '']);
    expect(g.nextSteps).toEqual([]);
  });

  it('не JSON и пустые оценки — ошибка разбора', () => {
    expect(() => parseGrade('не json', 3)).toThrow(ClaudeError);
    expect(() => parseGrade('{"items": []}', 3)).toThrow(/нет оценок/);
    expect(() => parseGrade('null', 3)).toThrow(ClaudeError);
  });

  it('сохранённая оценка переживает JSON и отсеивает мусор', () => {
    const g = parseGrade(JSON.stringify(GRADE_JSON), 3);
    const stored = {
      model: 'claude-opus-5-5',
      at: 1,
      ...g,
      inputTokens: 10,
      outputTokens: 5,
      costUsd: 0.01,
    };
    expect(parseStoredGrade(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
    expect(parseStoredGrade({ ...stored, verdicts: ['yes', 'wat'] })?.verdicts).toEqual([
      'yes',
      null,
    ]);
    expect(parseStoredGrade(null)).toBeUndefined();
    expect(parseStoredGrade({ model: 1 })).toBeUndefined();
  });
});

describe('ключ Claude API', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => {
    forgetClaudeKey();
    setClaudeModel('claude-opus-5-5');
    vi.unstubAllGlobals();
  });

  it('хранится отдельно от настроек и не попадает в их экспорт', async () => {
    saveClaudeKey(`  ${KEY}\n`);
    setClaudeModel('claude-sonnet-5-5');
    setClaudeModel('gpt-x');
    expect(getClaudeConfig()).toEqual({ apiKey: KEY, model: 'claude-sonnet-5-5' });
    expect(JSON.parse(store.get(CLAUDE_STORAGE_KEY) ?? '{}')).toEqual({
      apiKey: KEY,
      model: 'claude-sonnet-5-5',
    });
    // настройки (они уходят в файл экспорта) ключа не содержат
    const { getSettings } = await import('../settings');
    expect(JSON.stringify(getSettings())).not.toContain('sk-ant');
    expect(store.get('at.settings') ?? '').not.toContain('sk-ant');

    forgetClaudeKey();
    setClaudeModel('claude-opus-5-5');
    expect(store.has(CLAUDE_STORAGE_KEY)).toBe(false);
  });

  it('формат ключа и маска', () => {
    expect(checkKeyFormat(KEY)).toBeNull();
    expect(checkKeyFormat('')).toMatch(/Вставь/);
    expect(checkKeyFormat('sk-ant-api03 abc')).toMatch(/пробел/);
    expect(checkKeyFormat('sk-ant-admin01-xxxxxxxxxxxxxxxxxxxxxxxx')).toMatch(/admin/);
    expect(checkKeyFormat('sk-proj-xxxxxxxxxxxxxxxxxxxxxxxxxxxx')).toMatch(/sk-ant-/);
    expect(checkKeyFormat('sk-ant-api03-x')).toMatch(/короткий/);
    const m = maskKey(KEY);
    expect(m.startsWith('sk-ant-api03-')).toBe(true);
    expect(m.endsWith(KEY.slice(-4))).toBe(true);
    expect(m).not.toContain(KEY.slice(13, -4));
  });
});
