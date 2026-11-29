import type { Category } from '@haichat/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CategoriesPage } from './CategoriesPage';
import { ProductEditorPage } from './ProductEditorPage';

function wrap(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const kaos: Category = {
  id: 3,
  name: 'Kaos',
  productCount: 2,
  fields: [{ key: 'bahan', label: 'Bahan', type: 'choice', choices: ['Katun', 'Polyester'], unit: '' }],
};

let requests: { url: string; method?: string; body?: unknown }[] = [];
beforeEach(() => {
  requests = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ url, method: init?.method, body });
      if (url === '/api/categories' && (init?.method ?? 'GET') === 'GET') return new Response(JSON.stringify([kaos]));
      if (init?.method === 'PUT') return new Response(JSON.stringify({ ...kaos, ...body }));
      return new Response(JSON.stringify([]));
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('kategori & kolom tambahan', () => {
  it('menambah kolom angka bersatuan; kunci kolom baru dibuat dari nama, kolom lama tetap', async () => {
    wrap(<CategoriesPage />);
    expect(await screen.findByText(/2 produk · Bahan/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ubah kategori Kaos' }));
    fireEvent.click(screen.getByRole('button', { name: /tambah kolom/i }));
    const labels = screen.getAllByLabelText('Nama kolom');
    fireEvent.change(labels[1] as HTMLElement, { target: { value: 'Berat Bersih' } });
    fireEvent.change(screen.getAllByLabelText('Jenis')[1] as HTMLElement, { target: { value: 'number' } });
    fireEvent.change(screen.getByLabelText('Satuan (opsional)'), { target: { value: 'gram' } });
    fireEvent.click(screen.getByRole('button', { name: /simpan/i }));
    await vi.waitFor(() =>
      expect(requests.find((r) => r.method === 'PUT')?.body).toEqual({
        name: 'Kaos',
        fields: [
          kaos.fields[0],
          { key: 'berat_bersih', label: 'Berat Bersih', type: 'number', choices: [], unit: 'gram' },
        ],
      }),
    );
  });

  it('kolom pilihan tanpa pilihan ditolak sebelum dikirim', async () => {
    wrap(<CategoriesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ubah kategori Kaos' }));
    fireEvent.change(screen.getByLabelText('Pilihan (pisahkan dengan koma)'), { target: { value: ' , ' } });
    fireEvent.click(screen.getByRole('button', { name: /simpan/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('butuh minimal satu pilihan');
    expect(requests.some((r) => r.method === 'PUT')).toBe(false);
  });

  it('editor produk menampilkan kolom kategori terpilih', async () => {
    wrap(<ProductEditorPage id={null} />);
    expect(screen.queryByText('Detail kategori')).not.toBeInTheDocument();
    const select = screen.getByLabelText('Kategori');
    await screen.findByRole('option', { name: 'Kaos' });
    fireEvent.change(select, { target: { value: '3' } });
    expect(await screen.findByText('Detail kategori')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Polyester' })).toBeInTheDocument();
  });
});
