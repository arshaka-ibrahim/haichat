import type { SetupStatus, User } from '@haichat/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { Wizard } from './Wizard';

const fresh: SetupStatus = { hasOwner: false, business: null, whatsappRiskAcknowledged: false, completed: false };
const owner: User = { id: 1, name: 'Pemilik Uji', email: 'pemilik@contoh.test', role: 'owner' };

function renderWizard(status: SetupStatus, user: User | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Wizard status={status} user={user} />
    </QueryClientProvider>,
  );
}

function mockFetch(responses: Record<string, unknown>) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const body = responses[String(input)];
    return new Response(JSON.stringify(body ?? { error: 'tidak ada' }), { status: body ? 200 : 404 });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('Wizard', () => {
  it('instalasi baru mulai dari sambutan lalu ke formulir akun pemilik', async () => {
    renderWizard(fresh);
    expect(screen.getByRole('heading', { name: 'Selamat datang' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /mulai/i }));
    expect(await screen.findByRole('heading', { name: 'Akun pemilik' })).toBeInTheDocument();
    expect(screen.getByLabelText('Kode setup')).toBeInTheDocument();
  });

  it('menampilkan pesan validasi tanpa memanggil server bila formulir kosong', async () => {
    const fetchMock = mockFetch({});
    renderWizard(fresh);
    fireEvent.click(screen.getByRole('button', { name: /mulai/i }));
    fireEvent.click(await screen.findByRole('button', { name: /buat akun/i }));

    expect(await screen.findByText('Nama wajib diisi')).toBeInTheDocument();
    expect(screen.getByText('Minimal 12 karakter')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('membuat akun pemilik lalu lanjut ke info bisnis', async () => {
    let ownerCreated = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      let body: unknown = { error: 'tidak ada' };
      if (url === '/api/setup/status') body = { ...fresh, hasOwner: ownerCreated };
      if (url === '/api/auth/me') body = { user: null };
      if (url === '/api/setup/owner' && init?.method === 'POST') {
        ownerCreated = true;
        body = { user: owner };
      }
      return new Response(JSON.stringify(body), { status: 'error' in (body as object) ? 404 : 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /mulai/i }));
    await screen.findByLabelText('Kode setup');

    fireEvent.change(screen.getByLabelText('Kode setup'), { target: { value: 'abcd-efgh' } });
    fireEvent.change(screen.getByLabelText('Nama'), { target: { value: owner.name } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: owner.email } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'kata-sandi-uji-panjang' } });
    fireEvent.click(screen.getByRole('button', { name: /buat akun/i }));

    expect(await screen.findByRole('heading', { name: 'Info bisnis' })).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([url]) => String(url) === '/api/setup/owner');
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ setupCode: 'ABCD-EFGH', email: owner.email });
  });

  it('melanjutkan dari langkah terakhir yang belum selesai', () => {
    const business = { name: 'Toko Sinar Contoh', type: '', timezone: 'Asia/Jakarta' };
    renderWizard({ ...fresh, hasOwner: true, business }, owner);
    expect(screen.getByRole('heading', { name: 'Model AI' })).toBeInTheDocument();
  });

  it('meminta login bila pemilik sudah ada tetapi belum masuk', () => {
    renderWizard({ ...fresh, hasOwner: true });
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Kode setup')).not.toBeInTheDocument();
  });
});
