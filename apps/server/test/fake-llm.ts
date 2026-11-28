import Fastify from 'fastify';

export interface FakeLlmOptions {
  /** Key yang diterima; null = tanpa autentikasi. */
  apiKey?: string | null;
  /** Bila true, model menjawab teks dan tidak pernah memanggil tool. */
  noTools?: boolean;
  delayMs?: number;
}

/** Server tiruan berformat OpenAI Chat Completions, untuk menguji klien tanpa memanggil penyedia sungguhan. */
export async function startFakeLlm(opts: FakeLlmOptions = {}) {
  const app = Fastify();
  const seen: { auth: string | undefined; body: unknown }[] = [];
  const wantKey = opts.apiKey === undefined ? 'sk-uji-1234' : opts.apiKey;

  app.addHook('onRequest', async (req, reply) => {
    seen.push({ auth: req.headers.authorization, body: undefined });
    if (wantKey && req.headers.authorization !== `Bearer ${wantKey}`) {
      return reply.code(401).send({ error: { message: 'Incorrect API key provided' } });
    }
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
  });

  app.get('/v1/models', async () => ({ data: [{ id: 'model-b' }, { id: 'model-a' }] }));

  app.post('/v1/chat/completions', async (req, reply) => {
    const body = req.body as {
      model: string;
      tools?: { function: { name: string } }[];
      messages: { role: string; content: string | null }[];
    };
    const last = seen.at(-1);
    if (last) last.body = body;
    if (body.model === 'tidak-ada') return reply.code(404).send({ error: { message: 'model not found' } });

    // Setelah menerima hasil tool, "model" menjawab dengan menyalin harga pertama dari hasil itu.
    const toolResult = [...body.messages].reverse().find((m) => m.role === 'tool');
    if (toolResult?.content) {
      const data = JSON.parse(toolResult.content) as { produk?: { nama: string; varian: { harga: string }[] }[] };
      const p = data.produk?.[0];
      // Skenario uji validator: ditanya diskon, "model" mengarang; setelah ditegur pemeriksa, menjawab jujur.
      const users = body.messages.filter((m) => m.role === 'user').map((m) => m.content ?? '');
      const corrected = users.at(-1)?.includes('PEMERIKSA');
      if (users.some((u) => /diskon/i.test(u)) && p) {
        const content = corrected
          ? `Maaf Kak, saat ini tidak ada diskon. ${p.nama} harganya ${p.varian[0]?.harga}.`
          : `Lagi ada diskon 20% Kak! ${p.nama} jadi cuma Rp10.000.`;
        return {
          model: body.model,
          choices: [{ message: { content } }],
          usage: { prompt_tokens: 90, completion_tokens: 15 },
        };
      }
      return {
        model: body.model,
        choices: [
          {
            message: {
              content: p ? `${p.nama} harganya ${p.varian[0]?.harga} Kak.` : 'Maaf Kak, produknya tidak ada.',
            },
          },
        ],
        usage: { prompt_tokens: 80, completion_tokens: 12 },
      };
    }

    if (body.tools?.length && !opts.noTools) {
      const names = body.tools.map((t) => t.function.name);
      const lastUser = [...body.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
      const call = names.includes('cari_produk')
        ? { name: 'cari_produk', arguments: JSON.stringify({ kata: lastUser.replace(/harga|berapa|\?/gi, '').trim() }) }
        : { name: 'cek_harga', arguments: '{"produk":"Kaos Uji"}' };
      return {
        model: body.model,
        choices: [{ message: { content: null, tool_calls: [{ id: 'call_1', type: 'function', function: call }] } }],
        usage: { prompt_tokens: 50, completion_tokens: 10 },
      };
    }
    return {
      model: body.model,
      choices: [{ message: { content: 'OK' } }],
      usage: { prompt_tokens: 10, completion_tokens: 1 },
    };
  });

  app.get('/rusak/models', async (_req, reply) => reply.type('text/html').send('<html>bukan API</html>'));

  const address = await app.listen({ port: 0, host: '127.0.0.1' });
  return { url: `${address}/v1`, origin: address, seen, close: () => app.close() };
}
