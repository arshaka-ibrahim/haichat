import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductEditorPage } from './ProductEditorPage';
import { ProductsPage } from './ProductsPage';

function wrap(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

let requests: { url: string; init?: RequestInit }[] = [];
beforeEach(() => {
  requests = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requests.push({ url, init });
      return new Response(JSON.stringify([]), { status: 200 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('daftar produk', () => {
  it('saat kosong menawarkan tambah, impor, dan data contoh', async () => {
    wrap(<ProductsPage canEdit />);
    expect(await screen.findByText('Belum ada produk')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /isi data contoh/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /impor excel\/csv/i })).toHaveAttribute('href', '/produk/impor');
  });

  it('agen tidak melihat tombol ubah', async () => {
    wrap(<ProductsPage canEdit={false} />);
    await screen.findByText('Belum ada produk');
    expect(screen.queryByRole('button', { name: /isi data contoh/i })).not.toBeInTheDocument();
  });
});

describe('editor produk', () => {
  it('membuat varian otomatis dari opsi dan mempertahankan harga yang sudah diisi', async () => {
    wrap(<ProductEditorPage id={null} />);
    fireEvent.change(screen.getByLabelText('Harga Standar'), { target: { value: 'Rp45.000' } });
    fireEvent.blur(screen.getByLabelText('Harga Standar'));

    fireEvent.click(screen.getByRole('button', { name: /tambah varian/i }));
    fireEvent.change(screen.getByLabelText('Jenis varian'), { target: { value: 'Ukuran' } });
    fireEvent.change(screen.getByLabelText(/Pilihan/), { target: { value: 'S, M, L' } });
    fireEvent.blur(screen.getByLabelText(/Pilihan/));

    expect(await screen.findByText('Harga & stok per varian (3)')).toBeInTheDocument();
    expect(screen.getByLabelText('Harga L')).toHaveValue('Rp45.000');
  });

  it('menolak simpan tanpa nama produk tanpa memanggil server', async () => {
    wrap(<ProductEditorPage id={null} />);
    fireEvent.click(screen.getByRole('button', { name: /simpan/i }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/Nama produk wajib diisi/)).toBeInTheDocument();
    expect(requests.some((r) => r.init?.method === 'POST')).toBe(false);
  });
});
