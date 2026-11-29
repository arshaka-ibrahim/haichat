import { type FaqInput, faqSchema, type StoreDetails, storeInfoSchema, type WorkingHours } from '@haichat/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import { t } from '@/i18n';
import { api, errorMessage } from './api';

const storeKey = ['store'] as const;
const faqKey = ['faqs'] as const;

export function useStoreInfo() {
  return useQuery({ queryKey: storeKey, queryFn: () => api('/api/store', storeInfoSchema) });
}

export function useSaveDetails() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: StoreDetails) => api('/api/store/details', storeInfoSchema, { method: 'PUT', body }),
    onSuccess: (s) => {
      qc.setQueryData(storeKey, s);
      toast.success(t('Info toko disimpan'));
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useSaveHours() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: WorkingHours) => api('/api/store/hours', storeInfoSchema, { method: 'PUT', body }),
    onSuccess: (s) => {
      qc.setQueryData(storeKey, s);
      toast.success(t('Jam kerja disimpan'));
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useFaqs() {
  return useQuery({ queryKey: faqKey, queryFn: () => api('/api/faqs', z.array(faqSchema)) });
}

export function useSaveFaq() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number | null; input: FaqInput }) =>
      api(id === null ? '/api/faqs' : `/api/faqs/${id}`, faqSchema, {
        method: id === null ? 'POST' : 'PUT',
        body: input,
      }),
    onSuccess: async () => {
      toast.success(t('FAQ disimpan'));
      await qc.invalidateQueries({ queryKey: faqKey });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useDeleteFaq() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/api/faqs/${id}`, z.object({ ok: z.boolean() }), { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('FAQ dihapus'));
      await qc.invalidateQueries({ queryKey: faqKey });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}
