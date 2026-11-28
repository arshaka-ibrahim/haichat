// Uang selalu integer dalam satuan terkecil (Rupiah tidak punya sen, jadi 1 = Rp1).

const formatter = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

export function formatRupiah(amount: number): string {
  return `Rp${formatter.format(amount)}`;
}

/**
 * Membaca harga yang diketik pengguna atau dari file: "Rp12.500", "12.500", "12500", "12.500,00".
 * Mengembalikan null bila bukan bilangan bulat Rupiah yang valid.
 */
export function parseRupiah(input: string | number): number | null {
  if (typeof input === 'number') return Number.isSafeInteger(input) && input >= 0 ? input : null;
  let s = input
    .trim()
    .replace(/^rp\.?\s*/i, '')
    .replace(/\s/g, '');
  if (s === '') return null;
  // Desimal ",00" (format Excel Indonesia) diterima hanya bila nol.
  const decimal = /,(\d{1,2})$/.exec(s);
  if (decimal) {
    if (Number(decimal[1]) !== 0) return null;
    s = s.slice(0, decimal.index);
  }
  if (!/^\d{1,3}(\.\d{3})*$|^\d+$/.test(s)) return null;
  const value = Number(s.replace(/\./g, ''));
  return Number.isSafeInteger(value) ? value : null;
}
