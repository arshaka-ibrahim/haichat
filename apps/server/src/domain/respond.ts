import type { TraceStep } from '@haichat/shared';
import { type ChatMessage, type LlmClient, type ToolDefinition, textOf } from '../llm/types.js';
import { runAgentTurn, type ToolExecutor } from './agent.js';
import { detectMandatoryHandoff, isComplaintReason } from './handoff-triggers.js';
import { type Bubble, humanize } from './humanizer.js';
import { rewriteInstruction, type ValidationIssue, validateReply } from './validator.js';

export const HANDOFF_TOOL = 'serahkan_ke_staf';
const MAX_REPLY_IMAGES = 3;

export const handoffTool: ToolDefinition = {
  name: HANDOFF_TOOL,
  description:
    'Meneruskan chat ke admin/staf manusia. Pakai bila pelanggan komplain, minta refund, ingin bicara dengan orang, pesanan grosir, atau pertanyaan tidak bisa dijawab dari data toko.',
  parameters: {
    type: 'object',
    properties: { alasan: { type: 'string', description: 'Alasan singkat untuk staf' } },
    required: ['alasan'],
  },
};

export interface Attempt {
  draft: string;
  issues: ValidationIssue[];
}

export type EngineResult =
  | {
      outcome: 'reply';
      reply: string;
      readMs: number;
      bubbles: Bubble[];
      /** Foto produk dari tool kirim_foto_produk, dikirim setelah bubble teks. */
      images?: string[];
      trace: TraceStep[];
      attempts: Attempt[];
      usage: { promptTokens: number; completionTokens: number } | null;
      model: string;
    }
  | {
      outcome: 'handoff';
      /** Pesan baku ke pelanggan bahwa chat diteruskan. */
      reply: string;
      reason: string;
      trace: TraceStep[];
      attempts: Attempt[];
      usage: { promptTokens: number; completionTokens: number } | null;
      model: string | null;
    };

export interface RespondInput {
  client: LlmClient;
  systemPrompt: string;
  history: ChatMessage[];
  tools: ToolDefinition[];
  executeTool: ToolExecutor;
  catalogNames: string[];
  handedOffMessage: string;
  /** Pesan bila diteruskan karena harga "tanya admin", menerima nama produk dari hasil tool. */
  askPriceMessage?: (products: string[]) => string;
  /** Pesan khusus bila alasan diteruskan adalah komplain atau refund. */
  complaintMessage?: string;
  signal?: AbortSignal;
  random?: () => number;
}

function addUsage(a: EngineResult['usage'], b: EngineResult['usage']) {
  if (!a) return b;
  if (!b) return a;
  return { promptTokens: a.promptTokens + b.promptTokens, completionTokens: a.completionTokens + b.completionTokens };
}

/**
 * Satu jawaban lengkap untuk pesan pelanggan terakhir:
 * pemicu wajib → model + tool → validator → (ditolak: tulis ulang sekali) → (masih ditolak: serahkan ke staf) → humanizer.
 * Murni terhadap dunia luar: model & tool disuntikkan, jadi seluruh alur bisa diuji tanpa jaringan.
 */
export async function respond(input: RespondInput): Promise<EngineResult> {
  const lastCustomer = [...input.history].reverse().find((m) => m.role === 'user');
  const handoff = (
    reason: string,
    rest: Partial<Pick<EngineResult, 'trace' | 'attempts' | 'usage' | 'model'>> & { reply?: string } = {},
  ) =>
    ({
      outcome: 'handoff',
      reply:
        rest.reply ??
        (input.complaintMessage && isComplaintReason(reason) ? input.complaintMessage : input.handedOffMessage),
      reason,
      trace: rest.trace ?? [],
      attempts: rest.attempts ?? [],
      usage: rest.usage ?? null,
      model: rest.model ?? null,
    }) satisfies EngineResult;

  const mandatory = lastCustomer?.role === 'user' ? detectMandatoryHandoff(textOf(lastCustomer.content)) : null;
  if (mandatory) return handoff(mandatory);

  let handoffReason: string | null = null;
  // Dibaca lewat fungsi: TypeScript tidak melacak perubahan variabel yang terjadi di dalam closure.
  const currentHandoff = (): string | null => handoffReason;
  const images: string[] = [];
  const executeTool: ToolExecutor = async (name, args) => {
    if (name === HANDOFF_TOOL) {
      const alasan = (args as { alasan?: unknown })?.alasan;
      handoffReason = typeof alasan === 'string' && alasan.trim() ? alasan.trim() : 'Diteruskan oleh AI';
      return { content: JSON.stringify({ ok: true }), summary: `diteruskan: ${handoffReason}` };
    }
    const result = await input.executeTool(name, args);
    if (result.images) images.push(...result.images);
    return result;
  };

  const previousReplies = input.history
    .filter((m): m is Extract<ChatMessage, { role: 'assistant' }> => m.role === 'assistant')
    .map((m) => m.content ?? '');
  const customerMessages = input.history.filter((m) => m.role === 'user').map((m) => textOf(m.content));
  const attempts: Attempt[] = [];
  const trace: TraceStep[] = [];
  const toolOutputs: string[] = [];
  let usage: EngineResult['usage'] = null;
  let model = '';
  let history = input.history;

  for (let attempt = 0; attempt < 2; attempt++) {
    const turn = await runAgentTurn({
      client: input.client,
      systemPrompt: input.systemPrompt,
      history,
      tools: [...input.tools, handoffTool],
      executeTool,
      signal: input.signal,
    });
    trace.push(...turn.trace);
    toolOutputs.push(...turn.toolOutputs);
    usage = addUsage(usage, turn.usage);
    model = turn.model;

    const reason = currentHandoff();
    if (reason) {
      // Harga "tanya admin": pelanggan perlu tahu produknya ada, bukan sekadar "diteruskan ke admin".
      const aboutPrice = /harga|tanya\s*admin/i.test(reason);
      const askPrice = input.askPriceMessage && aboutPrice ? askPriceProducts(toolOutputs) : [];
      const reply = askPrice.length ? input.askPriceMessage?.(askPrice) : undefined;
      return handoff(reason, { trace, attempts, usage, model, reply });
    }
    if (!turn.reply) return handoff('AI tidak menulis balasan', { trace, attempts, usage, model });

    const issues = validateReply({
      reply: turn.reply,
      toolOutputs,
      previousReplies,
      catalogNames: input.catalogNames,
      customerMessages,
    });
    if (issues.length === 0) {
      const { readMs, bubbles } = humanize(turn.reply, { random: input.random });
      const photos = [...new Set(images)].slice(0, MAX_REPLY_IMAGES);
      return { outcome: 'reply', reply: turn.reply, readMs, bubbles, images: photos, trace, attempts, usage, model };
    }
    attempts.push({ draft: turn.reply, issues });
    // Draf yang ditolak tetap masuk riwayat supaya model tahu apa yang salah, lalu diberi umpan balik.
    history = [
      ...history,
      ...turn.transcript,
      { role: 'assistant', content: turn.reply },
      { role: 'user', content: rewriteInstruction(issues) },
    ];
  }

  return handoff('Balasan AI ditolak pemeriksa dua kali (menyebut data yang tidak ada)', {
    trace,
    attempts,
    usage,
    model,
  });
}

/** Nama produk berharga "tanya admin" di hasil tool giliran ini. */
export function askPriceProducts(toolOutputs: string[]): string[] {
  const names = new Set<string>();
  for (const out of toolOutputs) {
    let data: unknown;
    try {
      data = JSON.parse(out);
    } catch {
      continue;
    }
    const list = (data as { produk?: unknown }).produk;
    const products = Array.isArray(list) ? list : [data];
    for (const p of products as { nama?: unknown; catatan_harga?: unknown }[]) {
      if (typeof p?.nama === 'string' && p.catatan_harga) names.add(p.nama);
    }
  }
  return [...names];
}
