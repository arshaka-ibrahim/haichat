import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuickRepliesPage } from './QuickRepliesPage';

function setup() {
  const calls: { url: string; method?: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method: init?.method, body });
      if (init?.method === 'POST') return new Response(JSON.stringify({ id: 1, ...body, updatedAt: '' }));
      return new Response(JSON.stringify([]));
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <QuickRepliesPage />
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('halaman balasan cepat', () => {
  it('menolak pintasan berspasi, lalu menyimpan pintasan yang benar tanpa garis miring', async () => {
    const calls = setup();
    expect(await screen.findByText(/Belum ada balasan cepat/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /tambah/i }));
    fireEvent.change(screen.getByLabelText('Pintasan'), { target: { value: 'dua kata' } });
    fireEvent.change(screen.getByLabelText('Isi balasan'), { target: { value: 'Halo {nama}' } });
    fireEvent.click(screen.getByRole('button', { name: /simpan/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Pintasan hanya huruf kecil/);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    fireEvent.change(screen.getByLabelText('Pintasan'), { target: { value: '/Salam' } });
    fireEvent.click(screen.getByRole('button', { name: /simpan/i }));
    await vi.waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ shortcut: 'salam', text: 'Halo {nama}' }),
    );
  });
});
