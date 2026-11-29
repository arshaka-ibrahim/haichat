import {
  type Persona,
  type PlaygroundRequest,
  personaStateSchema,
  personaVersionSchema,
  playgroundResponseSchema,
  promptPreviewSchema,
} from '@haichat/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { t } from '@/i18n';
import { api, errorMessage } from './api';

const personaKey = ['persona'] as const;

export function usePersonaState() {
  return useQuery({ queryKey: personaKey, queryFn: () => api('/api/persona', personaStateSchema) });
}

export function useSavePersona() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (persona: Persona) => api('/api/persona', personaVersionSchema, { method: 'PUT', body: persona }),
    onSuccess: async () => {
      toast.success(t('Persona disimpan'));
      await qc.invalidateQueries({ queryKey: personaKey });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useRestorePersona() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/api/persona/restore/${id}`, personaVersionSchema, { method: 'POST' }),
    onSuccess: async () => {
      toast.success(t('Versi lama dipulihkan'));
      await qc.invalidateQueries({ queryKey: personaKey });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function usePromptPreview() {
  return useMutation({
    mutationFn: (persona: Persona) =>
      api('/api/persona/preview', promptPreviewSchema, { method: 'POST', body: { persona } }),
    onError: (err) => toast.error(errorMessage(err)),
  });
}

/** Error playground ditampilkan di dalam chat, bukan toast, supaya terlihat di tempat pengguna menunggu jawaban. */
export function usePlayground() {
  return useMutation({
    mutationFn: (body: PlaygroundRequest) => api('/api/playground', playgroundResponseSchema, { method: 'POST', body }),
  });
}
