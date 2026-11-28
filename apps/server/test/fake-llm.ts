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
    const body = req.body as { model: string; tools?: unknown[]; messages: { content: string }[] };
    const last = seen.at(-1);
    if (last) last.body = body;
    if (body.model === 'tidak-ada') return reply.code(404).send({ error: { message: 'model not found' } });
    if (body.tools?.length && !opts.noTools) {
      return {
        model: body.model,
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                { id: 'call_1', type: 'function', function: { name: 'cek_harga', arguments: '{"produk":"Kaos Uji"}' } },
              ],
            },
          },
        ],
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
