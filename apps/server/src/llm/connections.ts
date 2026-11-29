import {
  type LlmConnection,
  type LlmConnectionInput,
  type LlmRole,
  type LlmSettings,
  llmPresets,
} from '@haichat/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { llmConnections } from '../db/schema.js';
import { HttpError } from '../http.js';
import type { SecretBox } from '../secrets.js';
import { createOpenAiCompatibleClient } from './openai-compatible.js';
import type { LlmClient } from './types.js';

type Row = typeof llmConnections.$inferSelect;

function toPublic(row: Row, box: SecretBox): LlmConnection {
  let hint: string | null = null;
  if (row.apiKeyEncrypted) {
    try {
      hint = box.decrypt(row.apiKeyEncrypted).slice(-4);
    } catch {
      hint = null;
    }
  }
  return {
    role: row.role,
    preset: row.preset as LlmConnection['preset'],
    baseUrl: row.baseUrl,
    model: row.model,
    vision: row.vision,
    hasApiKey: !!row.apiKeyEncrypted,
    apiKeyHint: hint,
    updatedAt: row.updatedAt,
  };
}

function findRow({ db }: Db, role: LlmRole) {
  return db.select().from(llmConnections).where(eq(llmConnections.role, role)).get();
}

export function getLlmSettings(d: Db, box: SecretBox): LlmSettings {
  const primary = findRow(d, 'primary');
  const fallback = findRow(d, 'fallback');
  return {
    primary: primary ? toPublic(primary, box) : null,
    fallback: fallback ? toPublic(fallback, box) : null,
  };
}

/**
 * Key yang dipakai: key baru bila diisi; bila kosong, key tersimpan, tetapi hanya bila URL API tidak berubah.
 * Mencegah key tersimpan terkirim ke alamat lain hanya karena URL diganti.
 */
export function resolveApiKey(
  d: Db,
  box: SecretBox,
  role: LlmRole,
  input: Pick<LlmConnectionInput, 'baseUrl' | 'apiKey'>,
) {
  if (input.apiKey) return input.apiKey;
  const row = findRow(d, role);
  if (row?.apiKeyEncrypted && row.baseUrl === input.baseUrl) {
    try {
      return box.decrypt(row.apiKeyEncrypted);
    } catch {
      throw new HttpError(500, 'API key tersimpan tidak bisa dibuka. Isi ulang API key.');
    }
  }
  return null;
}

export function saveLlmConnection(d: Db, box: SecretBox, role: LlmRole, input: LlmConnectionInput): LlmConnection {
  if (role === 'fallback' && !findRow(d, 'primary')) throw new HttpError(409, 'Atur model utama terlebih dahulu');
  const apiKey = resolveApiKey(d, box, role, input);
  if (!apiKey && llmPresets[input.preset].needsApiKey) {
    throw new HttpError(400, `API key wajib diisi untuk ${llmPresets[input.preset].label}`);
  }
  const row = {
    role,
    preset: input.preset,
    baseUrl: input.baseUrl,
    apiKeyEncrypted: apiKey ? box.encrypt(apiKey) : null,
    model: input.model,
    vision: input.vision ?? false,
    updatedAt: new Date().toISOString(),
  };
  d.db.insert(llmConnections).values(row).onConflictDoUpdate({ target: llmConnections.role, set: row }).run();
  return toPublic(row, box);
}

export function deleteLlmConnection(d: Db, role: LlmRole) {
  if (role === 'primary' && findRow(d, 'fallback')) {
    throw new HttpError(409, 'Hapus model cadangan dulu, atau ganti model utama tanpa menghapusnya');
  }
  d.db.delete(llmConnections).where(eq(llmConnections.role, role)).run();
}

export type LlmClientFactory = (opts: {
  baseUrl: string;
  apiKey: string | null;
  model: string;
  timeoutMs?: number;
}) => LlmClient;

export const defaultLlmClientFactory: LlmClientFactory = (opts) => createOpenAiCompatibleClient(opts);
