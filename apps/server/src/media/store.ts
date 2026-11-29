import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Gambar dari pelanggan disimpan sebagai berkas di DATA_DIR/media dengan nama acak (bukan nomor atau nama pelanggan).

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const TYPE: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
export const MEDIA_NAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

export class MediaStore {
  readonly dir: string;

  constructor(dataDir: string) {
    // Tes memakai database sementara: gambar ditaruh di folder sementara juga.
    this.dir = dataDir === ':memory:' ? mkdtempSync(join(tmpdir(), 'haichat-media-')) : join(dataDir, 'media');
    mkdirSync(this.dir, { recursive: true });
  }

  static isSupported(mimeType: string): boolean {
    return (mimeType.split(';')[0] ?? '').trim().toLowerCase() in EXT;
  }

  /** Simpan gambar; null bila jenis tidak didukung atau terlalu besar. */
  save(bytes: Uint8Array, mimeType: string): string | null {
    const ext = EXT[mimeType.split(';')[0]?.trim().toLowerCase() ?? ''];
    if (!ext || bytes.byteLength === 0 || bytes.byteLength > MAX_MEDIA_BYTES) return null;
    const name = `${randomBytes(16).toString('hex')}.${ext}`;
    writeFileSync(join(this.dir, name), bytes);
    return name;
  }

  exists(name: string): boolean {
    return MEDIA_NAME.test(name) && existsSync(join(this.dir, name));
  }

  remove(name: string): void {
    if (MEDIA_NAME.test(name)) rmSync(join(this.dir, name), { force: true });
  }

  read(name: string): { bytes: Buffer; mimeType: string } | null {
    if (!MEDIA_NAME.test(name)) return null;
    const file = join(this.dir, name);
    if (!existsSync(file)) return null;
    return { bytes: readFileSync(file), mimeType: TYPE[name.split('.')[1] as string] as string };
  }
}
