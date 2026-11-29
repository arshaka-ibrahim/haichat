import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { columnIndex, readFirstSheet } from './xlsx';

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const RNS = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/** Rakit .xlsx kecil seperti buatan Excel: teks bersama, angka, teks sebaris, dan lembar kedua sebagai jebakan. */
function workbook() {
  return zipSync({
    'xl/workbook.xml': strToU8(
      `<workbook ${NS} ${RNS}><sheets><sheet name="Produk" sheetId="1" r:id="rId2"/><sheet name="Lain" sheetId="2" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
        <Relationship Id="rId2" Target="worksheets/sheet2.xml"/>
      </Relationships>`,
    ),
    'xl/sharedStrings.xml': strToU8(
      `<sst ${NS}><si><t>Produk</t></si><si><t>Harga</t></si><si><r><t>Kaos </t></r><r><t>Polos</t></r></si></sst>`,
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      `<worksheet ${NS}><sheetData><row r="1"><c r="A1"><v>9</v></c></row></sheetData></worksheet>`,
    ),
    'xl/worksheets/sheet2.xml': strToU8(
      `<worksheet ${NS}><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
        <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="inlineStr"><is><t>catatan</t></is></c><c r="C2"><v>45000</v></c></row>
        <row r="4"><c r="C4"><v>35000</v></c></row>
      </sheetData></worksheet>`,
    ),
  });
}

describe('pembaca xlsx', () => {
  it('kolom huruf ke indeks', () => {
    expect(columnIndex('A1')).toBe(0);
    expect(columnIndex('C12')).toBe(2);
    expect(columnIndex('AA3')).toBe(26);
  });

  it('membaca lembar pertama sesuai urutan workbook, teks bersama terpecah, sel kosong, dan baris kosong', () => {
    expect(readFirstSheet(workbook())).toEqual([
      ['Produk', '', 'Harga'],
      ['Kaos Polos', 'catatan', '45000'],
      [],
      ['', '', '35000'],
    ]);
  });

  it('file yang bukan xlsx ditolak dengan pesan jelas', () => {
    expect(() => readFirstSheet(strToU8('kategori,produk,harga'))).toThrow('File bukan .xlsx yang valid');
  });
});

describe('baris impor dari tabel xlsx', () => {
  it('judul kolom dinormalkan, baris kosong dilewati, angka tetap teks', async () => {
    const { rowsFromTable } = await import('@/pages/products/ImportPage');
    expect(
      rowsFromTable([
        ['Kategori', 'Produk', 'Harga', 'Stok'],
        ['Aksesori', 'Topi Contoh', '35000', ''],
        [],
        ['', '', '', ''],
        ['Aksesori', 'Tas Contoh', '120000', '4'],
      ]),
    ).toEqual([
      { kategori: 'Aksesori', produk: 'Topi Contoh', harga: '35000', stok: '' },
      { kategori: 'Aksesori', produk: 'Tas Contoh', harga: '120000', stok: '4' },
    ]);
  });

  it('tanpa kolom produk/harga ditolak', async () => {
    const { rowsFromTable } = await import('@/pages/products/ImportPage');
    expect(() => rowsFromTable([['nama', 'nilai']])).toThrow(/Kolom "produk" dan "harga"/);
  });
});
