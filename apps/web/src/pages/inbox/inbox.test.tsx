import type { ConversationSummary, User } from '@haichat/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatView } from './ChatView';

const staff: User = { id: 2, name: 'Staf Uji', email: 'staf@contoh.test', role: 'agent' };

const summary: ConversationSummary = {
  id: 1,
  contactId: 1,
  contactName: 'Pelanggan Demo',
  contactTags: [],
  contactHandle: '+6281200000001',
  mode: 'MENUNGGU_STAF',
  assignedUserId: null,
  assignedUserName: null,
  handoffReason: 'Pelanggan minta refund',
  unreadCount: 0,
  pendingCount: 2,
  lastMessageAt: '2026-11-28T10:00:00.000Z',
  lastMessagePreview: 'halo',
  lastMessageSender: 'customer',
};

const msg = (id: number, sender: string, text: string, extra = {}) => ({
  id,
  conversationId: 1,
  direction: sender === 'customer' ? 'in' : 'out',
  sender,
  type: 'text',
  text,
  status: sender === 'customer' ? 'received' : 'sent',
  handled: true,
  trace: null,
  mediaUrl: null,
  createdAt: '2026-11-28T10:00:00.000Z',
  ...extra,
});

const quickReplies = [
  { id: 1, shortcut: 'rekening', text: 'Halo {nama}, transfer ke rekening di nota ya.', updatedAt: '' },
  { id: 2, shortcut: 'ongkir', text: 'Ongkir dihitung saat checkout.', updatedAt: '' },
];

const contact = {
  id: 1,
  profileName: 'Pelanggan Demo',
  customName: null,
  displayName: 'Pelanggan Demo',
  handle: '+6281200000001',
  notes: '',
  tags: [],
  conversationId: 1,
  lastMessageAt: null,
  createdAt: '2026-11-28T10:00:00.000Z',
};

function setup(overrides: Partial<ConversationSummary> = {}) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith('/reply-image')) {
        const body = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify(
            msg(9, 'staff', body.caption, { type: 'image', mediaUrl: '/api/media/b.png', status: 'sent' }),
          ),
        );
      }
      if (url === '/api/quick-replies') return new Response(JSON.stringify(quickReplies));
      if (url === '/api/contacts/tags') return new Response(JSON.stringify(['reseller']));
      if (url === '/api/contacts/1') {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        return new Response(JSON.stringify({ ...contact, ...body }));
      }
      if (url.endsWith('/messages')) {
        return new Response(
          JSON.stringify([
            msg(1, 'customer', 'Topi bucket ada diskon?'),
            msg(2, 'ai', 'Maaf Kak, tidak ada diskon.', {
              trace: {
                trace: [{ tool: 'cari_produk', arguments: '{"kata":"topi"}', summary: '1 produk' }],
                attempts: [{ draft: 'Diskon 20%!', issues: [{ kind: 'promo', detail: 'menyebut diskon' }] }],
                model: 'model-uji',
                usage: null,
              },
            }),
            msg(3, 'system', 'Saya teruskan ke admin ya.'),
            msg(4, 'customer', 'yang ini kak', { type: 'image', mediaUrl: '/api/media/abc.jpg' }),
            msg(5, 'customer', '', { type: 'image' }),
          ]),
        );
      }
      return new Response(JSON.stringify({ ...summary, ...overrides }));
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ChatView id={1} user={staff} />
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('ruang chat inbox', () => {
  it('menandai pengirim, alasan handoff, dan jejak AI termasuk draf yang ditolak', async () => {
    setup();
    expect(await screen.findByText('Maaf Kak, tidak ada diskon.')).toBeInTheDocument();
    expect(screen.getByText('Pesan otomatis')).toBeInTheDocument();
    expect(screen.getByText(/Diteruskan AI karena: Pelanggan minta refund/)).toBeInTheDocument();
    expect(screen.getByText(/1 pencarian data, 1 draf ditolak/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Gambar: yang ini kak' })).toHaveAttribute('src', '/api/media/abc.jpg');
    expect(screen.getByText('[gambar tidak bisa diunduh]')).toBeInTheDocument();
  });

  it('kembali ke AI dengan pesan tertunda menanyakan jawab atau abaikan', async () => {
    const calls = setup();
    fireEvent.click(await screen.findByRole('button', { name: /kembalikan ke ai/i }));
    expect(screen.getByText(/Ada 2 pesan pelanggan yang belum dijawab/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /abaikan/i }));
    await vi.waitFor(() =>
      expect(calls.find((c) => c.url === '/api/conversations/1/return')?.body).toEqual({ ignorePending: true }),
    );
  });

  it('kolom balasan hanya muncul untuk staf yang memegang chat', async () => {
    setup({ mode: 'DITANGANI', assignedUserId: 9, assignedUserName: 'Staf Lain' });
    expect(await screen.findByText('Ditangani Staf Lain.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Balasan staf')).not.toBeInTheDocument();
  });

  it('ketik / memunculkan balasan cepat; Enter memasukkan teks dengan nama pelanggan', async () => {
    setup({ mode: 'DITANGANI', assignedUserId: staff.id, assignedUserName: staff.name });
    const box = (await screen.findByLabelText('Balasan staf')) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: '/rek' } });
    expect(await screen.findByRole('option', { name: /rekening/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /ongkir/ })).not.toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(box.value).toBe('Halo Pelanggan Demo, transfer ke rekening di nota ya.');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    // Escape menutup pemilih tanpa mengubah teks.
    fireEvent.change(box, { target: { value: '/' } });
    expect(await screen.findAllByRole('option')).toHaveLength(2);
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(box.value).toBe('/');
  });

  it('panel info kontak menyimpan label dan catatan', async () => {
    const calls = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Info kontak' }));
    const label = await screen.findByLabelText('Label');
    fireEvent.change(label, { target: { value: 'Reseller' } });
    fireEvent.keyDown(label, { key: 'Enter' });
    expect(screen.getByRole('button', { name: 'Hapus label reseller' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Catatan internal'), { target: { value: 'Sudah transfer DP' } });
    fireEvent.click(screen.getByRole('button', { name: /simpan/i }));
    await vi.waitFor(() =>
      expect(calls.find((c) => c.url === '/api/contacts/1' && c.body)?.body).toEqual({
        customName: null,
        notes: 'Sudah transfer DP',
        tags: ['reseller'],
      }),
    );
  });

  it('staf melampirkan gambar; teks yang diketik menjadi keterangan', async () => {
    const calls = setup({ mode: 'DITANGANI', assignedUserId: staff.id, assignedUserName: staff.name });
    const box = (await screen.findByLabelText('Balasan staf')) as HTMLTextAreaElement;
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'foto.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Lampirkan gambar'), { target: { files: [file] } });
    expect(await screen.findByAltText('Gambar yang akan dikirim')).toBeInTheDocument();
    expect(box).toHaveAttribute('placeholder', 'Keterangan gambar (opsional)');
    fireEvent.change(box, { target: { value: 'Ini fotonya Kak' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim balasan' }));
    await vi.waitFor(() => {
      const body = calls.find((c) => c.url.endsWith('/reply-image'))?.body as { image: string; caption: string };
      expect(body.caption).toBe('Ini fotonya Kak');
      expect(body.image).toMatch(/^data:image\/png;base64,/);
    });
    await vi.waitFor(() => expect(screen.queryByAltText('Gambar yang akan dikirim')).not.toBeInTheDocument());
  });
});
