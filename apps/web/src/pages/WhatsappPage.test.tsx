import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WhatsappPage } from './WhatsappPage';

const base = { qrDataUrl: null, phone: null, lastInboundAt: null, hasSession: false, provider: 'baileys' };
const settings = { provider: 'baileys', cloud: null };

function setup(responses: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (input: RequestInfo | URL) =>
        new Response(JSON.stringify({ '/api/whatsapp/settings': settings, ...responses }[String(input)]), {
          status: 200,
        }),
    ),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <WhatsappPage />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('halaman WhatsApp', () => {
  it('belum tertaut: menampilkan peringatan risiko lalu QR setelah ditautkan', async () => {
    setup({
      '/api/whatsapp': { ...base, state: 'disconnected' },
      '/api/whatsapp/connect': { ...base, state: 'qr', qrDataUrl: 'data:image/png;base64,AAAA' },
    });
    expect(await screen.findByText(/nomor bisa diblokir/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /tautkan nomor/i }));
    expect(await screen.findByAltText('Kode QR untuk menautkan WhatsApp')).toHaveAttribute(
      'src',
      'data:image/png;base64,AAAA',
    );
  });

  it('tersambung: menampilkan nomor dan tombol putuskan', async () => {
    setup({ '/api/whatsapp': { ...base, state: 'connected', phone: '6281200000009' } });
    expect(await screen.findByText('+6281200000009')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /putuskan/i })).toBeInTheDocument();
  });

  it('Cloud API: formulir, lalu alamat webhook dan verify token setelah disimpan', async () => {
    setup({
      '/api/whatsapp': { ...base, state: 'disconnected' },
      '/api/whatsapp/settings': {
        provider: 'baileys',
        cloud: {
          phoneNumberId: '123456',
          apiVersion: 'v26.0',
          hasAccessToken: true,
          hasAppSecret: true,
          verifyToken: 'token-verifikasi-uji',
        },
      },
    });
    fireEvent.click(await screen.findByRole('tab', { name: /cloud api resmi/i }));
    expect(await screen.findByLabelText('Phone number ID')).toHaveValue('123456');
    expect(screen.getByText('token-verifikasi-uji')).toBeInTheDocument();
    expect(screen.getByText(/\/api\/whatsapp\/cloud\/webhook$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /pakai cloud api/i })).toBeInTheDocument();
  });
});
