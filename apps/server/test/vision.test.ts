import { describe, expect, it } from 'vitest';
import type { ChannelAdapter } from '../src/channel/types.js';
import { ConversationProcessor } from '../src/conversations/processor.js';
import { openDb } from '../src/db/client.js';
import type { EngineResult } from '../src/domain/respond.js';
import { createOpenAiCompatibleClient } from '../src/llm/openai-compatible.js';
import { imageGuard } from '../src/llm/runtime.js';
import { type ChatMessage, type ChatRequest, type LlmClient, LlmError } from '../src/llm/types.js';
import { MediaStore } from '../src/media/store.js';
import { EventBus } from '../src/realtime/events.js';

const image: ChatMessage = {
  role: 'user',
  content: [
    { type: 'text', text: '[pelanggan mengirim gambar] yang ini ada?' },
    { type: 'image', mimeType: 'image/png', base64: 'AAAA' },
  ],
};

describe('pesan bergambar ke model', () => {
  it('dikirim dalam format OpenAI (text + image_url data URL)', async () => {
    let body: { messages: unknown[] } | undefined;
    const client = createOpenAiCompatibleClient({
      baseUrl: 'http://model.test/v1',
      apiKey: null,
      model: 'm',
      fetch: async (_url, init) => {
        body = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify({ model: 'm', choices: [{ message: { role: 'assistant', content: 'ok' } }] }),
        );
      },
    });
    await client.chat({ messages: [{ role: 'system', content: 'sistem' }, image] });
    expect(body?.messages[1]).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: '[pelanggan mengirim gambar] yang ini ada?' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
      ],
    });
  });

  function recorder(fail?: LlmError) {
    const seen: ChatRequest[] = [];
    const client: LlmClient = {
      listModels: async () => [],
      chat: async (req) => {
        seen.push(req);
        if (fail && seen.length === 1) throw fail;
        return { content: 'ok', toolCalls: [], usage: null, model: 'm' };
      },
    };
    return { client, seen };
  }

  it('model yang tidak diizinkan hanya menerima penanda teks', async () => {
    const { client, seen } = recorder();
    await imageGuard(client, false).chat({ messages: [image] });
    expect(seen[0]?.messages[0]).toEqual({
      role: 'user',
      content: '[pelanggan mengirim gambar] yang ini ada?\n[gambar]',
    });
  });

  it('model yang diizinkan menerima gambar; bila menolak permintaan, dicoba lagi tanpa gambar', async () => {
    const ok = recorder();
    await imageGuard(ok.client, true).chat({ messages: [image] });
    expect(ok.seen[0]?.messages[0]).toBe(image);

    const refusing = recorder(new LlmError('bad_request', 'image input not supported', 400));
    const res = await imageGuard(refusing.client, true).chat({ messages: [image] });
    expect(res.content).toBe('ok');
    expect(refusing.seen).toHaveLength(2);
    const retried = refusing.seen[1]?.messages[0] as { content: unknown } | undefined;
    expect(typeof retried?.content).toBe('string');
  });

  it('kesalahan lain (mis. kuota) tidak ditutupi dengan mencoba ulang', async () => {
    const { client, seen } = recorder(new LlmError('rate_limit', 'kuota', 429));
    await expect(imageGuard(client, true).chat({ messages: [image] })).rejects.toThrow('kuota');
    expect(seen).toHaveLength(1);
  });
});

describe('riwayat untuk model', () => {
  it('dua gambar terbaru ikut sebagai gambar beserta keterangannya, gambar lama hanya ditandai', async () => {
    const db = openDb(':memory:');
    const media = new MediaStore(':memory:');
    const adapter: ChannelAdapter = {
      sendText: async () => {},
      sendImage: async () => {},
      markRead: async () => {},
      setTyping: async () => {},
      status: () => ({ state: 'connected' }),
    };
    const histories: ChatMessage[][] = [];
    const processor = new ConversationProcessor({
      db,
      adapter,
      events: new EventBus(),
      media,
      debounceMs: 10,
      sleep: async () => {},
      generate: async ({ history }) => {
        histories.push(history);
        return {
          outcome: 'reply',
          reply: 'ok',
          readMs: 0,
          bubbles: [{ text: 'ok', typingMs: 0 }],
          trace: [],
          attempts: [],
          usage: null,
          model: 'm',
        } satisfies EngineResult;
      },
    });
    const img = (n: number, caption: string) => ({
      messageId: `IMG${n}`,
      chatId: '62811@s.whatsapp.net',
      type: 'image' as const,
      text: caption,
      fromMe: false,
      ts: new Date(Date.now() + n),
      media: { mimeType: 'image/jpeg', download: async () => new Uint8Array([n]) },
    });
    await processor.handleInbound(img(1, 'pertama'));
    await processor.handleInbound(img(2, ''));
    await processor.handleInbound(img(3, 'yang ketiga'));
    await processor.idle();

    const history = histories.at(-1) as ChatMessage[];
    expect(history[0]).toEqual({ role: 'user', content: '[pelanggan mengirim gambar] pertama' });
    expect(history[1]).toMatchObject({
      role: 'user',
      content: [
        { type: 'text', text: '[pelanggan mengirim gambar]' },
        { type: 'image', mimeType: 'image/jpeg', base64: Buffer.from([2]).toString('base64') },
      ],
    });
    expect(history[2]).toMatchObject({
      content: [{ type: 'text', text: '[pelanggan mengirim gambar] yang ketiga' }, { type: 'image' }],
    });
    await processor.stop();
    db.sqlite.close();
  });
});
