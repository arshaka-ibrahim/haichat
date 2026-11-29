import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { en } from './en';
import { setLang, t } from './index';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    // Kamus sendiri tidak ikut dipindai (komentarnya menyebut t('…')).
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== 'en.ts' ? [path] : [];
  });
}

/** Semua teks literal yang dibungkus t('…') di kode tampilan. */
function translatedTexts(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of sourceFiles(join(import.meta.dirname, '..'))) {
    for (const m of readFileSync(file, 'utf8').matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) {
      found.set((m[1] as string).replace(/\\'/g, "'"), file);
    }
  }
  return found;
}

afterEach(() => setLang('id', false));

describe('terjemahan', () => {
  it('setiap teks yang dibungkus t() punya terjemahan bahasa Inggris', () => {
    const missing = [...translatedTexts()]
      .filter(([text]) => !(text in en))
      .map(([text, file]) => `${text}  (${file})`);
    expect(missing).toEqual([]);
  });

  it('penanda {nama} di terjemahan sama dengan teks aslinya', () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const mismatched = Object.entries(en).filter(([id, english]) => vars(id).join() !== vars(english).join());
    expect(mismatched).toEqual([]);
  });

  it('bahasa Indonesia bawaan; bahasa Inggris memakai kamus dan mengisi penanda; teks tanpa terjemahan tetap Indonesia', () => {
    expect(t('Simpan')).toBe('Simpan');
    setLang('en', false);
    expect(t('Simpan')).toBe('Save');
    expect(t('Masuk sebagai {nama}', { nama: 'Rina' })).toBe('Signed in as Rina');
    expect(t('Teks yang belum diterjemahkan')).toBe('Teks yang belum diterjemahkan');
    expect(document.documentElement.lang).toBe('en');
  });
});
