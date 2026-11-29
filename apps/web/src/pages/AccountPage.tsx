import {
  type BusinessInfo,
  businessInfoSchema,
  type ChangePasswordInput,
  changePasswordSchema,
  indonesianTimezones,
  setupStatusSchema,
  type User,
} from '@haichat/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { PageHeader } from '@/components/AppShell';
import { FormField } from '@/components/FormField';
import { SaveBar } from '@/components/form-parts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { t } from '@/i18n';
import { api, errorMessage } from '@/lib/api';
import { queryKeys, useSetupStatus } from '@/lib/queries';
import { timezoneLabels } from '@/wizard/steps/BusinessStep';

export function AccountPage({ user }: { user: User }) {
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4 px-4 py-6">
      <PageHeader title={t('Akun & usaha')} description={t('Masuk sebagai {nama}', { nama: user.name })} />
      {user.role === 'owner' ? <BusinessCard /> : null}
      <PasswordCard email={user.email} />
    </div>
  );
}

function BusinessCard() {
  const status = useSetupStatus();
  if (!status.data) return null;
  return <BusinessForm initial={status.data.business} />;
}

function BusinessForm({ initial }: { initial: BusinessInfo | null }) {
  const qc = useQueryClient();
  const form = useForm<BusinessInfo>({
    resolver: zodResolver(businessInfoSchema),
    defaultValues: initial ?? { name: '', type: '', timezone: 'Asia/Jakarta' },
  });
  const save = useMutation({
    mutationFn: (body: BusinessInfo) => api('/api/setup/business', setupStatusSchema, { method: 'PUT', body }),
    onSuccess: (status) => {
      qc.setQueryData(queryKeys.setupStatus, status);
      form.reset(status.business ?? undefined);
      toast.success(t('Profil usaha disimpan'));
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const { errors } = form.formState;
  const current = form.getValues('timezone');
  const zones: string[] = [...indonesianTimezones];
  if (current && !zones.includes(current)) zones.push(current);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Profil usaha')}</CardTitle>
        <p className="text-sm text-muted-foreground">{t('Dipakai AI saat memperkenalkan toko dan untuk jam kerja.')}</p>
      </CardHeader>
      <CardContent>
        <form noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <FormField
            id="acc-biz-name"
            label={t('Nama usaha')}
            error={errors.name?.message}
            {...form.register('name')}
          />
          <FormField
            id="acc-biz-type"
            label={t('Jenis usaha')}
            placeholder={t('Contoh: toko pakaian anak')}
            error={errors.type?.message}
            {...form.register('type')}
          />
          <div className="grid gap-2">
            <Label htmlFor="acc-biz-tz">{t('Zona waktu')}</Label>
            <select
              id="acc-biz-tz"
              className="min-h-11 rounded-md border border-input bg-transparent px-3 text-base md:text-sm"
              {...form.register('timezone')}
            >
              {zones.map((tz) => (
                <option key={tz} value={tz}>
                  {timezoneLabels[tz as keyof typeof timezoneLabels] ?? tz}
                </option>
              ))}
            </select>
          </div>
          <SaveBar pending={save.isPending} />
        </form>
      </CardContent>
    </Card>
  );
}

const passwordForm = changePasswordSchema
  .extend({ confirm: z.string() })
  .refine((v) => v.confirm === v.newPassword, { message: 'Konfirmasi kata sandi tidak sama', path: ['confirm'] });
type PasswordForm = ChangePasswordInput & { confirm: string };

function PasswordCard({ email }: { email: string }) {
  const form = useForm<PasswordForm>({
    resolver: zodResolver(passwordForm),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const change = useMutation({
    mutationFn: ({ currentPassword, newPassword }: PasswordForm) =>
      api('/api/auth/password', z.object({ ok: z.boolean() }), {
        method: 'POST',
        body: { currentPassword, newPassword },
      }),
    onSuccess: () => {
      form.reset();
      toast.success(t('Kata sandi diganti. Perangkat lain perlu masuk ulang.'));
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const { errors } = form.formState;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Ganti kata sandi')}</CardTitle>
        <p className="text-sm text-muted-foreground">{email}</p>
      </CardHeader>
      <CardContent>
        <form noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => change.mutate(v))}>
          <FormField
            id="pw-current"
            type="password"
            autoComplete="current-password"
            label={t('Kata sandi lama')}
            error={errors.currentPassword?.message}
            {...form.register('currentPassword')}
          />
          <FormField
            id="pw-new"
            type="password"
            autoComplete="new-password"
            label={t('Kata sandi baru')}
            error={errors.newPassword?.message}
            {...form.register('newPassword')}
          />
          <FormField
            id="pw-confirm"
            type="password"
            autoComplete="new-password"
            label={t('Ulangi kata sandi baru')}
            error={errors.confirm?.message}
            {...form.register('confirm')}
          />
          <SaveBar pending={change.isPending} />
        </form>
      </CardContent>
    </Card>
  );
}
