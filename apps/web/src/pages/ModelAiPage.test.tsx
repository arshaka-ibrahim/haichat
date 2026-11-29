import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelAiPage } from './ModelAiPage';

const savedPrimary = {
  role: 'primary',
  preset: 'openai',
  baseUrl: 'https://api.openai.com/v1',
  model: 'model-uji',
  vision: false,
  hasApiKey: true,
  apiKeyHint: 'abcd',
  updatedAt: '2026-11-28T00:00:00.000Z',
};

function setup(responses: Record<string, unknown>) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify(responses[url] ?? { error: 'x' }), { status: responses[url] ? 200 : 500 });
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ModelAiPage />
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('halaman Model AI', () => {
  it('menampilkan key tersimpan hanya sebagai 4 karakter terakhir', async () => {
    setup({ '/api/llm': { primary: savedPrimary, fallback: null } });
    const key = await screen.findByLabelText('API key');
    expect(key).toHaveValue('');
    expect(key).toHaveAttribute('placeholder', expect.stringContaining('…abcd'));
    expect(screen.getByRole('button', { name: /tambah model cadangan/i })).toBeInTheDocument();
  });

  it('mengganti penyedia mengisi URL preset', async () => {
    setup({ '/api/llm': { primary: null, fallback: null } });
    fireEvent.change(await screen.findByLabelText('Penyedia'), { target: { value: 'groq' } });
    expect(screen.getByLabelText('URL API')).toHaveValue('https://api.groq.com/openai/v1');
  });

  it('menampilkan hasil uji koneksi per langkah', async () => {
    const calls = setup({
      '/api/llm': { primary: savedPrimary, fallback: null },
      '/api/llm/test': {
        ok: false,
        steps: [
          { id: 'chat', label: 'Model menjawab', ok: true, message: 'Model menjawab: "OK"', latencyMs: 800 },
          {
            id: 'tools',
            label: 'Model memakai tool',
            ok: false,
            message: 'Model menjawab tanpa memanggil tool.',
            latencyMs: 900,
          },
        ],
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: /uji koneksi/i }));
    expect(await screen.findByText('Model menjawab tanpa memanggil tool.')).toBeInTheDocument();
    // Key tidak diisi ulang: tidak ikut dikirim, server memakai key tersimpan.
    const body = calls.find((c) => c.url === '/api/llm/test')?.body as Record<string, unknown>;
    expect(body.apiKey).toBeUndefined();
  });

  it('sakelar membaca gambar ikut tersimpan', async () => {
    const calls = setup({
      '/api/llm': { primary: savedPrimary, fallback: null },
      '/api/llm/primary': { ...savedPrimary, vision: true },
    });
    const toggle = await screen.findByLabelText(/Model ini bisa membaca gambar/);
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: /^simpan$/i }));
    await vi.waitFor(() =>
      expect((calls.find((c) => c.url === '/api/llm/primary')?.body as { vision?: boolean } | undefined)?.vision).toBe(
        true,
      ),
    );
  });
});
