import { apiErrorSchema } from '@haichat/shared';
import type { z } from 'zod';

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Panggil API server. Pesan error dari server (bahasa Indonesia) diteruskan apa adanya ke UI. */
export async function api<T extends z.ZodType>(
  path: string,
  schema: T,
  /** `file`: kirim berkas apa adanya (mis. backup .zip), bukan JSON. */
  init: { method?: string; body?: unknown; file?: Blob } = {},
): Promise<z.infer<T>> {
  let res: Response;
  const headers = init.file
    ? { 'content-type': init.file.type || 'application/octet-stream' }
    : init.body === undefined
      ? undefined
      : { 'content-type': 'application/json' };
  try {
    res = await fetch(path, {
      method: init.method ?? 'GET',
      headers,
      body: init.file ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiRequestError(0, 'Tidak bisa terhubung ke server');
  }
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = apiErrorSchema.safeParse(data);
    throw new ApiRequestError(res.status, parsed.success ? parsed.data.error : `Gagal (HTTP ${res.status})`);
  }
  return schema.parse(data);
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Terjadi kesalahan';
}
