import { describe, expect, it } from 'vitest';
import { formatRupiah, parseRupiah } from '../src/money';
import {
  checkOptionsAndVariants,
  type ProductOption,
  reconcileVariants,
  type VariantInput,
  variantCombos,
} from '../src/products';

const size: ProductOption = { name: 'Ukuran', values: ['S', 'M'] };
const color: ProductOption = { name: 'Warna', values: ['Merah', 'Biru'] };

const variant = (optionValues: Record<string, string>, price: number, sku: string | null = null): VariantInput => ({
  optionValues,
  sku,
  price,
  stock: 5,
  active: true,
});

describe('variantCombos', () => {
  it('tanpa opsi menghasilkan satu varian standar', () => {
    expect(variantCombos([])).toEqual([{}]);
  });

  it('menghasilkan semua kombinasi', () => {
    expect(variantCombos([size, color])).toHaveLength(4);
    expect(variantCombos([size, color])).toContainEqual({ Ukuran: 'M', Warna: 'Biru' });
  });
});

describe('reconcileVariants', () => {
  it('menambah nilai opsi tanpa menghapus harga varian lama', () => {
    const before = [variant({ Ukuran: 'S' }, 10_000, 'K-S'), variant({ Ukuran: 'M' }, 12_000, 'K-M')];
    const after = reconcileVariants([{ name: 'Ukuran', values: ['S', 'M', 'L'] }], before);
    expect(after.map((v) => [v.optionValues.Ukuran, v.price, v.sku])).toEqual([
      ['S', 10_000, 'K-S'],
      ['M', 12_000, 'K-M'],
      ['L', 10_000, null],
    ]);
  });

  it('menambah opsi baru mewarisi harga per ukuran, SKU tidak dobel', () => {
    const before = [variant({ Ukuran: 'S' }, 10_000, 'K-S'), variant({ Ukuran: 'M' }, 12_000, 'K-M')];
    const after = reconcileVariants([size, color], before);
    expect(after).toHaveLength(4);
    const mBiru = after.find((v) => v.optionValues.Ukuran === 'M' && v.optionValues.Warna === 'Biru');
    expect(mBiru?.price).toBe(12_000);
    expect(after.filter((v) => v.sku === 'K-M')).toHaveLength(1);
  });

  it('menghapus opsi mempertahankan varian yang cocok', () => {
    const before = variantCombos([size, color]).map((c, i) => variant(c, 1000 * (i + 1)));
    const after = reconcileVariants([size], before);
    expect(after.map((v) => v.price)).toEqual([1000, 3000]);
  });

  it('hasilnya selalu lolos pemeriksaan konsistensi', () => {
    const after = reconcileVariants([size, color], [variant({}, 5000)]);
    expect(checkOptionsAndVariants([size, color], after)).toBeNull();
  });
});

describe('checkOptionsAndVariants', () => {
  it('menolak kombinasi yang kurang', () => {
    expect(checkOptionsAndVariants([size], [variant({ Ukuran: 'S' }, 1)])).toMatch(/belum punya varian/);
  });

  it('menolak nilai opsi kembar', () => {
    expect(checkOptionsAndVariants([{ name: 'Ukuran', values: ['M', 'm'] }], [])).toMatch(/tidak boleh sama/);
  });

  it('menolak SKU kembar', () => {
    const vs = [variant({ Ukuran: 'S' }, 1, 'A'), variant({ Ukuran: 'M' }, 1, 'a')];
    expect(checkOptionsAndVariants([size], vs)).toMatch(/SKU/);
  });
});

describe('Rupiah', () => {
  it.each([
    ['12500', 12_500],
    ['12.500', 12_500],
    ['Rp12.500', 12_500],
    ['Rp 1.250.000', 1_250_000],
    ['12.500,00', 12_500],
    ['0', 0],
  ])('membaca %s', (input, expected) => {
    expect(parseRupiah(input)).toBe(expected);
  });

  it.each(['', '12,5', '-100', 'abc', '12.50'])('menolak %s', (input) => {
    expect(parseRupiah(input)).toBeNull();
  });

  it('menampilkan dengan pemisah ribuan', () => {
    expect(formatRupiah(1_250_000)).toBe('Rp1.250.000');
  });
});
