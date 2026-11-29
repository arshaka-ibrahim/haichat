import { describeAttributes, formatRupiah, hoursSummary, type Product, variantLabel } from '@haichat/shared';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import type { ToolExecutor, ToolResult } from '../domain/agent.js';
import { searchFaqs } from '../domain/faq-search.js';
import type { ToolDefinition } from '../llm/types.js';
import { categoryFields, getProduct, listCategories, listProducts } from '../products/repo.js';
import { getSetting } from '../settings.js';
import { getStoreInfo, listFaqs } from '../store/repo.js';

export const catalogTools: ToolDefinition[] = [
  {
    name: 'cari_produk',
    description:
      'Mencari produk di katalog toko berdasarkan kata kunci (nama, jenis, kategori, atau SKU). Mengembalikan harga, varian, dan status stok. Wajib dipakai sebelum menyebut harga atau stok.',
    parameters: {
      type: 'object',
      properties: { kata: { type: 'string', description: 'Kata kunci, mis. "kaos polos" atau "celana"' } },
      required: ['kata'],
    },
  },
  {
    name: 'detail_produk',
    description: 'Detail lengkap satu produk berdasarkan id dari hasil cari_produk.',
    parameters: {
      type: 'object',
      properties: { id: { type: 'number', description: 'id produk' } },
      required: ['id'],
    },
  },
  {
    name: 'kirim_foto_produk',
    description:
      'Mengirim foto produk ke pelanggan (maks. 3 foto) setelah balasanmu. Pakai bila pelanggan minta foto atau ingin melihat produk. id dari hasil cari_produk; hanya produk dengan jumlah_foto > 0 yang punya foto.',
    parameters: {
      type: 'object',
      properties: { id: { type: 'number', description: 'id produk' } },
      required: ['id'],
    },
  },
  {
    name: 'info_toko',
    description:
      'Info toko: nama, alamat, link peta, kontak, cara pembayaran, pengiriman, jam kerja, apakah sedang buka, dan kategori produk. Wajib dipakai sebelum menjawab pertanyaan tentang toko.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'cari_faq',
    description:
      'Mencari jawaban di daftar tanya-jawab (FAQ) yang diisi pemilik toko, mis. garansi, retur, cara pesan.',
    parameters: {
      type: 'object',
      properties: { pertanyaan: { type: 'string', description: 'Pertanyaan pelanggan atau kata kuncinya' } },
      required: ['pertanyaan'],
    },
  },
];

const MAX_RESULTS = 5;

// Stok yang tidak dilacak tidak boleh dilaporkan sebagai "tersedia": toko tidak tahu jumlahnya.
function stockText(stock: number | null) {
  if (stock === null) return 'tidak dicatat (boleh bilang bisa dipesan, jangan bilang stok tersedia/ready)';
  return stock === 0 ? 'habis' : `tersedia (${stock})`;
}

const ASK_PRICE = 'tanya admin';

/** Bentuk data untuk model: hanya varian yang dijual, harga sudah diformat supaya model menyalin apa adanya. */
function forModel(db: Db, p: Product, categoryName: string | null, full: boolean) {
  const info = describeAttributes(categoryFields(db, p.categoryId), p.attributes);
  return {
    id: p.id,
    nama: p.name,
    kategori: categoryName,
    deskripsi: full ? p.description : p.description.slice(0, 200),
    // Kolom tambahan dari kategori, mis. { Bahan: 'Katun', Berat: '250 gram' }.
    ...(info.length ? { info: Object.fromEntries(info.map((i) => [i.label, i.value])) } : {}),
    jumlah_foto: p.images.length,
    opsi: p.options.map((o) => `${o.name}: ${o.values.join(', ')}`),
    varian: p.variants
      .filter((v) => v.active)
      .map((v) => ({
        varian_id: v.id,
        varian: variantLabel(v.optionValues),
        harga: v.price === null ? ASK_PRICE : formatRupiah(v.price),
        stok: stockText(v.stock),
      })),
    ...(p.variants.some((v) => v.active && v.price === null)
      ? {
          catatan_harga:
            'Produk ini dijual. Harga "tanya admin" belum ditetapkan di sistem: jangan menyebut atau menebak harga, katakan harga akan dikonfirmasi admin, lalu serahkan ke admin.',
        }
      : {}),
  };
}

function search(db: Db, keyword: string) {
  const all = listProducts(db, { q: keyword, status: 'active' });
  if (all.length) return all;
  // Pelanggan sering menulis kalimat ("kaos polos anak ukuran xl"): coba tiap kata yang cukup panjang.
  const words = keyword
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  // Peringkat: produk yang cocok dengan lebih banyak kata didahulukan ("kaos polos" → Kaos Polos, bukan kaos lain).
  const scored = new Map<number, { product: (typeof all)[number]; score: number }>();
  for (const w of words) {
    for (const p of listProducts(db, { q: w, status: 'active' })) {
      const entry = scored.get(p.id) ?? { product: p, score: 0 };
      entry.score += p.name.toLowerCase().includes(w) ? 2 : 1;
      scored.set(p.id, entry);
    }
  }
  return [...scored.values()].sort((a, b) => b.score - a.score).map((e) => e.product);
}

export function createCatalogExecutor(db: Db): ToolExecutor {
  return (name, args): ToolResult => {
    switch (name) {
      case 'cari_produk': {
        const { kata } = z.object({ kata: z.string().trim().min(1).max(100) }).parse(args);
        const found = search(db, kata).slice(0, MAX_RESULTS);
        const products = found
          .map((s) => {
            const p = getProduct(db, s.id);
            return p ? forModel(db, p, s.categoryName, false) : null;
          })
          .filter((p) => p !== null);
        return {
          content: JSON.stringify(
            products.length ? { produk: products } : { produk: [], catatan: 'Tidak ada produk yang cocok di katalog.' },
          ),
          summary: products.length
            ? `${products.length} produk: ${products.map((p) => p.nama).join(', ')}`
            : 'tidak ditemukan',
        };
      }
      case 'detail_produk': {
        const { id } = z.object({ id: z.coerce.number().int() }).parse(args);
        const p = getProduct(db, id);
        if (p?.status !== 'active') {
          return {
            content: JSON.stringify({ error: 'Produk tidak ditemukan' }),
            summary: `produk #${id} tidak ditemukan`,
          };
        }
        const category = listCategories(db).find((c) => c.id === p.categoryId)?.name ?? null;
        return { content: JSON.stringify(forModel(db, p, category, true)), summary: p.name };
      }
      case 'kirim_foto_produk': {
        const { id } = z.object({ id: z.coerce.number().int() }).parse(args);
        const p = getProduct(db, id);
        if (p?.status !== 'active') {
          return {
            content: JSON.stringify({ error: 'Produk tidak ditemukan' }),
            summary: `produk #${id} tidak ditemukan`,
          };
        }
        if (!p.images.length) {
          return {
            content: JSON.stringify({
              ok: false,
              nama: p.name,
              catatan: 'Produk ini belum punya foto. Katakan terus terang dan tawarkan untuk ditanyakan ke admin.',
            }),
            summary: `${p.name}: belum ada foto`,
          };
        }
        const images = p.images.slice(0, 3);
        return {
          content: JSON.stringify({
            ok: true,
            nama: p.name,
            foto_dikirim: images.length,
            catatan: 'Foto dikirim otomatis setelah balasanmu. Cukup tulis pengantar singkat.',
          }),
          summary: `kirim ${images.length} foto: ${p.name}`,
          images,
        };
      }
      case 'info_toko': {
        const business = getSetting(db, 'business');
        const store = getStoreInfo(db);
        const d = store.details;
        // Kolom kosong dikirim sebagai null + catatan, supaya model tahu harus meneruskan ke admin, bukan menebak.
        const orNull = (v: string) => (v.trim() ? v.trim() : null);
        return {
          content: JSON.stringify({
            nama: business?.name ?? null,
            jenis: business?.type ?? null,
            alamat: orNull(d.address),
            link_peta: orNull(d.mapsUrl),
            kontak: orNull(d.contact),
            pembayaran: orNull(d.payment),
            pengiriman: orNull(d.shipping),
            catatan_toko: orNull(d.notes),
            jam_kerja: hoursSummary(store.hours),
            sedang_buka: store.openNow,
            zona_waktu: business?.timezone ?? null,
            kategori: listCategories(db)
              .filter((c) => c.productCount > 0)
              .map((c) => c.name),
            catatan: 'Info yang bernilai null belum diisi pemilik toko. Bila ditanya, katakan akan dicek ke admin.',
          }),
          summary: 'info toko',
        };
      }
      case 'cari_faq': {
        const { pertanyaan } = z.object({ pertanyaan: z.string().trim().min(1).max(300) }).parse(args);
        const found = searchFaqs(listFaqs(db, { activeOnly: true }), pertanyaan);
        return {
          content: JSON.stringify(
            found.length
              ? { faq: found.map((f) => ({ pertanyaan: f.question, jawaban: f.answer })) }
              : { faq: [], catatan: 'Tidak ada FAQ yang cocok.' },
          ),
          summary: found.length ? `${found.length} FAQ: ${found.map((f) => f.question).join('; ')}` : 'tidak ditemukan',
        };
      }
      default:
        return {
          content: JSON.stringify({ error: `Tool ${name} tidak dikenal` }),
          summary: `tool tidak dikenal: ${name}`,
        };
    }
  };
}
