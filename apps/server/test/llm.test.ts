import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { llmSettingsSchema, llmTestResultSchema } from '@haichat/shared';
import Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createOpenAiCompatibleClient } from '../src/llm/openai-compatible.js';
import { testLlmConnection } from '../src/llm/test-connection.js';
import type { LlmError } from '../src/llm/types.js';
import { createSecretBox, loadSecretKey } from '../src/secrets.js';
import { startFakeLlm } from './fake-llm.js';
import { owner, sessionCookie, TEST_SETUP_CODE } from './helpers.js';

const tmp = mkdtempSync(join(tmpdir(), 'haichat-llm-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('enkripsi rahasia', () => {
  it('membuka kembali teks yang dienkripsi dan menolak data yang diubah', () => {
    const box = createSecretBox(loadSecretKey(':memory:', undefined));
    const sealed = box.encrypt('sk-rahasia');
    expect(sealed).not.toContain('sk-rahasia');
    expect(box.decrypt(sealed)).toBe('sk-rahasia');
    const parts = sealed.split('.');
    parts[3] = Buffer.from('ubah').toString('base64url');
    expect(() => box.decrypt(parts.join('.'))).toThrow();
  });

  it('membuat secret.key sekali lalu memakai ulang', () => {
    const dir = join(tmp, 'kunci');
    mkdirSync(dir);
    const a = loadSecretKey(dir, undefined);
    const b = loadSecretKey(dir, undefined);
    expect(a.equals(b)).toBe(true);
    expect(readFileSync(join(dir, 'secret.key'), 'utf8').length).toBeGreaterThan(40);
  });

  it('menolak SECRET_KEY yang panjangnya salah', () => {
    expect(() => loadSecretKey(tmp, Buffer.from('pendek').toString('base64'))).toThrow(/32 byte/);
  });
});

describe('klien OpenAI-compatible', () => {
  it('mengirim key, membaca jawaban, tool call, dan pemakaian token', async () => {
    const fake = await startFakeLlm();
    const client = createOpenAiCompatibleClient({ baseUrl: fake.url, apiKey: 'sk-uji-1234', model: 'model-a' });
    const plain = await client.chat({ messages: [{ role: 'user', content: 'halo' }] });
    expect(plain).toMatchObject({ content: 'OK', toolCalls: [], usage: { promptTokens: 10 } });

    const withTool = await client.chat({
      messages: [{ role: 'user', content: 'harga?' }],
      tools: [{ name: 'cek_harga', description: 'x', parameters: { type: 'object' } }],
    });
    expect(withTool.toolCalls).toEqual([{ id: 'call_1', name: 'cek_harga', arguments: '{"produk":"Kaos Uji"}' }]);
    expect(await client.listModels()).toEqual(['model-a', 'model-b']);
    await fake.close();
  });

  it('memetakan error penyedia ke jenis yang jelas', async () => {
    const fake = await startFakeLlm({ delayMs: 300 });
    const kind = async (p: Promise<unknown>) => p.then(() => 'ok').catch((e: LlmError) => e.kind);

    const wrongKey = createOpenAiCompatibleClient({ baseUrl: fake.url, apiKey: 'salah', model: 'm' });
    expect(await kind(wrongKey.listModels())).toBe('auth');

    const slow = createOpenAiCompatibleClient({ baseUrl: fake.url, apiKey: 'sk-uji-1234', model: 'm', timeoutMs: 50 });
    expect(await kind(slow.listModels())).toBe('timeout');

    const html = createOpenAiCompatibleClient({ baseUrl: `${fake.origin}/rusak`, apiKey: 'sk-uji-1234', model: 'm' });
    expect(await kind(html.listModels())).toBe('bad_response');
    await fake.close();

    // Di Windows, koneksi ke port tertutup baru ditolak setelah ±2 detik; batas waktu dibuat jauh di atas itu.
    const down = createOpenAiCompatibleClient({ baseUrl: fake.url, apiKey: null, model: 'm', timeoutMs: 10_000 });
    expect(await kind(down.listModels())).toBe('network');
  }, 15_000);

  it('meminta jawaban non-stream dan tetap bisa membaca stream SSE', async () => {
    const bodies: Record<string, unknown>[] = [];
    const sse = [
      'data: {"model":"owin","choices":[{"delta":{"content":"Ha"}}]}',
      'data: {"choices":[{"delta":{"content":"lo"}}]}',
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c9","function":{"name":"cari_","arguments":"{\\"q\\""}}]}}]}',
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"produk","arguments":":1}"}}]}}]}',
      'data: {"choices":[],"usage":{"prompt_tokens":7,"completion_tokens":3}}',
      'data: [DONE]',
      '',
    ].join('\n');
    const client = createOpenAiCompatibleClient({
      baseUrl: 'http://proxy.test/v1',
      apiKey: null,
      model: 'owin',
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(sse, { headers: { 'content-type': 'text/event-stream' } });
      },
    });
    const res = await client.chat({ messages: [{ role: 'user', content: 'halo' }] });
    expect(bodies[0]?.stream).toBe(false);
    expect(res).toMatchObject({
      content: 'Halo',
      model: 'owin',
      toolCalls: [{ id: 'c9', name: 'cari_produk', arguments: '{"q":1}' }],
      usage: { promptTokens: 7, completionTokens: 3 },
    });
  });

  it('menerima jawaban tanpa usage atau id tool call', async () => {
    const client = createOpenAiCompatibleClient({
      baseUrl: 'http://proxy.test/v1',
      apiKey: null,
      model: 'm',
      fetch: async () =>
        Response.json({
          choices: [{ message: { content: null, tool_calls: [{ function: { name: 'cek', arguments: '{}' } }] } }],
          usage: { total_tokens: 5 },
        }),
    });
    const res = await client.chat({ messages: [{ role: 'user', content: 'x' }] });
    expect(res.toolCalls).toEqual([{ id: 'call_1', name: 'cek', arguments: '{}' }]);
    expect(res.usage).toEqual({ promptTokens: 0, completionTokens: 0 });
  });

  it('uji koneksi gagal bila model tidak memakai tool', async () => {
    const fake = await startFakeLlm({ noTools: true, apiKey: null });
    const result = await testLlmConnection(
      createOpenAiCompatibleClient({ baseUrl: fake.url, apiKey: null, model: 'm' }),
    );
    await fake.close();
    expect(result.ok).toBe(false);
    expect(result.steps.map((s) => [s.id, s.ok])).toEqual([
      ['chat', true],
      ['tools', false],
    ]);
  });
});

describe('API koneksi AI', () => {
  let app: FastifyInstance;
  let headers: { cookie: string };
  let fake: Awaited<ReturnType<typeof startFakeLlm>>;
  const dataDir = join(tmp, 'app');

  beforeEach(async () => {
    rmSync(dataDir, { recursive: true, force: true });
    fake = await startFakeLlm();
    app = await buildApp({ dataDir, webDir: null }, { setupCode: TEST_SETUP_CODE, onSetupCode: () => {} });
    const res = await app.inject({
      method: 'POST',
      url: '/api/setup/owner',
      payload: { ...owner, setupCode: TEST_SETUP_CODE },
    });
    headers = { cookie: sessionCookie(res) };
  });
  afterEach(async () => {
    await app.close();
    await fake.close();
  });

  const primary = () => ({ preset: 'custom', baseUrl: fake.url, apiKey: 'sk-uji-1234', model: 'model-a' });

  it('wajib login sebagai pemilik', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/llm' });
    expect(res.statusCode).toBe(401);
  });

  it('menyimpan key terenkripsi dan tidak pernah mengirimnya kembali', async () => {
    const saved = await app.inject({ method: 'PUT', url: '/api/llm/primary', headers, payload: primary() });
    expect(saved.statusCode).toBe(200);
    expect(saved.body).not.toContain('sk-uji-1234');

    const settings = llmSettingsSchema.parse((await app.inject({ method: 'GET', url: '/api/llm', headers })).json());
    expect(settings.primary).toMatchObject({ hasApiKey: true, apiKeyHint: '1234', model: 'model-a' });

    const sqlite = new Database(join(dataDir, 'app.db'));
    const raw = JSON.stringify(sqlite.prepare('select * from llm_connections').all());
    sqlite.close();
    expect(raw).not.toContain('sk-uji-1234');
  });

  it('uji koneksi memakai key tersimpan bila key tidak diisi ulang', async () => {
    await app.inject({ method: 'PUT', url: '/api/llm/primary', headers, payload: primary() });
    const { apiKey: _omit, ...withoutKey } = primary();
    const res = await app.inject({
      method: 'POST',
      url: '/api/llm/test',
      headers,
      payload: { ...withoutKey, role: 'primary' },
    });
    const result = llmTestResultSchema.parse(res.json());
    expect(result.ok).toBe(true);
    expect(fake.seen.at(-1)?.auth).toBe('Bearer sk-uji-1234');
  });

  it('key tersimpan tidak dikirim ke URL lain', async () => {
    await app.inject({ method: 'PUT', url: '/api/llm/primary', headers, payload: primary() });
    const other = await startFakeLlm({ apiKey: null });
    await app.inject({
      method: 'POST',
      url: '/api/llm/test',
      headers,
      payload: { preset: 'custom', baseUrl: other.url, model: 'model-a', role: 'primary' },
    });
    expect(other.seen.every((s) => s.auth === undefined)).toBe(true);
    await other.close();

    const change = await app.inject({
      method: 'PUT',
      url: '/api/llm/primary',
      headers,
      payload: { preset: 'openai', baseUrl: 'https://contoh.test/v1', model: 'model-a' },
    });
    expect(change.statusCode).toBe(400);
    expect(change.json().error).toContain('API key wajib');
  });

  it('melaporkan model yang tidak ada dengan pesan yang bisa dipahami', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/llm/test',
      headers,
      payload: { ...primary(), model: 'tidak-ada', role: 'primary' },
    });
    const result = llmTestResultSchema.parse(res.json());
    expect(result.steps[0]?.message).toMatch(/tidak ditemukan/);
  });

  it('mengambil daftar model dan mengatur model cadangan setelah model utama', async () => {
    const models = await app.inject({
      method: 'POST',
      url: '/api/llm/models',
      headers,
      payload: { ...primary(), role: 'primary' },
    });
    expect(models.json()).toEqual({ models: ['model-a', 'model-b'] });

    const early = await app.inject({ method: 'PUT', url: '/api/llm/fallback', headers, payload: primary() });
    expect(early.statusCode).toBe(409);
    await app.inject({ method: 'PUT', url: '/api/llm/primary', headers, payload: primary() });
    const ok = await app.inject({
      method: 'PUT',
      url: '/api/llm/fallback',
      headers,
      payload: { ...primary(), model: 'model-b' },
    });
    expect(ok.statusCode).toBe(200);
  });
});
