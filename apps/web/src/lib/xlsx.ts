import { strFromU8, unzipSync } from 'fflate';

// Pembaca .xlsx minimal: berkas Excel adalah zip berisi XML. Cukup untuk lembar pertama berisi teks & angka,
// tanpa pustaka spreadsheet besar beserta dependensinya.

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function xml(files: Record<string, Uint8Array>, path: string): Document | null {
  const data = files[path];
  return data ? new DOMParser().parseFromString(strFromU8(data), 'application/xml') : null;
}

const byTag = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS(MAIN_NS, tag));

/** "C12" → 2 (kolom ke-3, dihitung dari 0). */
export function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Path lembar pertama sesuai urutan di workbook (bukan selalu sheet1.xml). */
function firstSheetPath(files: Record<string, Uint8Array>): string {
  const sheet = xml(files, 'xl/workbook.xml')?.getElementsByTagNameNS(MAIN_NS, 'sheet')[0];
  const relId = sheet?.getAttributeNS(REL_NS, 'id');
  const rels = xml(files, 'xl/_rels/workbook.xml.rels');
  const target = relId
    ? Array.from(rels?.getElementsByTagName('Relationship') ?? [])
        .find((r) => r.getAttribute('Id') === relId)
        ?.getAttribute('Target')
    : null;
  if (!target) return 'xl/worksheets/sheet1.xml';
  return target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
}

/** Isi lembar pertama sebagai tabel teks. Baris kosong di tengah dipertahankan sebagai baris kosong. */
export function readFirstSheet(data: Uint8Array): string[][] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    throw new Error('File bukan .xlsx yang valid');
  }
  const shared = (() => {
    const doc = xml(files, 'xl/sharedStrings.xml');
    if (!doc) return [];
    // Satu teks bisa terpecah ke beberapa <r> (format berbeda di tengah kata): gabungkan semua <t>.
    return byTag(doc, 'si').map((si) =>
      byTag(si, 't')
        .map((t) => t.textContent ?? '')
        .join(''),
    );
  })();
  const sheet = xml(files, firstSheetPath(files));
  if (!sheet) throw new Error('Lembar kerja tidak ditemukan di file');

  const rows: string[][] = [];
  for (const row of byTag(sheet, 'row')) {
    const rowNumber = Number(row.getAttribute('r') ?? rows.length + 1);
    const cells: string[] = [];
    for (const c of byTag(row, 'c')) {
      const col = columnIndex(c.getAttribute('r') ?? '');
      const type = c.getAttribute('t');
      const v = byTag(c, 'v')[0]?.textContent ?? '';
      let value: string;
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr')
        value = byTag(c, 't')
          .map((t) => t.textContent ?? '')
          .join('');
      else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
      else value = v;
      cells[col] = value;
    }
    rows[rowNumber - 1] = Array.from(cells, (x) => x ?? '');
  }
  return Array.from(rows, (r) => r ?? []);
}
