import { type BusinessInfo, businessInfoSchema, indonesianTimezones, setupStatusSchema } from '@haichat/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { FormField } from '@/components/FormField';
import { Label } from '@/components/ui/label';
import { t } from '@/i18n';
import { api, errorMessage } from '@/lib/api';
import { queryKeys } from '@/lib/queries';
import { StepFooter } from '../StepFooter';

export const timezoneLabels: Record<(typeof indonesianTimezones)[number], string> = {
  'Asia/Jakarta': 'WIB (Asia/Jakarta)',
  'Asia/Makassar': 'WITA (Asia/Makassar)',
  'Asia/Jayapura': 'WIT (Asia/Jayapura)',
};

export function BusinessStep({
  initial,
  onBack,
  onNext,
}: {
  initial: BusinessInfo | null;
  onBack: () => void;
  onNext: () => void;
}) {
  const queryClient = useQueryClient();
  const form = useForm<BusinessInfo>({
    resolver: zodResolver(businessInfoSchema),
    defaultValues: initial ?? { name: '', type: '', timezone: 'Asia/Jakarta' },
  });
  const mutation = useMutation({
    mutationFn: (body: BusinessInfo) => api('/api/setup/business', setupStatusSchema, { method: 'PUT', body }),
    onSuccess: (status) => {
      queryClient.setQueryData(queryKeys.setupStatus, status);
      toast.success(t('Info bisnis disimpan'));
      onNext();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const { errors } = form.formState;

  // Zona waktu tersimpan yang bukan zona Indonesia tetap ditampilkan sebagai pilihan.
  const current = form.getValues('timezone');
  const zones: string[] = [...indonesianTimezones];
  if (current && !zones.includes(current)) zones.push(current);

  return (
    <form noValidate onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="grid gap-4">
      <FormField
        id="biz-name"
        label={t('Nama usaha')}
        placeholder={t('Contoh: Toko Sinar Contoh')}
        error={errors.name?.message}
        {...form.register('name')}
      />
      <FormField
        id="biz-type"
        label={t('Jenis usaha')}
        placeholder={t('Contoh: toko pakaian anak')}
        hint={t('Membantu AI memahami konteks usaha Anda.')}
        error={errors.type?.message}
        {...form.register('type')}
      />
      <div className="grid gap-2">
        <Label htmlFor="biz-tz">{t('Zona waktu')}</Label>
        <select
          id="biz-tz"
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
      <StepFooter onBack={onBack} nextLabel={t('Simpan')} pending={mutation.isPending} />
    </form>
  );
}
