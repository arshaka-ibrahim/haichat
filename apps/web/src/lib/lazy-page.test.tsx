import { render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageErrorBoundary } from '@/components/PageErrorBoundary';
import { lazyPage } from './lazy-page';

const reload = vi.fn();

beforeEach(() => {
  sessionStorage.clear();
  reload.mockClear();
  vi.stubGlobal('location', { ...window.location, reload });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function show(Page: ReturnType<typeof lazyPage>) {
  render(
    <PageErrorBoundary>
      <Suspense fallback={<p>memuat</p>}>
        <Page />
      </Suspense>
    </PageErrorBoundary>,
  );
}

describe('halaman yang dimuat saat dibutuhkan', () => {
  it('berhasil dimuat: tampil normal', async () => {
    show(lazyPage(async () => () => <h1>Halaman uji</h1>));
    expect(await screen.findByText('Halaman uji')).toBeInTheDocument();
  });

  it('berkas halaman hilang (server baru diperbarui): dimuat ulang sekali', async () => {
    show(lazyPage(() => Promise.reject(new Error('Failed to fetch dynamically imported module'))));
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem('haichat.muat-ulang-halaman')).toBe('1');
  });

  it('masih gagal setelah dimuat ulang: pesan dan tombol muat ulang, bukan layar kosong', async () => {
    sessionStorage.setItem('haichat.muat-ulang-halaman', '1');
    show(lazyPage(() => Promise.reject(new Error('offline'))));
    expect(await screen.findByRole('alert')).toHaveTextContent('Halaman gagal dimuat');
    expect(reload).not.toHaveBeenCalled();
  });
});
