import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { llmConnections } from '../db/schema.js';
import { HttpError } from '../http.js';
import type { SecretBox } from '../secrets.js';
import type { LlmClientFactory } from './connections.js';
import { hasImages, type LlmClient, LlmError, withoutImages } from './types.js';

function clientFor(d: Db, box: SecretBox, factory: LlmClientFactory, role: 'primary' | 'fallback'): LlmClient | null {
  const row = d.db.select().from(llmConnections).where(eq(llmConnections.role, role)).get();
  if (!row) return null;
  const client = factory({
    baseUrl: row.baseUrl,
    apiKey: row.apiKeyEncrypted ? box.decrypt(row.apiKeyEncrypted) : null,
    model: row.model,
  });
  return imageGuard(client, row.vision);
}

/**
 * Gambar hanya dikirim ke model yang diizinkan pemilik. Bila model tetap menolak permintaan bergambar,
 * coba sekali lagi tanpa gambar supaya pelanggan tetap dijawab.
 */
export function imageGuard(client: LlmClient, vision: boolean): LlmClient {
  return {
    listModels: () => client.listModels(),
    async chat(req) {
      if (!hasImages(req.messages)) return client.chat(req);
      if (!vision) return client.chat({ ...req, messages: withoutImages(req.messages) });
      try {
        return await client.chat(req);
      } catch (err) {
        if (err instanceof LlmError && err.kind === 'bad_request') {
          return client.chat({ ...req, messages: withoutImages(req.messages) });
        }
        throw err;
      }
    },
  };
}

// Kesalahan yang layak dicoba ulang dengan model cadangan. Permintaan yang ditolak (bad_request) tidak,
// karena biasanya akan ditolak juga oleh model lain.
const retryable = new Set(['auth', 'not_found', 'rate_limit', 'timeout', 'network', 'server', 'bad_response']);

/** Jalankan `fn` dengan model utama; bila gagal karena koneksi/kuota, ulangi sekali dengan model cadangan. */
export async function withLlm<T>(
  d: Db,
  box: SecretBox,
  factory: LlmClientFactory,
  fn: (client: LlmClient) => Promise<T>,
): Promise<{ result: T; usedFallback: boolean }> {
  const primary = clientFor(d, box, factory, 'primary');
  if (!primary) throw new HttpError(409, 'Model AI belum diatur. Hubungkan model di menu Model AI terlebih dahulu.');
  try {
    return { result: await fn(primary), usedFallback: false };
  } catch (err) {
    const fallback = err instanceof LlmError && retryable.has(err.kind) ? clientFor(d, box, factory, 'fallback') : null;
    if (!fallback) throw err;
    return { result: await fn(fallback), usedFallback: true };
  }
}
