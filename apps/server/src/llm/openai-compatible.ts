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
                id: z.string(),
                function: z.object({ name: z.string(), arguments: z.string().nullish() }),
              }),
            )
            .nullish(),
        }),
      }),
    )
    .min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).nullish(),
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
      try {
        return (await res.json()) as unknown;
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
        toolCalls: (message?.tool_calls ?? []).map((c) => ({
          id: c.id,
          name: c.function.name,
          arguments: c.function.arguments ?? '{}',
        })),
        usage: parsed.data.usage
          ? { promptTokens: parsed.data.usage.prompt_tokens, completionTokens: parsed.data.usage.completion_tokens }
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
