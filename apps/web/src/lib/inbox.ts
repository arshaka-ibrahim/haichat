import {
  type AiActivityEvent,
  type ConversationSummary,
  conversationSummarySchema,
  type InboxMessage,
  type InboxTab,
  inboxMessageSchema,
  realtimeEventSchema,
} from '@haichat/shared';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { t } from '@/i18n';
import { api, errorMessage } from './api';
import { handleAlert } from './notifications';

export const inboxKeys = {
  all: ['inbox'] as const,
  list: (tab: InboxTab, q: string) => ['inbox', 'list', tab, q] as const,
  conversation: (id: number) => ['inbox', 'conversation', id] as const,
  messages: (id: number) => ['inbox', 'messages', id] as const,
};

export function useConversations(tab: InboxTab, q: string) {
  const params = new URLSearchParams({ tab });
  if (q) params.set('q', q);
  return useQuery({
    queryKey: inboxKeys.list(tab, q),
    queryFn: () => api(`/api/conversations?${params}`, z.array(conversationSummarySchema)),
    placeholderData: (prev) => prev,
  });
}

export function useConversation(id: number) {
  return useQuery({
    queryKey: inboxKeys.conversation(id),
    queryFn: () => api(`/api/conversations/${id}`, conversationSummarySchema),
  });
}

export function useMessages(id: number) {
  return useQuery({
    queryKey: inboxKeys.messages(id),
    queryFn: () => api(`/api/conversations/${id}/messages`, z.array(inboxMessageSchema)),
  });
}

function useConversationAction<T>(path: (id: number) => string, success?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body?: T }) =>
      api(path(id), conversationSummarySchema, { method: 'POST', body: body ?? {} }),
    onSuccess: (summary) => {
      qc.setQueryData(inboxKeys.conversation(summary.id), summary);
      void qc.invalidateQueries({ queryKey: ['inbox', 'list'] });
      if (success) toast.success(success);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export const useTakeOver = () =>
  useConversationAction((id) => `/api/conversations/${id}/takeover`, t('Chat Anda ambil alih'));
export const useReturnToAi = () =>
  useConversationAction<{ ignorePending: boolean }>(
    (id) => `/api/conversations/${id}/return`,
    t('Chat dikembalikan ke AI'),
  );
export const useMarkRead = () => useConversationAction((id) => `/api/conversations/${id}/read`);

export function useStaffReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, text }: { id: number; text: string }) =>
      api(`/api/conversations/${id}/reply`, inboxMessageSchema, { method: 'POST', body: { text } }),
    onSuccess: (m) => upsertMessage(qc, m),
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useStaffImageReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, image, caption }: { id: number; image: string; caption: string }) =>
      api(`/api/conversations/${id}/reply-image`, inboxMessageSchema, { method: 'POST', body: { image, caption } }),
    onSuccess: (m) => upsertMessage(qc, m),
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useSimulator() {
  return useQuery({
    queryKey: ['simulator'],
    queryFn: () => api('/api/simulator', z.object({ enabled: z.boolean() })),
  });
}

export function useSimulateCustomer() {
  return useMutation({
    mutationFn: (body: { chatId: string; name?: string; text: string; image?: string }) =>
      api('/api/simulator/inbound', z.object({ ok: z.boolean() }), { method: 'POST', body }),
    onError: (err) => toast.error(errorMessage(err)),
  });
}

function upsertMessage(qc: QueryClient, m: InboxMessage) {
  qc.setQueryData<InboxMessage[]>(inboxKeys.messages(m.conversationId), (old) => {
    if (!old) return old;
    const i = old.findIndex((x) => x.id === m.id);
    if (i === -1) return [...old, m];
    const next = [...old];
    next[i] = m;
    return next;
  });
}

// ---------- Aktivitas AI (state kecil di luar React Query) ----------

const activities = new Map<number, AiActivityEvent>();
const listeners = new Set<() => void>();
let snapshot = new Map(activities);

function setActivity(conversationId: number, a: AiActivityEvent | null) {
  if (a) activities.set(conversationId, a);
  else activities.delete(conversationId);
  snapshot = new Map(activities);
  for (const l of listeners) l();
}

export function useAiActivity(conversationId: number): AiActivityEvent | undefined {
  const map = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
  return map.get(conversationId);
}

export function activityText(a: AiActivityEvent): string {
  switch (a.stage) {
    case 'membaca':
      return t('AI membaca pesan…');
    case 'menulis':
      return t('AI sedang menulis…');
    case 'mengirim':
      return a.total > 1
        ? t('AI mengirim balasan ({ke}/{dari})…', { ke: a.index, dari: a.total })
        : t('AI mengirim balasan…');
    case 'selesai':
      return t('AI selesai membalas');
    case 'diserahkan':
      return t('Diteruskan ke staf: {alasan}', { alasan: a.reason });
    case 'gagal':
      return t('Gagal: {alasan}', { alasan: a.reason });
  }
}

// ---------- Koneksi realtime ----------

/**
 * WebSocket inbox: memperbarui cache saat ada pesan/percakapan baru dan memunculkan notifikasi.
 * Sambung ulang otomatis bila terputus.
 */
export function useRealtime(userId: number) {
  const qc = useQueryClient();
  useEffect(() => {
    let ws: WebSocket | null = null;
    let attempt = 0;
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const clearTimers = new Map<number, ReturnType<typeof setTimeout>>();

    function connect() {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/api/ws`);
      ws.onopen = () => {
        // Event yang terlewat selama terputus: muat ulang semua data inbox.
        if (attempt > 0) void qc.invalidateQueries({ queryKey: inboxKeys.all });
        attempt = 0;
      };
      ws.onmessage = (ev) => {
        const parsed = realtimeEventSchema.safeParse(JSON.parse(String(ev.data)));
        if (!parsed.success) return;
        const e = parsed.data;
        if (e.type === 'message') {
          upsertMessage(qc, e.message);
          void qc.invalidateQueries({ queryKey: ['inbox', 'list'] });
        } else if (e.type === 'conversation') {
          qc.setQueryData<ConversationSummary>(inboxKeys.conversation(e.conversation.id), e.conversation);
          void qc.invalidateQueries({ queryKey: ['inbox', 'list'] });
        } else if (e.type === 'alert') {
          handleAlert(e.kind, e.conversation, userId);
          if (e.kind === 'order') void qc.invalidateQueries({ queryKey: ['orders'] });
        } else {
          setActivity(e.conversationId, e.activity);
          const t = clearTimers.get(e.conversationId);
          if (t) clearTimeout(t);
          if (['selesai', 'diserahkan', 'gagal'].includes(e.activity.stage)) {
            clearTimers.set(
              e.conversationId,
              setTimeout(() => setActivity(e.conversationId, null), 4_000),
            );
          }
        }
      };
      ws.onclose = () => {
        if (closed) return;
        const delay = Math.min(30_000, 1_000 * 2 ** attempt++);
        retry = setTimeout(connect, delay);
      };
    }

    connect();
    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      for (const t of clearTimers.values()) clearTimeout(t);
      ws?.close();
    };
  }, [qc, userId]);
}
