import {
  type OrderDetails,
  type OrderInput,
  type OrderStatus,
  type OrderStatusChange,
  orderSchema,
  orderSettingsSchema,
} from '@haichat/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import { t } from '@/i18n';
import { api, errorMessage } from './api';
import { productKeys } from './products';

export const orderKeys = {
  all: ['orders'] as const,
  settings: ['orders', 'settings'] as const,
  list: (status: OrderStatus | null, conversationId?: number) => ['orders', 'list', status, conversationId] as const,
  detail: (id: number) => ['orders', 'detail', id] as const,
};

export function useOrderSettings() {
  return useQuery({ queryKey: orderKeys.settings, queryFn: () => api('/api/orders/settings', orderSettingsSchema) });
}

export function useSaveOrderSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) =>
      api('/api/orders/settings', orderSettingsSchema, { method: 'PUT', body: { enabled } }),
    onSuccess: (s) => {
      qc.setQueryData(orderKeys.settings, s);
      toast.success(s.enabled ? t('Modul pesanan diaktifkan') : t('Modul pesanan dimatikan'));
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useOrders(status: OrderStatus | null, conversationId?: number) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (conversationId) params.set('conversationId', String(conversationId));
  return useQuery({
    queryKey: orderKeys.list(status, conversationId),
    queryFn: () => api(`/api/orders?${params}`, z.array(orderSchema)),
    placeholderData: (prev) => prev,
  });
}

export function useOrder(id: number) {
  return useQuery({ queryKey: orderKeys.detail(id), queryFn: () => api(`/api/orders/${id}`, orderSchema) });
}

function useOrderMutation<T>(fn: (v: T) => Promise<z.infer<typeof orderSchema>>, success: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (o) => {
      qc.setQueryData(orderKeys.detail(o.id), o);
      toast.success(success);
      // Stok produk ikut berubah saat konfirmasi atau batal.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['orders', 'list'] }),
        qc.invalidateQueries({ queryKey: productKeys.all }),
      ]);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export const useCreateOrder = () =>
  useOrderMutation(
    (body: OrderInput) => api('/api/orders', orderSchema, { method: 'POST', body }),
    t('Pesanan dicatat'),
  );

export const useChangeOrderStatus = () =>
  useOrderMutation(
    ({ id, body }: { id: number; body: OrderStatusChange }) =>
      api(`/api/orders/${id}/status`, orderSchema, { method: 'POST', body }),
    t('Status pesanan diperbarui'),
  );

export const useUpdateOrderDetails = () =>
  useOrderMutation(
    ({ id, body }: { id: number; body: OrderDetails }) =>
      api(`/api/orders/${id}`, orderSchema, { method: 'PUT', body }),
    t('Data pesanan disimpan'),
  );
