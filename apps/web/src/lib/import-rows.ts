import type { ImportRow } from '@haichat/shared';

/** Judul kolom dinormalkan: "Opsi 1" → "opsi_1", "Harga" → "harga". */
export function normalizeHeader(h: string) {
  return h.trim().toLowerCase().replace(/\s+/g, '_');
}

export const missingColumns = 'Kolom "produk" dan "harga" tidak ditemukan. Gunakan template yang disediakan.';

/** Baris pertama = judul kolom. Baris yang seluruhnya kosong dilewati, seperti pada CSV. */
export function rowsFromTable(table: string[][]): ImportRow[] {
  const [header = [], ...body] = table;
  const fields = header.map(normalizeHeader);
  if (!fields.includes('produk') || !fields.includes('harga')) throw new Error(missingColumns);
  return body
    .filter((cells) => cells.some((c) => c.trim() !== ''))
    .map((cells) => Object.fromEntries(fields.map((f, i) => [f, cells[i] ?? ''])) as ImportRow);
}
