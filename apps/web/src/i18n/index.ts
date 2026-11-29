import { en } from './en';

// Terjemahan sederhana tanpa pustaka: teks Indonesia adalah kuncinya. Teks yang belum diterjemahkan tetap tampil dalam
// bahasa Indonesia, jadi terjemahan bisa dilengkapi bertahap tanpa merusak tampilan.

export const languages = { id: 'Bahasa Indonesia', en: 'English' } as const;
export type Lang = keyof typeof languages;

const STORAGE_KEY = 'haichat.bahasa';

function readLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'en' || saved === 'id' ? saved : 'id';
  } catch {
    return 'id';
  }
}

let current: Lang = readLang();
if (typeof document !== 'undefined') document.documentElement.lang = current;

export const getLang = (): Lang => current;

/** Ganti bahasa lalu muat ulang halaman, supaya semua teks (termasuk yang sudah dirender) ikut berganti. */
export function setLang(lang: Lang, reload = true) {
  current = lang;
  localStorage.setItem(STORAGE_KEY, lang);
  document.documentElement.lang = lang;
  if (reload) location.reload();
}

/** Terjemahkan teks. `{nama}` di teks diganti nilai dari `vars`. */
export function t(text: string, vars?: Record<string, string | number>): string {
  const out = current === 'en' ? (en[text] ?? text) : text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : out;
}
