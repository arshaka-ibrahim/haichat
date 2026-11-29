import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Contact,
  contactSchema,
  conversationSummarySchema,
  fillQuickReply,
  matchQuickReplies,
  quickReplyQuery,
  quickReplySchema,
} from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildApp } from '../src/app.js';
import { createSession } from '../src/auth/sessions.js';
import { openDb } from '../src/db/client.js';
import { users } from '../src/db/schema.js';
import { owner, sessionCookie, TEST_SETUP_CODE, until } from './helpers.js';

const tmp = mkdtempSync(join(tmpdir(), 'haichat-contacts-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('balasan cepat (fungsi bersama)', () => {
  const list = [
    { id: 1, shortcut: 'salam', text: 'Halo {nama}, ada yang bisa dibantu?', updatedAt: '' },
    { id: 2, shortcut: 'rekening', text: 'Transfer ke rekening yang tertera di nota ya.', updatedAt: '' },
    { id: 3, shortcut: 'ongkir', text: 'Ongkir dihitung saat checkout, Kak.', updatedAt: '' },
  ];

  it('mengganti {nama}, dan merapikan kalimat bila nama kosong', () => {
    expect(fillQuickReply(list[0]?.text as string, { name: 'Rina' })).toBe('Halo Rina, ada yang bisa dibantu?');
    expect(fillQuickReply(list[0]?.text as string, { name: null })).toBe('Halo, ada yang bisa dibantu?');
  });

  it('mencocokkan pintasan lebih dulu, lalu isi', () => {
    expect(matchQuickReplies(list, 're').map((r) => r.shortcut)).toEqual(['rekening']);
    expect(matchQuickReplies(list, 'checkout').map((r) => r.shortcut)).toEqual(['ongkir']);
    expect(matchQuickReplies(list, '')).toHaveLength(3);
  });

  it('pemilih hanya terbuka untuk ketikan "/kata" tanpa spasi', () => {
    expect(quickReplyQuery('/')).toBe('');
    expect(quickReplyQuery('/ong')).toBe('ong');
    expect(quickReplyQuery('/ong kir')).toBeNull();
    expect(quickReplyQuery('halo /ong')).toBeNull();
  });
});

describe('API kontak & balasan cepat', () => {
  let app: FastifyInstance;
  let dataDir: string;
  let headers: { cookie: string };

  beforeEach(async () => {
    dataDir = join(tmp, `app-${Date.now()}-${Math.random()}`);
    app = await buildApp(
      { dataDir, webDir: null, simulator: true },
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

  /** Peran agen belum bisa dibuat lewat UI (menyusul di fitur multi admin), jadi dibuat langsung di DB. */
  function agentHeaders() {
    const db = openDb(dataDir);
    const agent = db.db
      .insert(users)
      .values({
        name: 'Agen Uji',
        email: 'agen@contoh.test',
        passwordHash: 'x',
        role: 'agent',
        createdAt: new Date().toISOString(),
      })
      .returning()
      .get();
    const { token } = createSession(db, agent.id);
    db.sqlite.close();
    return { cookie: `haichat_session=${token}` };
  }

  async function contacts(query = ''): Promise<Contact[]> {
    const res = await app.inject({ method: 'GET', url: `/api/contacts${query}`, headers });
    return z.array(contactSchema).parse(res.json());
  }

  async function newContact(chatId: string, name: string) {
    await app.inject({
      method: 'POST',
      url: '/api/simulator/inbound',
      headers,
      payload: { chatId, name, text: 'halo' },
    });
    const list = await until(contacts, (l) => l.some((c) => c.handle === chatId));
    return list.find((c) => c.handle === chatId) as Contact;
  }

  it('kontak dibuat dari chat masuk, lalu nama, label, dan catatan bisa diisi staf', async () => {
    const c = await newContact('pelanggan-demo-1', 'Profil WA');
    expect(c).toMatchObject({ profileName: 'Profil WA', customName: null, displayName: 'Profil WA', tags: [] });
    expect(c.conversationId).not.toBeNull();

    const res = await app.inject({
      method: 'PUT',
      url: `/api/contacts/${c.id}`,
      headers,
      payload: { customName: 'Bu Rina', notes: 'Suka warna navy', tags: ['Reseller', 'reseller', 'vip'] },
    });
    expect(res.statusCode).toBe(200);
    expect(contactSchema.parse(res.json())).toMatchObject({
      displayName: 'Bu Rina',
      profileName: 'Profil WA',
      tags: ['reseller', 'vip'],
    });

    // Nama dari staf dipakai di inbox dan tidak ditimpa nama profil saat pelanggan menulis lagi.
    await app.inject({
      method: 'POST',
      url: '/api/simulator/inbound',
      headers,
      payload: { chatId: 'pelanggan-demo-1', name: 'Profil Baru', text: 'kak?' },
    });
    const conv = await app.inject({ method: 'GET', url: `/api/conversations/${c.conversationId}`, headers });
    expect(conversationSummarySchema.parse(conv.json())).toMatchObject({
      contactName: 'Bu Rina',
      contactTags: ['reseller', 'vip'],
    });
    const after = await until(contacts, (l) => l[0]?.profileName === 'Profil Baru');
    expect(after[0]?.displayName).toBe('Bu Rina');

    // Mengosongkan nama staf kembali ke nama profil.
    const cleared = await app.inject({
      method: 'PUT',
      url: `/api/contacts/${c.id}`,
      headers,
      payload: { customName: '  ', notes: '', tags: [] },
    });
    expect(contactSchema.parse(cleared.json()).displayName).toBe('Profil Baru');
  });

  it('cari kontak per nama, catatan, dan label; tanda % dicari apa adanya', async () => {
    const a = await newContact('pelanggan-a', 'Andi');
    await newContact('pelanggan-b', 'Budi');
    await app.inject({
      method: 'PUT',
      url: `/api/contacts/${a.id}`,
      headers,
      payload: { customName: null, notes: 'minta diskon 10%', tags: ['grosir'] },
    });

    expect((await contacts('?q=budi')).map((c) => c.handle)).toEqual(['pelanggan-b']);
    expect((await contacts('?q=diskon')).map((c) => c.handle)).toEqual(['pelanggan-a']);
    expect((await contacts('?q=10%25')).map((c) => c.handle)).toEqual(['pelanggan-a']);
    expect(await contacts('?q=%25')).toHaveLength(1);
    expect((await contacts('?tag=grosir')).map((c) => c.handle)).toEqual(['pelanggan-a']);
    const tags = await app.inject({ method: 'GET', url: '/api/contacts/tags', headers });
    expect(tags.json()).toEqual(['grosir']);

    // Pencarian inbox juga mengenali label.
    const inbox = await app.inject({ method: 'GET', url: '/api/conversations?q=grosir', headers });
    expect(
      z
        .array(conversationSummarySchema)
        .parse(inbox.json())
        .map((c) => c.contactId),
    ).toEqual([a.id]);
  });

  it('menolak isian kontak yang tidak valid dan kontak yang tidak ada', async () => {
    const c = await newContact('pelanggan-c', 'Citra');
    const tooMany = await app.inject({
      method: 'PUT',
      url: `/api/contacts/${c.id}`,
      headers,
      payload: { customName: null, notes: '', tags: Array.from({ length: 11 }, (_, i) => `l${i}`) },
    });
    expect(tooMany.statusCode).toBe(400);
    const missing = await app.inject({
      method: 'PUT',
      url: '/api/contacts/999',
      headers,
      payload: { customName: null, notes: '', tags: [] },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('balasan cepat: tambah, ubah, pintasan unik, hapus', async () => {
    const add = (shortcut: string, text: string) =>
      app.inject({ method: 'POST', url: '/api/quick-replies', headers, payload: { shortcut, text } });

    const created = await add('Salam', 'Halo {nama}!');
    expect(created.statusCode).toBe(200);
    const qr = quickReplySchema.parse(created.json());
    expect(qr.shortcut).toBe('salam');

    expect((await add('salam', 'lagi')).statusCode).toBe(409);
    expect((await add('dua kata', 'x')).statusCode).toBe(400);

    const other = quickReplySchema.parse((await add('ongkir', 'Ongkir dihitung saat checkout.')).json());
    const clash = await app.inject({
      method: 'PUT',
      url: `/api/quick-replies/${other.id}`,
      headers,
      payload: { shortcut: 'salam', text: 'x' },
    });
    expect(clash.statusCode).toBe(409);

    const list = await app.inject({ method: 'GET', url: '/api/quick-replies', headers });
    expect(
      z
        .array(quickReplySchema)
        .parse(list.json())
        .map((r) => r.shortcut),
    ).toEqual(['ongkir', 'salam']);

    expect((await app.inject({ method: 'DELETE', url: `/api/quick-replies/${qr.id}`, headers })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: `/api/quick-replies/${qr.id}`, headers })).statusCode).toBe(404);
  });

  it('agen boleh memakai balasan cepat dan mencatat kontak, tetapi tidak boleh mengubah balasan cepat', async () => {
    const c = await newContact('pelanggan-d', 'Dewi');
    const agent = agentHeaders();
    expect((await app.inject({ method: 'GET', url: '/api/quick-replies', headers: agent })).statusCode).toBe(200);
    const write = await app.inject({
      method: 'POST',
      url: '/api/quick-replies',
      headers: agent,
      payload: { shortcut: 'x', text: 'x' },
    });
    expect(write.statusCode).toBe(403);
    const note = await app.inject({
      method: 'PUT',
      url: `/api/contacts/${c.id}`,
      headers: agent,
      payload: { customName: null, notes: 'Sudah transfer', tags: [] },
    });
    expect(note.statusCode).toBe(200);
  });

  it('tanpa login ditolak', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/contacts' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/quick-replies' })).statusCode).toBe(401);
  });
});
