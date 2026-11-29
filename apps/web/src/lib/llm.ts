import {
  type LlmConnectionInput,
  type LlmProbeRequest,
  type LlmRole,
  llmConnectionSchema,
  llmModelsResultSchema,
  llmSettingsSchema,
  llmTestResultSchema,
} from '@haichat/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import { t } from '@/i18n';
import { api, errorMessage } from './api';

const llmKey = ['llm'] as const;

export function useLlmSettings() {
  return useQuery({ queryKey: llmKey, queryFn: () => api('/api/llm', llmSettingsSchema) });
}

export function useSaveLlm(role: LlmRole) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LlmConnectionInput) =>
      api(`/api/llm/${role}`, llmConnectionSchema, { method: 'PUT', body: input }),
    onSuccess: async () => {
      toast.success(role === 'primary' ? t('Model utama disimpan') : t('Model cadangan disimpan'));
      await qc.invalidateQueries({ queryKey: llmKey });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useDeleteLlm(role: LlmRole) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api(`/api/llm/${role}`, z.object({ ok: z.boolean() }), { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('Koneksi dihapus'));
      await qc.invalidateQueries({ queryKey: llmKey });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useTestLlm() {
  return useMutation({
    mutationFn: (body: LlmProbeRequest) => api('/api/llm/test', llmTestResultSchema, { method: 'POST', body }),
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useLlmModels() {
  return useMutation({
    mutationFn: (body: LlmProbeRequest) => api('/api/llm/models', llmModelsResultSchema, { method: 'POST', body }),
    onError: (err) => toast.error(errorMessage(err)),
  });
}
