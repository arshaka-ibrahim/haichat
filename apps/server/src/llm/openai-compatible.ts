import { z } from 'zod';
import { type ChatMessage, type ChatRequest, type ChatResponse, type LlmClient, LlmError } from './types.js';

export interface OpenAiCompatibleOptions {
  baseUrl: string;
  apiKey: string | null;
  model: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

const completionSchema = z.object({
  model: z.string().optional(),
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullish(),
          tool_calls: z
            .array(
              z.object({
                id: z.string().nullish(),
                function: z.object({ name: z.string(), arguments: z.string().nullish() }),
              }),
            )
            .nullish(),
        }),
      }),
    )
    .min(1),
  usage: z
    .object({ prompt_tokens: z.number().nullish(), completion_tokens: z.number().nullish() })
    .nullish()
    .catch(null),
});

const modelsSchema = z.object({ data: z.array(z.object({ id: z.string() })) });

function toWire(m: ChatMessage) {
  switch (m.role) {
    case 'assistant':
      return {
        role: 'assistant',
        content: m.content,
        ...(m.toolCalls?.length
          ? {
              tool_calls: m.toolCalls.map((c) => ({
                id: c.id,
                type: 'function',
                function: { name: c.name, arguments: c.arguments },
              })),
            }
          : {}),
      };
    case 'tool':
      return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
    case 'user':
      return {
        role: 'user',
        content:
          typeof m.content === 'string'
            ? m.content
            : m.content.map((p) =>
                p.type === 'text'
                  ? { type: 'text', text: p.text }
                  : { type: 'image_url', image_url: { url: `data:${p.mimeType};base64,${p.base64}` } },
              ),
      };
    default:
      return { role: m.role, content: m.content };
  }
}

/** Klien untuk semua penyedia yang mendukung API Chat Completions ala OpenAI. */
export function createOpenAiCompatibleClient(opts: OpenAiCompatibleOptions): LlmClient {
  const doFetch = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const base = opts.baseUrl.replace(/\/+$/, '');

  async function request(path: string, init: { method: string; body?: unknown; signal?: AbortSignal }) {
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method: init.method,
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal,
      });
    } catch (err) {
      if (timeout.aborted) throw new LlmError('timeout', `Tidak ada jawaban dalam ${timeoutMs / 1000} detik`);
      if (init.signal?.aborted) throw err;
      throw new LlmError('network', (err as Error).message);
    }
    if (res.ok) {
      const text = await res.text();
      // Sebagian proxy (mis. 9router) tetap mengirim stream walau diminta JSON.
      if (res.headers.get('content-type')?.includes('text/event-stream') || text.startsWith('data:')) {
        return joinSseChunks(text);
      }
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new LlmError('bad_response', 'Jawaban bukan JSON');
      }
    }
    const detail = await errorDetail(res);
    if (res.status === 401 || res.status === 403) throw new LlmError('auth', detail, res.status);
    if (res.status === 404) throw new LlmError('not_found', detail, res.status);
    if (res.status === 429) throw new LlmError('rate_limit', detail, res.status);
    if (res.status >= 500) throw new LlmError('server', detail, res.status);
    throw new LlmError('bad_request', detail, res.status);
  }

  return {
    async chat(req: ChatRequest): Promise<ChatResponse> {
      const body = {
        model: opts.model,
        messages: req.messages.map(toWire),
        // Beberapa proxy menganggap stream aktif bila kolom ini tidak ada.
        stream: false,
        ...(req.temperature === undefined ? {} : { temperature: req.temperature }),
        ...(req.maxTokens === undefined ? {} : { max_tokens: req.maxTokens }),
        ...(req.tools?.length
          ? {
              tools: req.tools.map((t) => ({
                type: 'function',
                function: { name: t.name, description: t.description, parameters: t.parameters },
              })),
              tool_choice: 'auto',
            }
          : {}),
      };
      const parsed = completionSchema.safeParse(
        await request('/chat/completions', { method: 'POST', body, signal: req.signal }),
      );
      if (!parsed.success) throw new LlmError('bad_response', 'Format jawaban chat tidak dikenal');
      const message = parsed.data.choices[0]?.message;
      return {
        content: message?.content ?? null,
        toolCalls: (message?.tool_calls ?? []).map((c, i) => ({
          id: c.id || `call_${i + 1}`,
          name: c.function.name,
          arguments: c.function.arguments ?? '{}',
        })),
        usage: parsed.data.usage
          ? {
              promptTokens: parsed.data.usage.prompt_tokens ?? 0,
              completionTokens: parsed.data.usage.completion_tokens ?? 0,
            }
          : null,
        model: parsed.data.model ?? opts.model,
      };
    },

    async listModels() {
      const parsed = modelsSchema.safeParse(await request('/models', { method: 'GET' }));
      if (!parsed.success) throw new LlmError('bad_response', 'Format daftar model tidak dikenal');
      return parsed.data.data.map((m) => m.id).sort((a, b) => a.localeCompare(b));
    },
  };
}

const chunkSchema = z.object({
  model: z.string().nullish(),
  choices: z
    .array(
      z.object({
        delta: z
          .object({
            content: z.string().nullish(),
            tool_calls: z
              .array(
                z.object({
                  index: z.number().nullish(),
                  id: z.string().nullish(),
                  function: z.object({ name: z.string().nullish(), arguments: z.string().nullish() }).nullish(),
                }),
              )
              .nullish(),
          })
          .nullish(),
      }),
    )
    .nullish(),
  usage: z.unknown().optional(),
});

/** Gabungkan potongan SSE chat completion menjadi satu jawaban berformat non-stream. */
export function joinSseChunks(text: string): unknown {
  let content = '';
  let model: string | undefined;
  let usage: unknown = null;
  const calls: { id?: string; name: string; arguments: string }[] = [];
  let seen = false;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') continue;
    let json: unknown;
    try {
      json = JSON.parse(data);
    } catch {
      continue;
    }
    const chunk = chunkSchema.safeParse(json);
    if (!chunk.success) continue;
    seen = true;
    model ??= chunk.data.model ?? undefined;
    if (chunk.data.usage) usage = chunk.data.usage;
    const delta = chunk.data.choices?.[0]?.delta;
    if (delta?.content) content += delta.content;
    for (const tc of delta?.tool_calls ?? []) {
      const i = tc.index ?? calls.length;
      calls[i] ??= { name: '', arguments: '' };
      if (tc.id) calls[i].id = tc.id;
      if (tc.function?.name) calls[i].name += tc.function.name;
      if (tc.function?.arguments) calls[i].arguments += tc.function.arguments;
    }
  }
  if (!seen) throw new LlmError('bad_response', 'Stream tanpa isi yang dikenal');
  const toolCalls = calls
    .filter(Boolean)
    .map((c) => ({ id: c.id, function: { name: c.name, arguments: c.arguments } }));
  return {
    model,
    choices: [{ message: { content: content || null, tool_calls: toolCalls.length ? toolCalls : null } }],
    usage,
  };
}

/** Pesan error singkat dari penyedia (format OpenAI: {error: {message}}), dipotong agar tidak membanjiri UI. */
async function errorDetail(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  try {
    const json = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    const msg = typeof json.error === 'string' ? json.error : (json.error?.message ?? json.message);
    if (msg) return msg.slice(0, 300);
  } catch {
    // bukan JSON
  }
  return text.slice(0, 300) || `HTTP ${res.status}`;
}
