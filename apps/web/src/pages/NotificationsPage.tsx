import { type NotificationSettings, notificationSettingsSchema } from '@haichat/shared';
import { BellRing, Loader2, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/AppShell';
import { FormField } from '@/components/FormField';
import { Area, SaveBar } from '@/components/form-parts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/api';
import {
  notificationsSupported,
  playChime,
  setPrefs,
  useDevicePrefs,
  useNotificationSettings,
  useSaveNotificationSettings,
} from '@/lib/notifications';

export function NotificationsPage({ canEdit }: { canEdit: boolean }) {
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4 px-4 py-6">
      <PageHeader title={t('Notifikasi')} description={t('Kabar saat chat perlu ditangani staf.')} />
      <DeviceCard />
      <ReminderCard canEdit={canEdit} />
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-h-11 items-start gap-3 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 accent-primary"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="grid gap-0.5">
        <span className="font-medium">{label}</span>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );
}

function DeviceCard() {
  const prefs = useDevicePrefs();
  const supported = notificationsSupported();
  const [permission, setPermission] = useState(supported ? Notification.permission : 'denied');

  async function enableDesktop(on: boolean) {
    if (!on) return setPrefs({ desktop: false });
    const result = permission === 'granted' ? 'granted' : await Notification.requestPermission();
    setPermission(result);
    setPrefs({ desktop: result === 'granted' });
  }

  function test() {
    if (prefs.sound) playChime();
    if (prefs.desktop && permission === 'granted') {
      new Notification(t('Contoh notifikasi HaiChat'), {
        body: t('Begini tampilannya saat chat menunggu staf.'),
        icon: '/icon.svg',
      });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Di perangkat ini')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t(
            'Berlaku untuk browser ini saja. Notifikasi muncul selama HaiChat terbuka, boleh di tab lain atau diperkecil.',
          )}
        </p>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Toggle
          label={t('Bunyi')}
          hint={t('Saat chat diserahkan ke staf, menunggu terlalu lama, atau pelanggan menulis di chat Anda.')}
          checked={prefs.sound}
          onChange={(sound) => setPrefs({ sound })}
        />
        <Toggle
          label={t('Notifikasi di layar')}
          hint={
            !supported
              ? t('Browser ini tidak mendukung notifikasi.')
              : permission === 'denied'
                ? t('Izin notifikasi ditolak. Buka pengaturan situs di browser untuk mengizinkannya lagi.')
                : t('Muncul di pojok layar saat HaiChat tidak sedang dilihat. Isi chat tidak ditampilkan.')
          }
          checked={prefs.desktop && permission === 'granted'}
          disabled={!supported || permission === 'denied'}
          onChange={(on) => void enableDesktop(on)}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={test} disabled={!prefs.sound && !prefs.desktop}>
            {prefs.desktop ? <BellRing /> : <Volume2 />} Coba
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ReminderCard({ canEdit }: { canEdit: boolean }) {
  const settings = useNotificationSettings();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Pengingat chat menunggu')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t('Bila chat yang diserahkan AI belum diambil staf, semua staf diingatkan sekali lagi.')}
        </p>
      </CardHeader>
      <CardContent>
        {settings.isPending ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        ) : settings.isError ? (
          <p className="text-sm text-destructive">{errorMessage(settings.error)}</p>
        ) : canEdit ? (
          <ReminderForm initial={settings.data} />
        ) : (
          <p className="text-sm">
            {settings.data.waitingReminderMinutes > 0
              ? t('Pengingat setelah {menit} menit.', { menit: settings.data.waitingReminderMinutes })
              : t('Pengingat dimatikan.')}{' '}
            {t('Hanya pemilik atau admin yang bisa mengubahnya.')}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ReminderForm({ initial }: { initial: NotificationSettings }) {
  const [minutes, setMinutes] = useState(String(initial.waitingReminderMinutes));
  const [message, setMessage] = useState(initial.waitingMessage);
  const [error, setError] = useState<string>();
  const save = useSaveNotificationSettings();
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = notificationSettingsSchema.safeParse({
          waitingReminderMinutes: minutes.trim() === '' ? 0 : Number(minutes),
          waitingMessage: message,
        });
        if (!parsed.success) return setError(parsed.error.issues[0]?.message);
        setError(undefined);
        save.mutate(parsed.data);
      }}
    >
      <FormField
        id="reminder-minutes"
        label={t('Ingatkan setelah (menit)')}
        type="number"
        inputMode="numeric"
        min={0}
        max={240}
        hint={t('Isi 0 untuk mematikan pengingat.')}
        value={minutes}
        onChange={(e) => setMinutes(e.target.value)}
      />
      <Area
        id="reminder-message"
        label={t('Pesan tunggu ke pelanggan (opsional)')}
        hint={t('Dikirim sekali saat pengingat berbunyi. Kosongkan bila tidak ingin mengirim apa pun.')}
        placeholder={t('mis. Mohon maaf menunggu, admin kami segera membalas ya.')}
        value={message}
        onChange={setMessage}
      />
      <SaveBar pending={save.isPending} error={error} />
    </form>
  );
}
