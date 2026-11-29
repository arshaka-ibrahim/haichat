import type { Order } from '@haichat/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderForm } from './OrderForm';
import { OrderDetailPage, OrdersPage } from './OrdersPage';

function wrap(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const baseOrder: Order = {
  id: 7,
  status: 'BARU',
  conversationId: 3,
  customerName: 'Bu Rina',
  phone: '0812',
  address: 'Jl. Contoh 1',
  note: '',
  items: [{ variantId: 11, productName: 'Kaos Contoh', variantLabel: 'M', price: 45_000, quantity: 2 }],
  subtotal: 90_000,
  shippingFee: null,
  total: null,
  createdBy: 'staff',
  history: [{ status: 'BARU', at: '2026-11-29T03:00:00.000Z', by: 'Pemilik Uji' }],
  createdAt: '2026-11-29T03:00:00.000Z',
  updatedAt: '2026-11-29T03:00:00.000Z',
};

function stub(routes: Record<string, unknown>) {
  const calls: { url: string; method?: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method: init?.method, body });
      const key = Object.keys(routes).find((k) => url.startsWith(k));
      const value = key ? routes[key] : [];
      return new Response(JSON.stringify(typeof value === 'function' ? value(body) : value));
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('pesanan', () => {
  it('modul mati: halaman menawarkan aktivasi untuk pemilik/admin', async () => {
    const calls = stub({ '/api/orders/settings': { enabled: false }, '/api/orders': [] });
    wrap(<OrdersPage canEdit />);
    fireEvent.click(await screen.findByRole('button', { name: 'Aktifkan modul pesanan' }));
    await vi.waitFor(() =>
      expect(calls.find((c) => c.method === 'PUT' && c.url === '/api/orders/settings')?.body).toEqual({
        enabled: true,
      }),
    );
  });

  it('formulir: pilih produk → varian, atur jumlah, lalu kirim variantId & jumlah saja', async () => {
    const calls = stub({
      '/api/products?': [
        {
          id: 1,
          name: 'Kaos Contoh',
          categoryId: null,
          categoryName: null,
          status: 'active',
          variantCount: 1,
          minPrice: 45_000,
          maxPrice: 45_000,
          hasAskPrice: false,
          totalStock: 4,
          updatedAt: '',
        },
      ],
      '/api/products/1': {
        id: 1,
        name: 'Kaos Contoh',
        description: '',
        categoryId: null,
        status: 'active',
        attributes: {},
        images: [],
        options: [{ name: 'Ukuran', values: ['M'] }],
        variants: [{ id: 11, optionValues: { Ukuran: 'M' }, sku: null, price: 45_000, stock: 4, active: true }],
        updatedAt: '',
      },
      '/api/orders': baseOrder,
    });
    const created = vi.fn();
    wrap(<OrderForm conversationId={3} defaultName="Bu Rina" onCreated={created} />);
    fireEvent.change(screen.getByLabelText('Cari produk untuk pesanan'), { target: { value: 'kaos' } });
    fireEvent.click(await screen.findByRole('button', { name: /Kaos Contoh/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^M/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tambah Kaos Contoh (M)' }));
    expect(screen.getByText('Rp90.000')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /simpan/i }));
    await vi.waitFor(() =>
      expect(calls.find((c) => c.method === 'POST' && c.url === '/api/orders')?.body).toEqual({
        conversationId: 3,
        customerName: 'Bu Rina',
        phone: '',
        address: '',
        note: '',
        items: [{ variantId: 11, quantity: 2 }],
      }),
    );
    await vi.waitFor(() => expect(created).toHaveBeenCalled());
  });

  it('konfirmasi meminta ongkir dulu, lalu mengirimnya dalam Rupiah', async () => {
    const calls = stub({
      '/api/orders/7/status': (body: { shippingFee: number }) => ({
        ...baseOrder,
        status: 'DIKONFIRMASI',
        shippingFee: body.shippingFee,
        total: 90_000 + body.shippingFee,
      }),
      '/api/orders/7': baseOrder,
    });
    wrap(<OrderDetailPage id={7} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Konfirmasi' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Isi ongkir/);
    fireEvent.change(screen.getByLabelText('Ongkir'), { target: { value: 'Rp12.000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Konfirmasi' }));
    await vi.waitFor(() =>
      expect(calls.find((c) => c.url === '/api/orders/7/status')?.body).toEqual({
        status: 'DIKONFIRMASI',
        shippingFee: 12_000,
      }),
    );
    expect(await screen.findByText('Rp102.000')).toBeInTheDocument();
  });

  it('data pemesan bisa diubah sebelum dikirim, dan tombolnya hilang setelah dikirim', async () => {
    const calls = stub({
      '/api/orders/7': (body: unknown) => (body ? { ...baseOrder, ...(body as object) } : baseOrder),
    });
    wrap(<OrderDetailPage id={7} />);
    fireEvent.click(await screen.findByRole('button', { name: /Ubah data pemesan/ }));
    fireEvent.change(screen.getByLabelText('Alamat kirim'), { target: { value: 'Jl. Baru 2' } });
    fireEvent.click(screen.getByRole('button', { name: /simpan/i }));
    await vi.waitFor(() =>
      expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
        customerName: 'Bu Rina',
        phone: '0812',
        address: 'Jl. Baru 2',
        note: '',
      }),
    );
    expect(await screen.findByText('Jl. Baru 2')).toBeInTheDocument();
  });

  it('pesanan yang sudah dikirim tidak menampilkan tombol ubah', async () => {
    stub({ '/api/orders/7': { ...baseOrder, status: 'DIKIRIM', shippingFee: 0, total: 90_000 } });
    wrap(<OrderDetailPage id={7} />);
    expect(await screen.findByText('Dikirim')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ubah data pemesan/ })).not.toBeInTheDocument();
  });
});
