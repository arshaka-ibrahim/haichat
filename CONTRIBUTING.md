# Berkontribusi ke HaiChat

Terima kasih sudah mau membantu. HaiChat dipakai pemilik usaha yang bukan programmer, jadi perubahan dinilai dari satu
pertanyaan: apakah lebih aman dan lebih mudah untuk mereka?

## Sebelum mulai

- Laporan bug dan usulan fitur lewat [issue](../../issues/new/choose). Untuk perubahan besar, diskusikan dulu di issue
  supaya tidak ada kerja yang sia-sia.
- Celah keamanan **jangan** dilaporkan di issue publik; lihat [SECURITY.md](SECURITY.md).

## Menyiapkan lingkungan

Butuh Node 24 dan pnpm.

```bash
pnpm install
pnpm dev                 # server :3000 + web :5173
SIMULATOR=1 pnpm dev     # tanpa WhatsApp: panel simulasi di inbox
```

Sebelum mengirim PR, semua ini harus lulus (CI menjalankan yang sama):

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

## Aturan yang tidak bisa ditawar

Baca [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) dan [docs/adr](docs/adr). Ringkasnya:

1. AI tidak boleh menyebut harga, stok, promo, atau kebijakan dari ingatannya. Semua fakta dari tool atau data toko.
   Perubahan pada engine, validator, atau tool wajib disertai tes.
2. Tidak ada pesan pelanggan yang terlewat. Fitur yang menyentuh mode chat wajib punya tes untuk pesan yang masuk
   saat AI sedang menjawab atau saat chat dikembalikan ke AI.
3. WhatsApp dan model AI hanya lewat adapter (`ChannelAdapter`, `LlmClient`); logika di `apps/server/src/domain` murni.
4. Tidak ada fitur broadcast atau pesan massal.
5. Data pribadi pelanggan tidak masuk log. Rahasia dienkripsi. Tanpa telemetri.
6. Data contoh dan tes harus fiktif: nama toko, nomor (`62811000000xx`), email (`@contoh.test`), produk.

## Gaya

- Nama variabel, fungsi, dan berkas dalam bahasa Inggris. Komentar, dokumen, dan teks tampilan dalam bahasa Indonesia;
  teks tampilan dibungkus `t('…')` dan diberi terjemahan di `apps/web/src/i18n/en.ts`.
- Komentar menjelaskan *kenapa*, bukan mengulang kode.
- Uang disimpan sebagai bilangan bulat (Rupiah). Tampilan mobile-first: uji di lebar 360 px, target sentuh minimal 44 px.
- Commit mengikuti [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`).
  Satu PR untuk satu perubahan, dengan catatan di `CHANGELOG.md` bagian *Belum dirilis*.
