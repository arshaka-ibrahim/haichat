import { whatsappStatusSchema } from '@haichat/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, LogOut, ShieldAlert, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api, errorMessage } from '@/lib/api';

const key = ['whatsapp'] as const;

function timeAgo(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

export function WhatsappPage() {
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: key,
    queryFn: () => api('/api/whatsapp', whatsappStatusSchema),
    // Saat menunggu scan atau menyambung, status berubah cepat.
    refetchInterval: (q) => (q.state.data && ['qr', 'connecting'].includes(q.state.data.state) ? 2_000 : 15_000),
  });
  const connect = useMutation({
    mutationFn: () => api('/api/whatsapp/connect', whatsappStatusSchema, { method: 'POST' }),
    onSuccess: (s) => qc.setQueryData(key, s),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const logout = useMutation({
    mutationFn: () => api('/api/whatsapp/logout', whatsappStatusSchema, { method: 'POST' }),
    onSuccess: (s) => qc.setQueryData(key, s),
    onError: (err) => toast.error(errorMessage(err)),
  });

  const s = status.data;

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4 px-4 py-6">
      <PageHeader title="WhatsApp" description="Tautkan nomor WhatsApp yang akan dijawab AI." />

      {status.isPending ? (
        <div className="grid place-items-center py-12" role="status" aria-label="Memuat">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : status.isError ? (
        <p className="text-sm text-destructive">{errorMessage(status.error)}</p>
      ) : s?.state === 'connected' ? (
        <Card>
          <CardHeader className="flex-row items-center gap-3">
            <CheckCircle2 className="size-6 text-primary" />
            <div>
              <CardTitle className="text-base">Tersambung</CardTitle>
              <p className="text-sm text-muted-foreground">{s.phone ? `+${s.phone}` : 'Nomor tertaut'}</p>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm">
            <p className="text-muted-foreground">
              Pesan pelanggan terakhir: {s.lastInboundAt ? timeAgo(s.lastInboundAt) : 'belum ada sejak server menyala'}.
              Bila lama tidak ada pesan padahal biasanya ramai, coba buka WhatsApp di HP untuk memastikan perangkat
              masih tertaut.
            </p>
            <Button
              variant="outline"
              className="justify-self-start text-destructive"
              disabled={logout.isPending}
              onClick={() =>
                window.confirm('Putuskan nomor ini? AI berhenti membalas sampai nomor ditautkan lagi.') &&
                logout.mutate(undefined, { onSuccess: () => toast.success('Nomor WhatsApp diputuskan') })
              }
            >
              {logout.isPending ? <Loader2 className="animate-spin" /> : <LogOut />} Putuskan
            </Button>
          </CardContent>
        </Card>
      ) : s?.state === 'qr' && s.qrDataUrl ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Scan kode QR</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-start">
            <img
              src={s.qrDataUrl}
              alt="Kode QR untuk menautkan WhatsApp"
              className="size-64 justify-self-center rounded-lg bg-white p-2"
            />
            <ol className="grid list-decimal gap-2 pl-5 text-sm">
              <li>Buka WhatsApp di HP yang nomornya akan dipakai.</li>
              <li>
                Ketuk <strong>Perangkat tertaut</strong> (di menu titik tiga atau Pengaturan).
              </li>
              <li>
                Ketuk <strong>Tautkan perangkat</strong>, lalu arahkan kamera ke kode ini.
              </li>
              <li className="text-muted-foreground">Kode diperbarui otomatis selama beberapa menit.</li>
            </ol>
            <Button
              variant="ghost"
              className="justify-self-start sm:col-span-2"
              disabled={logout.isPending}
              onClick={() => logout.mutate(undefined, { onSuccess: () => toast('Penautan dibatalkan') })}
            >
              Batal
            </Button>
          </CardContent>
        </Card>
      ) : s?.state === 'connecting' ? (
        <div className="flex items-center gap-2 rounded-xl border bg-card p-4 text-sm" role="status">
          <Loader2 className="size-4 animate-spin" /> Menyambungkan ke WhatsApp…
        </div>
      ) : (
        <Card>
          <CardHeader className="flex-row items-center gap-3">
            <Smartphone className="size-6 text-muted-foreground" />
            <CardTitle className="text-base">Belum tertaut</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm">
            <div className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              <p>
                Koneksi memakai library tidak resmi: nomor bisa diblokir WhatsApp. Pakai nomor khusus, bukan nomor utama
                usaha. HaiChat hanya membalas chat masuk, tidak mengirim pesan massal.
              </p>
            </div>
            <Button className="justify-self-start" disabled={connect.isPending} onClick={() => connect.mutate()}>
              {connect.isPending ? <Loader2 className="animate-spin" /> : <Smartphone />} Tautkan nomor
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
