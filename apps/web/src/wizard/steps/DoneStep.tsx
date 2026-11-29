import { setupStatusSchema } from '@haichat/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { t } from '@/i18n';
import { api, errorMessage } from '@/lib/api';
import { queryKeys } from '@/lib/queries';
import { StepFooter } from '../StepFooter';

export function DoneStep({ onBack }: { onBack: () => void }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => api('/api/setup/complete', setupStatusSchema, { method: 'POST' }),
    onSuccess: (status) => {
      toast.success(t('Pengaturan awal selesai'));
      queryClient.setQueryData(queryKeys.setupStatus, status);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <ul className="grid gap-2 text-sm text-muted-foreground">
        <li>{t('Berikutnya: isi daftar produk dan atur persona AI.')}</li>
        <li>{t('Setelah itu hubungkan model AI dan tautkan nomor WhatsApp.')}</li>
      </ul>
      <StepFooter
        onBack={onBack}
        onNext={() => mutation.mutate()}
        nextLabel={t('Buka panel')}
        pending={mutation.isPending}
      />
    </>
  );
}
