import {
  type CategoryUpdate,
  categorySchema,
  type ProductInput,
  type ProductStatus,
  productSchema,
  productSummarySchema,
} from '@haichat/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import { t } from '@/i18n';
import { api, errorMessage } from './api';

export interface ProductFilter {
  q?: string;
  categoryId?: number;
  status?: ProductStatus;
}

export const productKeys = {
  all: ['products'] as const,
  list: (f: ProductFilter) => ['products', 'list', f] as const,
  detail: (id: number) => ['products', 'detail', id] as const,
  categories: ['categories'] as const,
};

export function useCategories() {
  return useQuery({ queryKey: productKeys.categories, queryFn: () => api('/api/categories', z.array(categorySchema)) });
}

export function useProducts(filter: ProductFilter) {
  const params = new URLSearchParams();
  if (filter.q) params.set('q', filter.q);
  if (filter.categoryId) params.set('categoryId', String(filter.categoryId));
  if (filter.status) params.set('status', filter.status);
  const qs = params.toString();
  return useQuery({
    queryKey: productKeys.list(filter),
    queryFn: () => api(`/api/products${qs ? `?${qs}` : ''}`, z.array(productSummarySchema)),
    placeholderData: (prev) => prev,
  });
}

export function useProduct(id: number | null) {
  return useQuery({
    queryKey: productKeys.detail(id ?? 0),
    queryFn: () => api(`/api/products/${id}`, productSchema),
    enabled: id !== null,
  });
}

/** Setiap perubahan produk menyegarkan daftar produk & jumlah per kategori. */
function useInvalidateProducts() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: productKeys.all }),
      qc.invalidateQueries({ queryKey: productKeys.categories }),
    ]);
}

export function useSaveProduct(id: number | null) {
  const invalidate = useInvalidateProducts();
  return useMutation({
    mutationFn: (input: ProductInput) =>
      api(id === null ? '/api/products' : `/api/products/${id}`, productSchema, {
        method: id === null ? 'POST' : 'PUT',
        body: input,
      }),
    onSuccess: async () => {
      toast.success(t('Produk disimpan'));
      await invalidate();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useDeleteProduct() {
  const invalidate = useInvalidateProducts();
  return useMutation({
    mutationFn: (id: number) => api(`/api/products/${id}`, z.object({ ok: z.boolean() }), { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('Produk dihapus'));
      await invalidate();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api('/api/categories', categorySchema, { method: 'POST', body: { name } }),
    onSuccess: async (cat) => {
      toast.success(t('Kategori "{nama}" dibuat', { nama: cat.name }));
      await qc.invalidateQueries({ queryKey: productKeys.categories });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: CategoryUpdate }) =>
      api(`/api/categories/${id}`, categorySchema, { method: 'PUT', body }),
    onSuccess: async (cat) => {
      toast.success(t('Kategori "{nama}" disimpan', { nama: cat.name }));
      await qc.invalidateQueries({ queryKey: productKeys.categories });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/api/categories/${id}`, z.object({ ok: z.boolean() }), { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('Kategori dihapus'));
      await Promise.all([
        qc.invalidateQueries({ queryKey: productKeys.all }),
        qc.invalidateQueries({ queryKey: productKeys.categories }),
      ]);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useDemoProducts() {
  const invalidate = useInvalidateProducts();
  return useMutation({
    mutationFn: (set: 'pakaian' | 'kue') =>
      api('/api/demo/products', z.object({ created: z.number(), updated: z.number() }), {
        method: 'POST',
        body: { set },
      }),
    onSuccess: async (r) => {
      toast.success(t('{jumlah} produk contoh ditambahkan', { jumlah: r.created }));
      await invalidate();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export { useInvalidateProducts };
