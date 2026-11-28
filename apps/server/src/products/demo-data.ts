import type { ImportRow } from '@haichat/shared';

// Data contoh untuk mencoba HaiChat. Semuanya karangan: toko, produk, SKU, dan harga tidak merujuk usaha nyata.
const sizes = ['S', 'M', 'L', 'XL'];

function sized(
  kategori: string,
  produk: string,
  deskripsi: string,
  skuPrefix: string,
  basePrice: number,
  stock: (size: string) => string,
): ImportRow[] {
  return sizes.map((size, i) => ({
    kategori,
    produk,
    deskripsi,
    opsi_1: 'Ukuran',
    nilai_1: size,
    sku: `${skuPrefix}-${size}`,
    harga: String(basePrice + (i >= 3 ? 5000 : 0)),
    stok: stock(size),
  }));
}

export const demoProductRows: ImportRow[] = [
  ...sized(
    'Kaos Anak',
    'Kaos Polos Katun Ceria',
    'Kaos anak katun combed 30s, adem dan menyerap keringat. Cocok untuk usia 2-8 tahun.',
    'KPC',
    45_000,
    (s) => (s === 'XL' ? '0' : '12'),
  ),
  ...sized(
    'Kaos Anak',
    'Kaos Gambar Dinosaurus',
    'Kaos anak sablon dinosaurus, sablon plastisol tidak mudah luntur.',
    'KGD',
    59_000,
    (s) => (s === 'S' ? '3' : '8'),
  ),
  ...['Navy', 'Krem'].flatMap((warna) =>
    sizes.slice(0, 3).map((size) => ({
      kategori: 'Celana Anak',
      produk: 'Celana Jogger Santai',
      deskripsi: 'Celana jogger bahan babyterry, pinggang karet dan tali serut.',
      opsi_1: 'Warna',
      nilai_1: warna,
      opsi_2: 'Ukuran',
      nilai_2: size,
      sku: `CJS-${warna.slice(0, 3).toUpperCase()}-${size}`,
      harga: '75000',
      stok: warna === 'Krem' && size === 'L' ? '0' : '6',
    })),
  ),
  {
    kategori: 'Aksesori',
    produk: 'Topi Bucket Mini',
    deskripsi: 'Topi bucket anak bahan kanvas, lingkar kepala 50 cm.',
    sku: 'TBM-01',
    harga: '35000',
    stok: '20',
  },
  {
    kategori: 'Aksesori',
    produk: 'Kaus Kaki Motif (isi 3)',
    deskripsi: 'Paket 3 pasang kaus kaki anak motif acak.',
    sku: 'KKM-03',
    harga: '29000',
    stok: '',
  },
];
