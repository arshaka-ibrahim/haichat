import { defaultWorkingHours, emptyStoreDetails } from '@haichat/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoreInfoPage } from './StoreInfoPage';

function setup() {
  const calls: { url: string; method?: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url === '/api/faqs') return new Response(JSON.stringify([]));
      return new Response(JSON.stringify({ details: emptyStoreDetails, hours: defaultWorkingHours, openNow: true }));
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <StoreInfoPage />
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('halaman info toko', () => {
  it('menampilkan detail, jam kerja, dan FAQ kosong', async () => {
    setup();
    expect(await screen.findByLabelText('Alamat')).toBeInTheDocument();
    expect(await screen.findByText('Belum ada FAQ.')).toBeInTheDocument();
  });

  it('menolak jam tutup sebelum jam buka tanpa memanggil server', async () => {
    const calls = setup();
    fireEvent.click(await screen.findByLabelText(/Atur jam kerja/));
    fireEvent.change(screen.getByLabelText('Senin buka jam'), { target: { value: '18:00' } });
    const saveButtons = screen.getAllByRole('button', { name: /simpan/i });
    fireEvent.click(saveButtons[1] as HTMLElement);
    expect(await screen.findByText('Jam tutup harus setelah jam buka')).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/store/hours')).toBe(false);
  });
});
