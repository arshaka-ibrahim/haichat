import { type ComponentType, lazy } from 'react';

const RELOAD_FLAG = 'haichat.muat-ulang-halaman';

/**
 * Halaman yang dimuat saat dibutuhkan. Setelah server diperbarui, berkas halaman versi lama sudah tidak ada;
 * tab yang masih terbuka akan gagal memuatnya, jadi halaman dimuat ulang sekali untuk mengambil versi baru.
 */
export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  return lazy(async () => {
    try {
      const component = await load();
      sessionStorage.removeItem(RELOAD_FLAG);
      return { default: component };
    } catch (err) {
      if (!sessionStorage.getItem(RELOAD_FLAG)) {
        sessionStorage.setItem(RELOAD_FLAG, '1');
        location.reload();
        return new Promise<never>(() => {});
      }
      throw err;
    }
  });
}
