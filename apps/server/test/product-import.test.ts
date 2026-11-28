import { describe, expect, it } from 'vitest';
import { planImport } from '../src/domain/product-import.js';

const row = (o: Record<string, string>) => o;

describe('planImport', () => {
  it('menggabungkan baris dengan nama produk sama menjadi satu produk bervarian', () => {
    const { products, errors } = planImport([
      row({ kategori: 'Kaos Anak', produk: 'Kaos Polos', opsi_1: 'Ukuran', nilai_1: 'S', harga: '35000', stok: '10' }),
      row({ kategori: 'Kaos Anak', produk: 'kaos polos', opsi_1: 'ukuran', nilai_1: 'M', harga: 'Rp37.500', stok: '' }),
    ]);
    expect(errors).toEqual([]);
    expect(products).toHaveLength(1);
    expect(products[0]?.options).toEqual([{ name: 'Ukuran', values: ['S', 'M'] }]);
    expect(products[0]?.variants.map((v) => [v.price, v.stock])).toEqual([
      [35_000, 10],
      [37_500, null],
    ]);
  });

  it('produk tanpa opsi menjadi satu varian standar', () => {
    const { products } = planImport([row({ produk: 'Topi Contoh', harga: '25000' })]);
    expect(products[0]?.variants).toHaveLength(1);
    expect(products[0]?.variants[0]?.optionValues).toEqual({});
  });

  it('kombinasi yang tidak ada di file dibuat nonaktif', () => {
    const { products, errors } = planImport([
      row({ produk: 'Kaos', opsi_1: 'Ukuran', nilai_1: 'S', opsi_2: 'Warna', nilai_2: 'Merah', harga: '1000' }),
      row({ produk: 'Kaos', opsi_1: 'Ukuran', nilai_1: 'M', opsi_2: 'Warna', nilai_2: 'Biru', harga: '2000' }),
    ]);
    expect(errors).toEqual([]);
    expect(products[0]?.variants).toHaveLength(4);
    expect(products[0]?.variants.filter((v) => v.active)).toHaveLength(2);
  });

  it('melaporkan baris bermasalah dengan nomor barisnya', () => {
    const { products, errors } = planImport([
      row({ produk: 'Kaos', harga: 'dua puluh ribu' }),
      row({ produk: '', harga: '1000' }),
      row({ produk: 'Celana', harga: '1000', stok: '-1' }),
      row({ produk: 'Sepatu', opsi_1: 'Ukuran', harga: '1000' }),
    ]);
    expect(products).toEqual([]);
    expect(errors.map((e) => e.line)).toEqual([2, 3, 4, 5]);
    expect(errors[0]?.message).toMatch(/Harga/);
  });

  it('menolak varian kembar dan SKU kembar', () => {
    const { errors } = planImport([
      row({ produk: 'Kaos', opsi_1: 'Ukuran', nilai_1: 'S', harga: '1000', sku: 'A1' }),
      row({ produk: 'Kaos', opsi_1: 'Ukuran', nilai_1: 's', harga: '1000' }),
      row({ produk: 'Topi', harga: '1000', sku: 'a1' }),
    ]);
    expect(errors.map((e) => e.line)).toEqual([3, 4]);
  });

  it('melewati baris kosong', () => {
    const { products, errors } = planImport([row({ produk: 'Topi', harga: '1' }), row({ produk: '', harga: '' })]);
    expect(errors).toEqual([]);
    expect(products).toHaveLength(1);
  });
});
