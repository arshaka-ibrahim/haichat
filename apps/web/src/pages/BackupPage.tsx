import type { BackupSummary } from '@haichat/shared';
import { AlertTriangle, Download, Loader2, RotateCcw, Upload } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { useBackupStatus, useCancelRestore, useRestartToRestore, useStageRestore } from '@/lib/backup';

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

const size = (bytes: number | null) =>
  bytes === null
    ? 'folder'
    : bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} KB`
      : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function BackupPage() {
  const status = useBackupStatus();
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4 px-4 py-6">
      <PageHeader
        title={t('Backup & pulihkan')}
        description={t('Simpan salinan data di tempat lain, dan pulihkan bila perlu.')}
      />
      <DownloadCard />
      {status.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : status.isError ? (
        <p className="text-sm text-destructive">{errorMessage(status.error)}</p>
      ) : (
        <>
          {status.data.pendingRestore ? <PendingCard summary={status.data.pendingRestore} /> : <RestoreCard />}
          <StoredCard stored={status.data.stored} />
        </>
      )}
    </div>
  );
}

function DownloadCard() {
  const [withWhatsapp, setWithWhatsapp] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Unduh backup')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t(
            'Berisi produk, percakapan, kontak, pengaturan, dan kunci enkripsi API key. Simpan di tempat aman (mis. Google Drive pribadi), jangan dibagikan.',
          )}
        </p>
      </CardHeader>
      <CardContent className="grid gap-3">
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-primary"
            checked={withWhatsapp}
            onChange={(e) => setWithWhatsapp(e.target.checked)}
          />
          <span className="grid gap-0.5">
            <span className="font-medium">{t('Sertakan sesi WhatsApp')}</span>
            <span className="text-xs text-muted-foreground">
              {t(
                'Setelah dipulihkan, nomor tidak perlu ditautkan ulang lewat QR. Siapa pun yang memegang file ini bisa memakai sesi itu, jadi jaga lebih ketat.',
              )}
            </span>
          </span>
        </label>
        <Button asChild className="justify-self-start">
          <a href={`/api/backup/download${withWhatsapp ? '?wa=1' : ''}`} download>
            <Download /> {t('Unduh backup')}
          </a>
        </Button>
      </CardContent>
    </Card>
  );
}

function RestoreCard() {
  const stage = useStageRestore();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Pulihkan dari backup')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t(
            'File diperiksa dulu. Data baru diganti saat server dimulai ulang, dan data sekarang tetap disimpan sebagai salinan.',
          )}
        </p>
      </CardHeader>
      <CardContent>
        <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center text-sm hover:bg-muted/50">
          {stage.isPending ? (
            <Loader2 className="size-5 animate-spin" />
          ) : (
            <Upload className="size-5 text-muted-foreground" />
          )}
          {stage.isPending ? t('Memeriksa backup…') : t('Ketuk untuk memilih file backup (.zip)')}
          <input
            type="file"
            accept=".zip,application/zip"
            className="sr-only"
            disabled={stage.isPending}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) stage.mutate(file);
              e.target.value = '';
            }}
          />
        </label>
      </CardContent>
    </Card>
  );
}

function PendingCard({ summary }: { summary: BackupSummary }) {
  const cancel = useCancelRestore();
  const restart = useRestartToRestore();
  return (
    <Card className="border-amber-500/60">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <AlertTriangle className="size-4 text-amber-500" /> {t('Pemulihan siap diterapkan')}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <ul className="grid gap-1 text-muted-foreground">
          <li>
            {t('Backup tanggal {tanggal} (HaiChat {versi})', {
              tanggal: dateTime(summary.createdAt),
              versi: summary.appVersion,
            })}
          </li>
          <li>
            {summary.includesWhatsapp
              ? t('Termasuk sesi WhatsApp')
              : t('Tanpa sesi WhatsApp (sesi sekarang tetap dipakai)')}
          </li>
          {!summary.includesSecretKey ? (
            <li>{t('Tanpa kunci enkripsi: API key model AI perlu diisi ulang.')}</li>
          ) : null}
        </ul>
        <p>
          {t(
            'Server akan berhenti sebentar lalu menyala lagi. Chat yang masuk selama itu tetap diterima WhatsApp dan dijawab setelah server menyala.',
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => window.confirm(t('Ganti data sekarang dengan isi backup ini?')) && restart.mutate()}
            disabled={restart.isPending}
          >
            {restart.isPending ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            {restart.isPending ? t('Menunggu server menyala…') : t('Mulai ulang & pulihkan')}
          </Button>
          <Button variant="ghost" onClick={() => cancel.mutate()} disabled={restart.isPending || cancel.isPending}>
            {t('Batalkan')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function StoredCard({ stored }: { stored: { name: string; size: number | null; createdAt: string }[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Salinan otomatis di server')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t(
            'Dibuat sebelum pembaruan database dan sebelum pemulihan, di folder backups pada data HaiChat. Ini tidak menggantikan backup di tempat lain.',
          )}
        </p>
      </CardHeader>
      <CardContent>
        {stored.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('Belum ada.')}</p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {stored.map((s) => (
              <li key={s.name} className="flex flex-wrap justify-between gap-x-3">
                <code className="break-all">{s.name}</code>
                <span className="text-muted-foreground">
                  {dateTime(s.createdAt)} · {size(s.size)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
