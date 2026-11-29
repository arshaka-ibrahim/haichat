import { type ContactUpdate, contactSchema, type QuickReplyInput, quickReplySchema } from '@haichat/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import { t } from '@/i18n';
import { api, errorMessage } from './api';
import { inboxKeys } from './inbox';

export const contactKeys = {
  all: ['contacts'] as const,
  list: (q: string, tag: string) => ['contacts', 'list', q, tag] as const,
  detail: (id: number) => ['contacts', 'detail', id] as const,
  tags: ['contacts', 'tags'] as const,
};
const quickReplyKey = ['quick-replies'] as const;

export function useContacts(q: string, tag: string) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (tag) params.set('tag', tag);
  return useQuery({
    queryKey: contactKeys.list(q, tag),
    queryFn: () => api(`/api/contacts?${params}`, z.array(contactSchema)),
    placeholderData: (prev) => prev,
  });
}

export function useContact(id: number) {
  return useQuery({ queryKey: contactKeys.detail(id), queryFn: () => api(`/api/contacts/${id}`, contactSchema) });
}

export function useContactTags() {
  return useQuery({ queryKey: contactKeys.tags, queryFn: () => api('/api/contacts/tags', z.array(z.string())) });
}

export function useSaveContact() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: ContactUpdate }) =>
      api(`/api/contacts/${id}`, contactSchema, { method: 'PUT', body }),
    onSuccess: async (c) => {
      qc.setQueryData(contactKeys.detail(c.id), c);
      toast.success(t('Kontak disimpan'));
      await Promise.all([
        qc.invalidateQueries({ queryKey: contactKeys.all }),
        qc.invalidateQueries({ queryKey: inboxKeys.all }),
      ]);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useQuickReplies() {
  return useQuery({
    queryKey: quickReplyKey,
    queryFn: () => api('/api/quick-replies', z.array(quickReplySchema)),
    staleTime: 60_000,
  });
}

export function useSaveQuickReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number | null; input: QuickReplyInput }) =>
      api(id === null ? '/api/quick-replies' : `/api/quick-replies/${id}`, quickReplySchema, {
        method: id === null ? 'POST' : 'PUT',
        body: input,
      }),
    onSuccess: async () => {
      toast.success(t('Balasan cepat disimpan'));
      await qc.invalidateQueries({ queryKey: quickReplyKey });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useDeleteQuickReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/api/quick-replies/${id}`, z.object({ ok: z.boolean() }), { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('Balasan cepat dihapus'));
      await qc.invalidateQueries({ queryKey: quickReplyKey });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}
