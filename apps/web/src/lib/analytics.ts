import { type AnalyticsRange, analyticsSchema, type TokenPricing, tokenPricingSchema } from '@haichat/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { t } from '@/i18n';
import { api, errorMessage } from './api';

export function useAnalytics(days: AnalyticsRange) {
  return useQuery({
    queryKey: ['analytics', days],
    queryFn: () => api(`/api/analytics?days=${days}`, analyticsSchema),
    placeholderData: (prev) => prev,
    refetchInterval: 60_000,
  });
}

export function useSavePricing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TokenPricing) => api('/api/analytics/pricing', tokenPricingSchema, { method: 'PUT', body }),
    onSuccess: async () => {
      toast.success(t('Harga token disimpan'));
      await qc.invalidateQueries({ queryKey: ['analytics'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}
