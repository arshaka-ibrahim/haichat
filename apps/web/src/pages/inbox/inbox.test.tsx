import type { ConversationSummary, User } from '@haichat/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatView } from './ChatView';

const staff: User = { id: 2, name: 'Staf Uji', email: 'staf@contoh.test', role: 'agent' };

const summary: ConversationSummary = {
  id: 1,
  contactName: 'Pelanggan Demo',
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
  createdAt: '2026-11-28T10:00:00.000Z',
  ...extra,
});

function setup(overrides: Partial<ConversationSummary> = {}) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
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
});
