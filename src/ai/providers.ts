/**
 * Minimal clients for the AI providers a user can bring their own key for.
 * Requests go straight from the browser to the provider; nothing passes
 * through any other server.
 */

export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'openrouter' | 'custom';

export interface ProviderInfo {
  id: ProviderId;
  /** Full name, e.g. "Claude (Anthropic)". */
  name: string;
  /** Short name used in messages, e.g. "Claude". */
  short: string;
  /** Name used in the middle of a sentence ("sent to your AI server"). */
  mid: string;
  keyUrl?: string;
  keyPlaceholder: string;
  keyRequired: boolean;
  /** Models offered before the provider's own list is loaded. */
  suggestedModels: string[];
  defaultModel: string;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  anthropic: {
    id: 'anthropic',
    name: 'Claude (Anthropic)',
    short: 'Claude',
    mid: 'Claude',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyPlaceholder: 'sk-ant-…',
    keyRequired: true,
    suggestedModels: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5', 'claude-fable-5-2'],
    defaultModel: 'claude-sonnet-5-5',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    short: 'OpenAI',
    mid: 'OpenAI',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyPlaceholder: 'sk-…',
    keyRequired: true,
    suggestedModels: [],
    defaultModel: '',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    short: 'Gemini',
    mid: 'Gemini',
    keyUrl: 'https://aistudio.google.com/app/apikey',
    keyPlaceholder: 'AIza…',
    keyRequired: true,
    suggestedModels: [],
    defaultModel: '',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    short: 'OpenRouter',
    mid: 'OpenRouter',
    keyUrl: 'https://openrouter.ai/keys',
    keyPlaceholder: 'sk-or-…',
    keyRequired: true,
    suggestedModels: [],
    defaultModel: '',
  },
  custom: {
    id: 'custom',
    name: 'Other (OpenAI-compatible)',
    short: 'Your AI server',
    mid: 'your AI server',
    keyPlaceholder: 'Leave empty if not needed',
    keyRequired: false,
    suggestedModels: [],
    defaultModel: '',
  },
};

export const PROVIDER_LIST: ProviderInfo[] = Object.values(PROVIDERS);

export interface AiConfig {
  provider: ProviderId;
  apiKey: string;
  model: string;
  /** Only for the "custom" provider, e.g. http://localhost:11434/v1 */
  baseUrl?: string;
}

export interface CompleteOptions {
  system: string;
  prompt: string;
  /** Ask the provider for JSON output where it supports a JSON mode. */
  json?: boolean;
  /** Upper bound on the answer's length (used where the provider requires one). */
  maxTokens?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export type AiErrorKind = 'auth' | 'model' | 'rate' | 'credit' | 'network' | 'server' | 'format' | 'refused' | 'aborted' | 'config';

export class AiError extends Error {
  constructor(message: string, readonly kind: AiErrorKind) {
    super(message);
  }
}

const ANTHROPIC_URL = 'https://api.anthropic.com/v1';
const OPENAI_URL = 'https://api.openai.com/v1';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta';

/** Accepts "http://host/v1", "http://host/v1/" or a full ".../chat/completions" URL. */
export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '').replace(/\/+$/, '');
}

function openAiCompatibleBase(cfg: AiConfig): string {
  if (cfg.provider === 'openai') return OPENAI_URL;
  if (cfg.provider === 'openrouter') return OPENROUTER_URL;
  const base = normalizeBaseUrl(cfg.baseUrl ?? '');
  if (!/^https?:\/\//i.test(base)) throw new AiError('Enter the address of your AI server in AI settings, e.g. http://localhost:11434/v1', 'config');
  return base;
}

function anthropicHeaders(key: string): Record<string, string> {
  return {
    'x-api-key': key,
    'anthropic-version': '2023-06-01',
    // Required for calls made directly from a web page with the user's own key.
    'anthropic-dangerous-direct-browser-access': 'true',
  };
}

function bearerHeaders(cfg: AiConfig): Record<string, string> {
  const h: Record<string, string> = {};
  if (cfg.apiKey) h.Authorization = `Bearer ${cfg.apiKey}`;
  if (cfg.provider === 'openrouter') h['X-Title'] = 'Kertas';
  return h;
}

const geminiModel = (m: string) => m.replace(/^models\//, '');

/** Send one system + user message and return the model's text answer. */
export async function complete(cfg: AiConfig, opts: CompleteOptions): Promise<string> {
  const info = PROVIDERS[cfg.provider];
  if (!cfg.model.trim()) throw new AiError('Choose a model in AI settings first.', 'config');
  if (info.keyRequired && !cfg.apiKey.trim()) throw new AiError(`Add your ${info.short} API key in AI settings first.`, 'config');
  const doFetch = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);

  if (cfg.provider === 'anthropic') {
    const data = await request(cfg, doFetch, `${ANTHROPIC_URL}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...anthropicHeaders(cfg.apiKey) },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: opts.maxTokens ?? 4096,
        system: opts.system,
        messages: [{ role: 'user', content: opts.prompt }],
      }),
      signal: opts.signal,
    });
    const blocks = Array.isArray(data.content) ? (data.content as { type?: string; text?: string }[]) : [];
    const text = blocks.filter((b) => b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('');
    if (data.stop_reason === 'refusal') throw new AiError(`${info.short} declined to answer this request.`, 'refused');
    return requireText(text, info, data.stop_reason === 'max_tokens');
  }

  if (cfg.provider === 'gemini') {
    const generationConfig: Record<string, unknown> = {};
    if (opts.json) generationConfig.responseMimeType = 'application/json';
    const data = await request(cfg, doFetch, `${GEMINI_URL}/models/${encodeURIComponent(geminiModel(cfg.model))}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
        generationConfig,
      }),
      signal: opts.signal,
    });
    const candidate = (data.candidates as { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[] | undefined)?.[0];
    if (!candidate) {
      const reason = (data.promptFeedback as { blockReason?: string } | undefined)?.blockReason;
      throw new AiError(`${info.short} declined to answer this request${reason ? ` (${reason})` : ''}.`, 'refused');
    }
    const text = (candidate.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('');
    if (!text && /SAFETY|RECITATION|PROHIBITED|BLOCKLIST/.test(candidate.finishReason ?? '')) {
      throw new AiError(`${info.short} declined to answer this request (${candidate.finishReason}).`, 'refused');
    }
    return requireText(text, info, candidate.finishReason === 'MAX_TOKENS');
  }

  // OpenAI, OpenRouter and OpenAI-compatible servers share the Chat Completions format.
  const body: Record<string, unknown> = {
    model: cfg.model,
    messages: [
      { role: 'system', content: opts.system },
      { role: 'user', content: opts.prompt },
    ],
  };
  if (opts.json && cfg.provider === 'openai') body.response_format = { type: 'json_object' };
  const data = await request(cfg, doFetch, `${openAiCompatibleBase(cfg)}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...bearerHeaders(cfg) },
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const choice = (data.choices as { message?: { content?: unknown; refusal?: string }; finish_reason?: string }[] | undefined)?.[0];
  if (choice?.message?.refusal) throw new AiError(`${info.short} declined to answer: ${clip(choice.message.refusal)}`, 'refused');
  const content = choice?.message?.content;
  const text = typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? (content as { text?: string }[]).map((p) => (typeof p?.text === 'string' ? p.text : '')).join('')
      : '';
  return requireText(text, info, choice?.finish_reason === 'length');
}

/** Model ids the key can use, best guess at newest first. */
export async function listModels(cfg: AiConfig, fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<string[]> {
  const doFetch = fetchImpl ?? globalThis.fetch.bind(globalThis);
  const info = PROVIDERS[cfg.provider];
  if (info.keyRequired && cfg.provider !== 'openrouter' && !cfg.apiKey.trim()) {
    throw new AiError(`Enter your ${info.short} API key first.`, 'config');
  }

  if (cfg.provider === 'anthropic') {
    const data = await request(cfg, doFetch, `${ANTHROPIC_URL}/models?limit=100`, { headers: anthropicHeaders(cfg.apiKey), signal });
    return ids(data.data);
  }
  if (cfg.provider === 'gemini') {
    const data = await request(cfg, doFetch, `${GEMINI_URL}/models?pageSize=1000`, { headers: { 'x-goog-api-key': cfg.apiKey }, signal });
    const models = (Array.isArray(data.models) ? data.models : []) as { name?: string; supportedGenerationMethods?: string[] }[];
    return models
      .filter((m) => m.name && (m.supportedGenerationMethods ?? []).includes('generateContent'))
      .map((m) => geminiModel(m.name!))
      .filter((id) => !/embed|aqa|imagen|veo|tts|image|audio|live|robotics|computer-use/i.test(id));
  }
  const data = await request(cfg, doFetch, `${openAiCompatibleBase(cfg)}/models`, { headers: bearerHeaders(cfg), signal });
  if (cfg.provider === 'openai') {
    const list = (Array.isArray(data.data) ? data.data : []) as { id?: string; created?: number }[];
    return list
      .filter((m) => typeof m.id === 'string' && !/embed|whisper|tts|dall-e|davinci|babbage|moderation|image|audio|realtime|transcribe|search|computer-use|codex|sora/i.test(m.id))
      .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
      .map((m) => m.id!);
  }
  if (cfg.provider === 'openrouter') {
    const list = (Array.isArray(data.data) ? data.data : []) as { id?: string; architecture?: { output_modalities?: string[]; modality?: string } }[];
    return list
      .filter((m) => typeof m.id === 'string')
      .filter((m) => {
        const out = m.architecture?.output_modalities;
        if (out) return out.includes('text');
        return !m.architecture?.modality || /->.*text/.test(m.architecture.modality);
      })
      .map((m) => m.id!);
  }
  return ids(data.data);
}

function ids(list: unknown): string[] {
  return (Array.isArray(list) ? list : [])
    .map((m) => (m && typeof m === 'object' ? (m as { id?: unknown }).id : undefined))
    .filter((id): id is string => typeof id === 'string');
}

function requireText(text: string, info: ProviderInfo, truncated: boolean): string {
  if (text.trim()) return text;
  if (truncated) throw new AiError(`${info.short} ran out of room before it finished. Try again or choose a different model.`, 'format');
  throw new AiError(`${info.short} sent back an empty answer. Try again or choose a different model.`, 'format');
}

const clip = (s: string, n = 220) => (s.length > n ? `${s.slice(0, n)}…` : s);

async function request(cfg: AiConfig, doFetch: typeof fetch, url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const info = PROVIDERS[cfg.provider];
  let res: Response;
  try {
    res = await doFetch(url, init);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new AiError('Stopped.', 'aborted');
    throw new AiError(
      cfg.provider === 'custom'
        ? `Couldn't reach your AI server at ${normalizeBaseUrl(cfg.baseUrl ?? '')}. Check the address, that the server is running, and that it accepts requests from web pages (CORS).`
        : `Couldn't reach ${info.short}. Check your internet connection and try again.`,
      'network',
    );
  }
  let data: Record<string, unknown> = {};
  let raw = '';
  try {
    raw = await res.text();
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>;
  } catch {
    if (res.ok) throw new AiError(`${info.short} sent an answer this app couldn't read. Try again.`, 'format');
  }
  // OpenRouter can report errors inside a 200 response.
  const err = data.error as { message?: string; code?: number | string } | string | undefined;
  if (res.ok && !err) return data;

  const status = res.ok ? Number((typeof err === 'object' && err?.code) || 500) : res.status;
  const detail = clip(
    (typeof err === 'string' ? err : err?.message) || (typeof data.message === 'string' ? data.message : '') || raw.slice(0, 200) || `HTTP ${status}`,
  );
  if (status === 401 || status === 403 || /api key|api_key|x-api-key|unauthori[sz]ed|authentication/i.test(detail)) {
    throw new AiError(`${info.short} didn't accept the API key. Check that it's correct and still active. (${detail})`, 'auth');
  }
  if (status === 402 || /credit|quota|billing|insufficient/i.test(detail)) {
    throw new AiError(`${info.short} says the account has run out of credit or quota. (${detail})`, 'credit');
  }
  if (status === 404 || (status === 400 && /model/i.test(detail))) {
    throw new AiError(`${info.short} couldn't use the model "${cfg.model}". Choose another model in AI settings. (${detail})`, 'model');
  }
  if (status === 429) throw new AiError(`${info.short} is limiting requests right now. Wait a minute and try again. (${detail})`, 'rate');
  if (status >= 500) throw new AiError(`${info.short} is busy or having problems. Try again in a minute. (${detail})`, 'server');
  throw new AiError(`${info.short} returned an error: ${detail}`, 'server');
}
