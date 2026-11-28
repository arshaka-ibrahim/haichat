import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { llmConnections } from '../db/schema.js';
import { HttpError } from '../http.js';
import type { SecretBox } from '../secrets.js';
import type { LlmClientFactory } from './connections.js';
import { type LlmClient, LlmError } from './types.js';

function clientFor(d: Db, box: SecretBox, factory: LlmClientFactory, role: 'primary' | 'fallback'): LlmClient | null {
  const row = d.db.select().from(llmConnections).where(eq(llmConnections.role, role)).get();
  if (!row) return null;
  return factory({
    baseUrl: row.baseUrl,
    apiKey: row.apiKeyEncrypted ? box.decrypt(row.apiKeyEncrypted) : null,
    model: row.model,
  });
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
