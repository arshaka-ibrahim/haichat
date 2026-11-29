import { Component, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { t } from '@/i18n';

/** Bila halaman tetap gagal dimuat (mis. koneksi putus), tampilkan pesan dan tombol muat ulang, bukan layar kosong. */
export class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="grid min-h-[50dvh] place-items-center px-4 text-center">
        <div className="grid justify-items-center gap-3">
          <p className="text-sm">{t('Halaman gagal dimuat. Periksa koneksi, lalu muat ulang.')}</p>
          <Button variant="outline" onClick={() => location.reload()}>
            {t('Muat ulang')}
          </Button>
        </div>
      </div>
    );
  }
}
