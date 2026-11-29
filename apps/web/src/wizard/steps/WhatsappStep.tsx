import { setupStatusSchema } from '@haichat/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { t } from '@/i18n';
import { api, errorMessage } from '@/lib/api';
import { queryKeys } from '@/lib/queries';
import { StepFooter } from '../StepFooter';

export function WhatsappStep({
  acknowledged,
  onBack,
  onNext,
}: {
  acknowledged: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  const queryClient = useQueryClient();
  const [checked, setChecked] = useState(acknowledged);
  const mutation = useMutation({
    mutationFn: () =>
      api('/api/setup/whatsapp-risk', setupStatusSchema, { method: 'PUT', body: { acknowledged: true } }),
    onSuccess: (status) => {
      queryClient.setQueryData(queryKeys.setupStatus, status);
      onNext();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (acknowledged) onNext();
        else mutation.mutate();
      }}
      className="grid gap-4"
    >
      <div className="grid gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm">
        <p>
          {t('HaiChat terhubung ke WhatsApp lewat library tidak resmi. Nomor Anda bisa diblokir WhatsApp kapan saja.')}
        </p>
        <ul className="list-disc pl-5">
          <li>{t('Gunakan nomor khusus, bukan nomor utama usaha.')}</li>
          <li>{t('HaiChat hanya membalas chat masuk, tidak mengirim pesan massal.')}</li>
        </ul>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={checked}
          disabled={acknowledged}
          onChange={(e) => setChecked(e.target.checked)}
        />
        {t('Saya paham risikonya')}
      </label>
      <p className="text-xs text-muted-foreground">
        {t('Nomor WhatsApp ditautkan lewat kode QR setelah pengaturan awal.')}
      </p>
      <StepFooter onBack={onBack} pending={mutation.isPending} disabled={!checked} />
    </form>
  );
}
