import { personaTemplates } from '@haichat/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PersonaPage } from './PersonaPage';
import { type Bubble, Playground } from './Playground';

function TestPlayground(props: { dirty: boolean }) {
  const conversation = useState<Bubble[]>([]);
  return <Playground persona={persona} dirty={props.dirty} conversation={conversation} />;
}

function wrap(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function mockFetch(handler: (url: string, body: unknown) => { status?: number; body: unknown }) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, body });
      const r = handler(url, body);
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

const persona = { ...personaTemplates.umum.persona, aiName: 'Rani' };

describe('playground', () => {
  it('mengirim persona yang sedang diedit dan menampilkan data yang dipakai AI', async () => {
    const calls = mockFetch(() => ({
      body: {
        outcome: 'reply',
        bubbles: [{ text: 'Celana Jogger Santai harganya Rp75.000 Kak.', typingMs: 1000 }],
        images: [],
        handoffReason: null,
        attempts: [
          {
            draft: 'Lagi diskon 20% Kak',
            issues: [{ kind: 'promo', detail: 'menyebut "diskon" padahal tidak ada di data toko' }],
          },
        ],
        trace: [{ tool: 'cari_produk', arguments: '{"kata":"celana"}', summary: '1 produk: Celana Jogger Santai' }],
        model: 'model-uji',
        usedFallback: false,
        usage: { promptTokens: 100, completionTokens: 20 },
      },
    }));
    wrap(<TestPlayground dirty />);
    fireEvent.change(screen.getByLabelText('Pesan pelanggan'), { target: { value: 'harga celana?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim' }));

    expect(await screen.findByText('Celana Jogger Santai harganya Rp75.000 Kak.')).toBeInTheDocument();
    expect(screen.getByText(/Data yang dipakai \(1\)/)).toBeInTheDocument();
    expect(screen.getByText('Pemeriksa menolak 1 draf')).toBeInTheDocument();
    expect(calls[0]?.body).toMatchObject({
      messages: [{ from: 'customer', text: 'harga celana?' }],
      persona: { aiName: 'Rani' },
    });
  });

  it('mengarahkan ke Model AI bila model belum diatur', async () => {
    mockFetch(() => ({ status: 409, body: { error: 'Model AI belum diatur.' } }));
    wrap(<TestPlayground dirty={false} />);
    fireEvent.click(screen.getByRole('button', { name: /celana jogger/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Model AI belum diatur.');
    expect(screen.getByRole('link', { name: /buka model ai/i })).toHaveAttribute('href', '/model-ai');
  });
});

describe('formulir persona', () => {
  it('mulai dari template dan menolak simpan tanpa nama AI', async () => {
    const calls = mockFetch((url) => {
      if (url === '/api/persona') return { body: { current: null, history: [] } };
      if (url === '/api/setup/status')
        return {
          body: {
            hasOwner: true,
            business: { name: 'Toko Sinar Contoh', type: 'pakaian anak', timezone: 'Asia/Jakarta' },
            whatsappRiskAcknowledged: true,
            completed: true,
          },
        };
      return { body: {} };
    });
    wrap(<PersonaPage />);
    const name = await screen.findByLabelText('Nama AI');
    expect(name).toHaveValue('Sari');
    expect(screen.getByLabelText('Tentang usaha')).toHaveValue('pakaian anak');

    fireEvent.change(name, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /simpan/i }));
    expect(await screen.findByText('Nama AI wajib diisi')).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/persona' && c.body)).toBe(false);
  });
});
