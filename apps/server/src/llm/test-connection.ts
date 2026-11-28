import type { LlmTestResult, LlmTestStep } from '@haichat/shared';
import { describeLlmError, type LlmClient } from './types.js';

// Tool tiruan: HaiChat bergantung pada tool calling untuk mengambil harga dari database, jadi ini wajib lolos.
const priceTool = {
  name: 'cek_harga',
  description: 'Mencari harga produk di katalog toko. Wajib dipakai setiap kali pelanggan bertanya harga.',
  parameters: {
    type: 'object',
    properties: { produk: { type: 'string', description: 'Nama produk yang ditanyakan' } },
    required: ['produk'],
  },
};

async function timed<T>(fn: () => Promise<T>): Promise<{ value: T; ms: number }> {
  const start = performance.now();
  const value = await fn();
  return { value, ms: Math.round(performance.now() - start) };
}

/** Uji dua tahap: model bisa menjawab, lalu model memanggil tool. Tahap 2 dilewati bila tahap 1 gagal. */
export async function testLlmConnection(client: LlmClient): Promise<LlmTestResult> {
  const steps: LlmTestStep[] = [];

  try {
    const { value, ms } = await timed(() =>
      client.chat({
        messages: [{ role: 'user', content: 'Balas hanya dengan satu kata: OK' }],
        temperature: 0,
        maxTokens: 20,
      }),
    );
    const reply = (value.content ?? '').trim();
    steps.push({
      id: 'chat',
      label: 'Model menjawab',
      ok: reply.length > 0,
      message: reply ? `Model ${value.model} menjawab: "${reply.slice(0, 60)}"` : 'Model menjawab kosong',
      latencyMs: ms,
    });
  } catch (err) {
    steps.push({ id: 'chat', label: 'Model menjawab', ok: false, message: describeLlmError(err), latencyMs: null });
    return { ok: false, steps };
  }

  try {
    const { value, ms } = await timed(() =>
      client.chat({
        messages: [
          { role: 'system', content: 'Kamu CS toko. Jangan pernah menebak harga; selalu pakai tool cek_harga.' },
          { role: 'user', content: 'Kak, harga Kaos Uji berapa ya?' },
        ],
        tools: [priceTool],
        temperature: 0,
      }),
    );
    const call = value.toolCalls.find((c) => c.name === priceTool.name);
    steps.push({
      id: 'tools',
      label: 'Model memakai tool',
      ok: !!call,
      message: call
        ? 'Model memanggil tool untuk mencari harga. Siap dipakai HaiChat.'
        : 'Model menjawab tanpa memanggil tool. HaiChat butuh model yang mendukung tool calling agar harga selalu diambil dari data Anda; pilih model lain.',
      latencyMs: ms,
    });
  } catch (err) {
    steps.push({
      id: 'tools',
      label: 'Model memakai tool',
      ok: false,
      message: `${describeLlmError(err)} Bisa jadi model ini tidak mendukung tool calling.`,
      latencyMs: null,
    });
  }

  return { ok: steps.every((s) => s.ok), steps };
}
