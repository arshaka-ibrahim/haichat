import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyticsSchema, formatDuration } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { computeAnalytics, dateRange, type MessageMeta, type ModeChangeMeta } from '../src/domain/analytics.js';
import { owner, sessionCookie, TEST_SETUP_CODE, until } from './helpers.js';

const TZ = 'Asia/Jakarta';
// 29 Nov 2026, 10.00 WIB.
const NOW = new Date('2026-11-29T03:00:00.000Z');

let seq = 0;
function msg(conversationId: number, sender: MessageMeta['sender'], at: string, extra: Partial<MessageMeta> = {}) {
  return {
    id: ++seq,
    conversationId,
    direction: sender === 'customer' ? 'in' : 'out',
    sender,
    createdAt: at,
    usage: null,
    model: null,
    ...extra,
  } satisfies MessageMeta;
}

describe('hitungan analitik', () => {
  it('rentang tanggal mengikuti zona waktu toko', () => {
    // 28 Nov 20.00 UTC = 29 Nov 03.00 WIB: sudah tanggal 29 di Jakarta.
    expect(dateRange(new Date('2026-11-28T20:00:00Z'), 3, TZ)).toEqual(['2026-11-27', '2026-11-28', '2026-11-29']);
    expect(dateRange(new Date('2026-11-28T20:00:00Z'), 1, 'UTC')).toEqual(['2026-11-28']);
  });

  it('chat selesai oleh AI, handoff dan alasannya, waktu tanggap, token, dan biaya', () => {
    const messages: MessageMeta[] = [
      // Chat 1: dua bubble, AI menjawab 10 dtk setelah bubble pertama. Selesai oleh AI.
      msg(1, 'customer', '2026-11-29T02:00:00Z'),
      msg(1, 'customer', '2026-11-29T02:00:04Z'),
      msg(1, 'ai', '2026-11-29T02:00:10Z', {
        usage: { promptTokens: 1000, completionTokens: 100 },
        model: 'model-a',
      }),
      msg(1, 'ai', '2026-11-29T02:00:12Z'),
      // Chat 2: AI menyerahkan (pesan sistem tidak dihitung sebagai jawaban), staf membalas 120 dtk kemudian.
      msg(2, 'customer', '2026-11-29T02:10:00Z'),
      msg(2, 'system', '2026-11-29T02:10:05Z'),
      msg(2, 'staff', '2026-11-29T02:12:00Z'),
      // Chat 3: dibalas dari HP.
      msg(3, 'customer', '2026-11-28T05:00:00Z'),
      msg(3, 'phone', '2026-11-28T05:01:00Z'),
      // Chat 4: di luar rentang 7 hari.
      msg(4, 'customer', '2026-11-01T05:00:00Z'),
      msg(4, 'ai', '2026-11-01T05:00:30Z', { usage: { promptTokens: 9999, completionTokens: 9999 }, model: 'x' }),
    ];
    const modeChanges: ModeChangeMeta[] = [
      {
        conversationId: 2,
        toMode: 'MENUNGGU_STAF',
        reason: 'Pelanggan minta refund',
        createdAt: '2026-11-29T02:10:05Z',
      },
      { conversationId: 2, toMode: 'DITANGANI', reason: null, createdAt: '2026-11-29T02:11:00Z' },
      { conversationId: 3, toMode: 'JEDA', reason: null, createdAt: '2026-11-28T05:01:00Z' },
    ];
    const a = computeAnalytics({
      messages,
      modeChanges,
      days: 7,
      now: NOW,
      timeZone: TZ,
      pricing: { inputPerMillion: 15_000, outputPerMillion: 60_000 },
    });
    expect(analyticsSchema.parse(a)).toBeTruthy();
    expect(a).toMatchObject({
      from: '2026-11-23',
      to: '2026-11-29',
      conversations: 3,
      customerMessages: 4,
      resolvedByAi: 1,
      handoffs: 1,
      handoffReasons: [{ reason: 'Pelanggan minta refund', count: 1 }],
      responseAiSec: 10,
      responseStaffSec: 90, // median dari 120 (staf) dan 60 (HP)
      tokens: { prompt: 1000, completion: 100 },
      tokensByModel: [{ model: 'model-a', prompt: 1000, completion: 100 }],
      // 1000 × 15.000 / 1 jt + 100 × 60.000 / 1 jt = 15 + 6
      costEstimate: 21,
    });
    expect(a.daily).toHaveLength(7);
    expect(a.daily.at(-1)).toEqual({ date: '2026-11-29', conversations: 2, handoffs: 1 });
    expect(a.daily.at(-2)).toEqual({ date: '2026-11-28', conversations: 1, handoffs: 0 });
  });

  it('tanpa data: angka nol, waktu tanggap kosong, biaya kosong bila harga belum diisi', () => {
    const a = computeAnalytics({ messages: [], modeChanges: [], days: 1, now: NOW, timeZone: TZ, pricing: null });
    expect(a).toMatchObject({
      conversations: 0,
      responseAiSec: null,
      costEstimate: null,
      daily: [{ conversations: 0 }],
    });
  });

  it('format durasi', () => {
    expect(formatDuration(null)).toBe('–');
    expect(formatDuration(45)).toBe('45 dtk');
    expect(formatDuration(65)).toBe('1 mnt 5 dtk');
    expect(formatDuration(7380)).toBe('2 jam 3 mnt');
  });
});

describe('API analitik', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'haichat-analytics-'));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  let app: FastifyInstance;
  let headers: { cookie: string };

  beforeEach(async () => {
    app = await buildApp(
      { dataDir: join(tmp, `app-${Date.now()}-${Math.random()}`), webDir: null, simulator: true },
      { setupCode: TEST_SETUP_CODE, onSetupCode: () => {}, debounceMs: 10, sleep: async () => {} },
    );
    await app.ready();
    const res = await app.inject({
      method: 'POST',
      url: '/api/setup/owner',
      payload: { ...owner, setupCode: TEST_SETUP_CODE },
    });
    headers = { cookie: sessionCookie(res) };
  });
  afterEach(() => app.close());

  const stats = async (days = 7) =>
    analyticsSchema.parse((await app.inject({ method: 'GET', url: `/api/analytics?days=${days}`, headers })).json());

  it('handoff tercatat di riwayat mode dan muncul di analitik', async () => {
    // Model AI belum diatur: AI gagal dan chat diserahkan ke staf.
    await app.inject({
      method: 'POST',
      url: '/api/simulator/inbound',
      headers,
      payload: { chatId: 'pelanggan-demo-1', name: 'Pelanggan Demo', text: 'halo' },
    });
    const a = await until(stats, (s) => s.handoffs > 0);
    expect(a).toMatchObject({ conversations: 1, customerMessages: 1, resolvedByAi: 0, handoffs: 1 });
    expect(a.handoffReasons[0]?.reason).toContain('AI gagal');
  });

  it('harga token disimpan dan dipakai; rentang tidak valid ditolak; tanpa login ditolak', async () => {
    const put = await app.inject({
      method: 'PUT',
      url: '/api/analytics/pricing',
      headers,
      payload: { inputPerMillion: 15000, outputPerMillion: 60000 },
    });
    expect(put.statusCode).toBe(200);
    expect((await stats(30)).pricing).toEqual({ inputPerMillion: 15000, outputPerMillion: 60000 });
    expect((await stats(30)).costEstimate).toBe(0);
    expect((await app.inject({ method: 'GET', url: '/api/analytics?days=3', headers })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/analytics' })).statusCode).toBe(401);
  });
});
