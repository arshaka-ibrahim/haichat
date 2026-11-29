import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackupPage } from './BackupPage';

const summary = {
  createdAt: '2026-11-29T02:00:00.000Z',
  appVersion: '0.1.0',
  includesSecretKey: true,
  includesWhatsapp: false,
};

function setup(pending: typeof summary | null) {
  const calls: { url: string; method?: string; contentType?: string }[] = [];
  let state = pending;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const contentType = (init?.headers as Record<string, string> | undefined)?.['content-type'];
      calls.push({ url, method: init?.method, contentType });
      if (url === '/api/backup/restore' && init?.method === 'POST') {
        state = summary;
        return new Response(JSON.stringify(summary));
      }
      if (url === '/api/backup/restore' && init?.method === 'DELETE') {
        state = null;
        return new Response(JSON.stringify({ ok: true }));
      }
      return new Response(
        JSON.stringify({
          pendingRestore: state,
          stored: [{ name: 'sebelum-pembaruan-2026-11-28.db', size: 204800, createdAt: '2026-11-28T00:00:00Z' }],
        }),
      );
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BackupPage />
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('halaman backup', () => {
  it('tautan unduh ikut menyertakan sesi WhatsApp bila dicentang', async () => {
    setup(null);
    const link = await screen.findByRole('link', { name: /unduh backup/i });
    expect(link).toHaveAttribute('href', '/api/backup/download');
    fireEvent.click(screen.getByLabelText(/Sertakan sesi WhatsApp/));
    expect(link).toHaveAttribute('href', '/api/backup/download?wa=1');
    expect(await screen.findByText('sebelum-pembaruan-2026-11-28.db')).toBeInTheDocument();
  });

  it('file backup dikirim sebagai zip, lalu tampil kartu pemulihan yang bisa dibatalkan', async () => {
    const calls = setup(null);
    const input = (await screen.findByText(/memilih file backup/)).parentElement?.querySelector(
      'input',
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['PK'], 'backup.zip', { type: '' })] } });
    expect(await screen.findByText('Pemulihan siap diterapkan')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.contentType).toBe('application/zip');
    expect(screen.getByText(/Tanpa sesi WhatsApp/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Batalkan' }));
    expect(await screen.findByText(/memilih file backup/)).toBeInTheDocument();
  });
});
