import {
  type CloudConfigInput,
  cloudConfigInputSchema,
  DEFAULT_GRAPH_API_VERSION,
  type WhatsappSettings,
  whatsappSettingsSchema,
  whatsappStatusSchema,
} from '@haichat/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, Loader2, ShieldAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { FormField } from '@/components/FormField';
import { SaveBar } from '@/components/form-parts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { t } from '@/i18n';
import { api, errorMessage } from '@/lib/api';

export const WEBHOOK_PATH = '/api/whatsapp/cloud/webhook';

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-md border bg-muted px-2 py-2 text-xs">{value}</code>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t('Salin {apa}', { apa: label })}
          onClick={() =>
            navigator.clipboard?.writeText(value).then(
              () => toast.success(t('Disalin')),
              () => toast.error(t('Gagal menyalin, salin manual')),
            )
          }
        >
          <Copy />
        </Button>
      </div>
    </div>
  );
}

/** Pengaturan WhatsApp Cloud API resmi (ADR 0009). */
export function WhatsappCloudPanel({ settings }: { settings: WhatsappSettings }) {
  const qc = useQueryClient();
  const saved = settings.cloud;
  const [form, setForm] = useState<CloudConfigInput>({
    phoneNumberId: saved?.phoneNumberId ?? '',
    apiVersion: saved?.apiVersion ?? DEFAULT_GRAPH_API_VERSION,
    accessToken: '',
    appSecret: '',
  });
  const [error, setError] = useState<string>();
  const refresh = (s: WhatsappSettings) => {
    qc.setQueryData(['whatsapp', 'settings'], s);
    void qc.invalidateQueries({ queryKey: ['whatsapp'] });
  };
  const save = useMutation({
    mutationFn: (body: CloudConfigInput) => api('/api/whatsapp/cloud', whatsappSettingsSchema, { method: 'PUT', body }),
    onSuccess: (s) => {
      refresh(s);
      setForm((f) => ({ ...f, accessToken: '', appSecret: '' }));
      toast.success(t('Pengaturan Cloud API disimpan'));
    },
    onError: (err) => setError(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: () => api('/api/whatsapp/cloud', whatsappSettingsSchema, { method: 'DELETE' }),
    onSuccess: (s) => {
      refresh(s);
      toast.success(t('Pengaturan Cloud API dihapus'));
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const activateCloud = useMutation({
    mutationFn: async () => {
      await api('/api/whatsapp/provider', whatsappStatusSchema, { method: 'PUT', body: { provider: 'cloud' } });
      return api('/api/whatsapp/connect', whatsappStatusSchema, { method: 'POST' });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['whatsapp'] });
      toast.success(t('WhatsApp Cloud API dipakai'));
    },
    onError: (err) => {
      void qc.invalidateQueries({ queryKey: ['whatsapp'] });
      toast.error(errorMessage(err));
    },
  });

  const webhookUrl = `${window.location.origin}${WEBHOOK_PATH}`;
  const reachable =
    window.location.protocol === 'https:' && !/^(localhost|127\.|192\.168\.|10\.)/.test(window.location.hostname);

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('WhatsApp Cloud API (resmi dari Meta)')}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {t(
              'Tidak berisiko diblokir karena library tidak resmi. Butuh akun Meta Business, aplikasi di Meta for Developers, dan server yang bisa dijangkau lewat HTTPS. Membalas chat pelanggan dalam 24 jam; di luar itu Meta hanya mengizinkan pesan template (belum didukung HaiChat).',
            )}
          </p>
          <a
            href="https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-sm underline"
          >
            {t('Panduan memulai dari Meta')} <ExternalLink className="size-3" />
          </a>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setError(undefined);
              const parsed = cloudConfigInputSchema.safeParse({
                ...form,
                accessToken: form.accessToken || undefined,
                appSecret: form.appSecret || undefined,
              });
              if (!parsed.success) setError(parsed.error.issues[0]?.message);
              else save.mutate(parsed.data);
            }}
          >
            <FormField
              id="cloud-phone-id"
              label={t('Phone number ID')}
              inputMode="numeric"
              hint={t('Ada di App Dashboard → WhatsApp → API Setup. Bukan nomor telepon.')}
              value={form.phoneNumberId}
              onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })}
            />
            <FormField
              id="cloud-token"
              label={t('Access token')}
              type="password"
              autoComplete="off"
              placeholder={
                saved?.hasAccessToken
                  ? t('Tersimpan. Kosongkan bila tidak diganti.')
                  : t('Token permanen dari System User')
              }
              hint={t('Pakai token permanen (System User), bukan token sementara 24 jam. Disimpan terenkripsi.')}
              value={form.accessToken ?? ''}
              onChange={(e) => setForm({ ...form, accessToken: e.target.value })}
            />
            <FormField
              id="cloud-secret"
              label={t('App Secret')}
              type="password"
              autoComplete="off"
              placeholder={
                saved?.hasAppSecret
                  ? t('Tersimpan. Kosongkan bila tidak diganti.')
                  : t('App Dashboard → Settings → Basic')
              }
              hint={t('Dipakai untuk memastikan webhook benar-benar dari Meta. Disimpan terenkripsi.')}
              value={form.appSecret ?? ''}
              onChange={(e) => setForm({ ...form, appSecret: e.target.value })}
            />
            <FormField
              id="cloud-version"
              label={t('Versi Graph API')}
              hint={t('Biarkan bawaan kecuali Meta mengumumkan versi ini dihentikan.')}
              value={form.apiVersion}
              onChange={(e) => setForm({ ...form, apiVersion: e.target.value })}
            />
            <SaveBar pending={save.isPending} error={error} />
          </form>
        </CardContent>
      </Card>

      {saved ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('Daftarkan webhook di Meta')}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {t(
                'App Dashboard → WhatsApp → Configuration → Webhook: isi Callback URL dan Verify token di bawah, lalu langganan field "messages".',
              )}
            </p>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm">
            {!reachable ? (
              <div className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                <p>
                  {t(
                    'Halaman ini dibuka lewat alamat lokal atau tanpa HTTPS. Meta hanya bisa mengirim pesan ke alamat HTTPS publik, jadi buka HaiChat lewat domain servernya sebelum menyalin Callback URL.',
                  )}
                </p>
              </div>
            ) : null}
            <CopyRow label={t('Callback URL')} value={webhookUrl} />
            <CopyRow label={t('Verify token')} value={saved.verifyToken} />
            <div className="flex flex-wrap gap-2">
              {settings.provider !== 'cloud' ? (
                <Button disabled={activateCloud.isPending} onClick={() => activateCloud.mutate()}>
                  {activateCloud.isPending ? <Loader2 className="animate-spin" /> : null}{' '}
                  {t('Pakai Cloud API & sambungkan')}
                </Button>
              ) : null}
              <Button
                variant="outline"
                className="text-destructive"
                disabled={remove.isPending}
                onClick={() =>
                  window.confirm(t('Hapus pengaturan Cloud API? Bila sedang dipakai, HaiChat kembali ke scan QR.')) &&
                  remove.mutate()
                }
              >
                <Trash2 /> {t('Hapus pengaturan')}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
