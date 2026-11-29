import { backupStatusSchema, backupSummarySchema, healthResponseSchema } from '@haichat/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import { t } from '@/i18n';
import { api, errorMessage } from './api';

const statusKey = ['backup', 'status'] as const;

export function useBackupStatus() {
  return useQuery({ queryKey: statusKey, queryFn: () => api('/api/backup/status', backupStatusSchema) });
}

export function useStageRestore() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) =>
      api('/api/backup/restore', backupSummarySchema, {
        method: 'POST',
        // Sebagian browser memberi .zip tipe kosong atau x-zip-compressed: kirim sebagai zip.
        file: new Blob([file], { type: 'application/zip' }),
      }),
    onSuccess: async () => {
      toast.success(t('Backup diperiksa dan siap dipulihkan'));
      await qc.invalidateQueries({ queryKey: statusKey });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useCancelRestore() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api('/api/backup/restore', z.object({ ok: z.boolean() }), { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('Pemulihan dibatalkan'));
      await qc.invalidateQueries({ queryKey: statusKey });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

/** Minta server mulai ulang, lalu tunggu sampai hidup lagi dan muat ulang halaman. */
export function useRestartToRestore() {
  return useMutation({
    mutationFn: async () => {
      await api('/api/backup/restart', z.object({ ok: z.boolean() }), { method: 'POST' });
      await new Promise((r) => setTimeout(r, 1500));
      for (let i = 0; i < 60; i++) {
        try {
          await api('/api/health', healthResponseSchema);
          location.reload();
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
      throw new Error(t('Server belum menyala lagi. Pastikan server dijalankan ulang (di Docker otomatis).'));
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}
