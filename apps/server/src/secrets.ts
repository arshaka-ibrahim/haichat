import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const KEY_FILE = 'secret.key';

/**
 * Kunci enkripsi rahasia (API key LLM, dll). Urutan: variabel SECRET_KEY (base64, 32 byte), lalu file
 * `<DATA_DIR>/secret.key` yang dibuat otomatis saat pertama jalan. Database saja tidak cukup untuk membuka
 * rahasia, jadi file `app.db` yang bocor atau terkirim tidak langsung membocorkan API key.
 */
export function loadSecretKey(dataDir: string, envValue = process.env.SECRET_KEY): Buffer {
  if (envValue) {
    const key = Buffer.from(envValue, 'base64');
    if (key.length !== 32)
      throw new Error('SECRET_KEY harus 32 byte dalam base64 (buat dengan: openssl rand -base64 32)');
    return key;
  }
  if (dataDir === ':memory:') return randomBytes(32);
  const file = join(dataDir, KEY_FILE);
  if (existsSync(file)) {
    const key = Buffer.from(readFileSync(file, 'utf8').trim(), 'base64');
    if (key.length !== 32) throw new Error(`${file} rusak: isinya harus 32 byte base64`);
    return key;
  }
  const key = randomBytes(32);
  writeFileSync(file, key.toString('base64'), { mode: 0o600 });
  try {
    chmodSync(file, 0o600);
  } catch {
    // Windows tidak mendukung mode file POSIX; tidak masalah untuk pengembangan.
  }
  return key;
}

export interface SecretBox {
  encrypt(plain: string): string;
  decrypt(sealed: string): string;
}

/** AES-256-GCM. Format: v1.<iv>.<tag>.<ciphertext> (base64url). GCM menolak data yang diubah. */
export function createSecretBox(key: Buffer): SecretBox {
  return {
    encrypt(plain) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      return ['v1', iv, cipher.getAuthTag(), data]
        .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
        .join('.');
    },
    decrypt(sealed) {
      const [version, iv, tag, data] = sealed.split('.');
      if (version !== 'v1' || !iv || !tag || data === undefined) throw new Error('Format rahasia tidak dikenal');
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
    },
  };
}
