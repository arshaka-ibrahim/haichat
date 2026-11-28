import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface AppConfig {
  port: number;
  host: string;
  dataDir: string;
  /** Folder hasil build frontend. null = tidak menyajikan web (saat dev, web dilayani Vite). */
  webDir: string | null;
  /**
   * Percayai header X-Forwarded-* (IP & protokol asli). Aktifkan hanya bila server di belakang reverse proxy;
   * tanpa proxy, siapa pun bisa memalsukan IP dan melewati batas percobaan login.
   */
  trustProxy: boolean | string;
  /** SIMULATOR=1: kanal simulasi pengganti WhatsApp untuk mencoba & demo. */
  simulator: boolean;
}

// Hasil build web di monorepo: apps/web/dist. Image Docker memakai susunan folder yang sama.
const defaultWebDir = fileURLToPath(new URL('../../web/dist', import.meta.url));

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const webDir = env.WEB_DIR ? resolve(env.WEB_DIR) : defaultWebDir;
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? '0.0.0.0',
    dataDir: resolve(env.DATA_DIR ?? './data'),
    webDir: existsSync(webDir) ? webDir : null,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    simulator: env.SIMULATOR === '1',
  };
}

/** "true" = percayai semua proxy; daftar IP/CIDR dipisah koma = hanya proxy itu; selain itu mati. */
function parseTrustProxy(value: string | undefined): boolean | string {
  if (!value || value === 'false') return false;
  if (value === 'true') return true;
  return value;
}
