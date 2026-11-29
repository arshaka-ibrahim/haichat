import type { Analytics } from '@haichat/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalyticsPage } from './AnalyticsPage';

const base: Analytics = {
  days: 7,
  from: '2026-11-23',
  to: '2026-11-29',
  conversations: 4,
  customerMessages: 9,
  resolvedByAi: 3,
  handoffs: 1,
  handoffReasons: [{ reason: 'Pelanggan minta refund', count: 1 }],
  responseAiSec: 12,
  responseStaffSec: 125,
  tokens: { prompt: 12000, completion: 900 },
  tokensByModel: [{ model: 'model-a', prompt: 12000, completion: 900 }],
  costEstimate: null,
  pricing: null,
  daily: ['23', '24', '25', '26', '27', '28', '29'].map((d, i) => ({
    date: `2026-11-${d}`,
    conversations: i === 6 ? 3 : i === 5 ? 1 : 0,
    handoffs: i === 6 ? 1 : 0,
  })),
};

function setup() {
  const calls: { url: string; method?: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method: init?.method, body });
      if (init?.method === 'PUT') return new Response(JSON.stringify(body));
      const days = Number(new URL(url, 'http://x').searchParams.get('days'));
      return new Response(JSON.stringify({ ...base, days }));
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AnalyticsPage />
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('halaman analitik', () => {
  it('menampilkan ringkasan, alasan handoff, dan tabel harian untuk pembaca layar', async () => {
    setup();
    expect(await screen.findByText('75%')).toBeInTheDocument();
    expect(screen.getByText('3 dari 4 chat')).toBeInTheDocument();
    expect(screen.getByText('12 dtk')).toBeInTheDocument();
    expect(screen.getByText(/Staf: 2 mnt 5 dtk/)).toBeInTheDocument();
    expect(screen.getByText('Pelanggan minta refund')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Chat per hari' })).toBeInTheDocument();
    expect(screen.getByText('Isi harga token di bawah')).toBeInTheDocument();
  });

  it('ganti rentang memuat ulang data, dan harga token dikirim sebagai angka Rupiah', async () => {
    const calls = setup();
    await screen.findByText('75%');
    fireEvent.click(screen.getByRole('button', { name: '30 hari' }));
    await vi.waitFor(() => expect(calls.some((c) => c.url === '/api/analytics?days=30')).toBe(true));

    fireEvent.change(screen.getByLabelText('Masukan / 1 jt token'), { target: { value: 'Rp15.000' } });
    fireEvent.change(screen.getByLabelText('Jawaban / 1 jt token'), { target: { value: '60.000' } });
    fireEvent.click(screen.getByRole('button', { name: /simpan/i }));
    await vi.waitFor(() =>
      expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ inputPerMillion: 15000, outputPerMillion: 60000 }),
    );
  });
});
