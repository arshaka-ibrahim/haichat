import type { TraceStep } from '@haichat/shared';
import type { ChatMessage, LlmClient, ToolDefinition } from '../llm/types.js';

export interface ToolResult {
  /** Isi yang dikirim ke model (JSON). */
  content: string;
  /** Ringkasan untuk jejak yang dibaca staf. */
  summary: string;
  /** Foto (nama berkas media) yang dikirim ke pelanggan setelah balasan teks. */
  images?: string[];
}

export type ToolExecutor = (name: string, args: unknown) => Promise<ToolResult> | ToolResult;

export interface AgentResult {
  reply: string;
  trace: TraceStep[];
  usage: { promptTokens: number; completionTokens: number } | null;
  model: string;
  /** Semua hasil tool pada giliran ini; dipakai validator (bagian 5) untuk mencocokkan harga & nama produk. */
  toolOutputs: string[];
  /** Pesan yang ditambahkan selama giliran ini (panggilan & hasil tool), tanpa balasan akhir. */
  transcript: ChatMessage[];
}

export const MAX_TOOL_ROUNDS = 4;

/**
 * Satu giliran jawaban AI: model boleh memanggil tool beberapa kali, lalu menulis balasan.
 * Hanya bergantung pada antarmuka LlmClient & ToolExecutor, jadi bisa diuji dengan model tiruan.
 */
export async function runAgentTurn(opts: {
  client: LlmClient;
  systemPrompt: string;
  history: ChatMessage[];
  tools: ToolDefinition[];
  executeTool: ToolExecutor;
  signal?: AbortSignal;
}): Promise<AgentResult> {
  const messages: ChatMessage[] = [{ role: 'system', content: opts.systemPrompt }, ...opts.history];
  const trace: TraceStep[] = [];
  const toolOutputs: string[] = [];
  let promptTokens = 0;
  let completionTokens = 0;
  let hasUsage = false;
  let model = '';

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    // Putaran terakhir tanpa tool: memaksa model menulis balasan, bukan berputar memanggil tool.
    const allowTools = round < MAX_TOOL_ROUNDS;
    const res = await opts.client.chat({
      messages,
      tools: allowTools ? opts.tools : undefined,
      temperature: 0.3,
      signal: opts.signal,
    });
    model = res.model;
    if (res.usage) {
      hasUsage = true;
      promptTokens += res.usage.promptTokens;
      completionTokens += res.usage.completionTokens;
    }

    if (!allowTools || res.toolCalls.length === 0) {
      const usage = hasUsage ? { promptTokens, completionTokens } : null;
      return {
        reply: (res.content ?? '').trim(),
        trace,
        usage,
        model,
        toolOutputs,
        transcript: messages.slice(opts.history.length + 1),
      };
    }

    messages.push({ role: 'assistant', content: res.content, toolCalls: res.toolCalls });
    for (const call of res.toolCalls) {
      let args: unknown;
      let result: ToolResult;
      try {
        args = JSON.parse(call.arguments || '{}');
        result = await opts.executeTool(call.name, args);
      } catch (err) {
        result = {
          content: JSON.stringify({ error: 'Argumen tool tidak valid', detail: (err as Error).message }),
          summary: 'argumen tidak valid',
        };
      }
      trace.push({ tool: call.name, arguments: call.arguments, summary: result.summary });
      toolOutputs.push(result.content);
      messages.push({ role: 'tool', toolCallId: call.id, content: result.content });
    }
  }
  // Tidak tercapai: putaran terakhir selalu kembali di atas.
  throw new Error('Batas putaran tool terlampaui');
}
