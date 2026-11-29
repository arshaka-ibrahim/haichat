# HaiChat

**CS AI untuk WhatsApp, gratis dan open source.** HaiChat membalas chat pelanggan dengan AI yang menjawab dari
**data produk Anda sendiri** (bukan karangan), lalu menyerahkan chat ke staf saat perlu. Dipasang di server Anda sendiri.

> Status: **alfa**. Fitur inti sudah berjalan, belum rilis v1.0. Panduan pemakaian: [docs/panduan](docs/panduan/README.md).

## Fitur

- **AI yang tidak mengarang**: harga, stok, info toko, dan FAQ hanya dari data Anda. Balasan yang menyebut harga atau
  produk di luar data ditolak sebelum terkirim; bila ragu, chat diserahkan ke staf.
- **Produk & varian**: opsi (ukuran, warna), stok, kolom tambahan per kategori, impor/ekspor Excel & CSV.
- **Model AI pilihan sendiri**: OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Anthropic, Ollama, LM Studio, atau layanan
  kompatibel OpenAI lain. Uji koneksi, model cadangan, API key terenkripsi.
- **Persona lewat formulir** dengan template, riwayat versi, dan playground untuk mencoba.
- **Inbox realtime**: aktivitas AI terlihat, ambil alih dan kembalikan ke AI tanpa pesan terlewat, balasan cepat `/`,
  kontak dengan label & catatan, gambar dari pelanggan.
- **Operasional**: jam kerja, notifikasi & pengingat chat menunggu, analitik (persentase selesai oleh AI, alasan handoff,
  waktu tanggap, biaya token), backup & pulihkan, modul pesanan opsional.
- Nyaman di HP (PWA), satu image Docker (amd64/arm64), tanpa telemetri.

## ⚠️ Penting: risiko WhatsApp

HaiChat terhubung ke WhatsApp memakai **Baileys**, library **tidak resmi**. Cara ini tidak didukung WhatsApp dan
**nomor Anda bisa diblokir**. Gunakan nomor khusus (bukan nomor utama bisnis), jangan mengirim pesan massal/broadcast,
dan pahami risikonya sebelum memakai. Dukungan WhatsApp Cloud API resmi direncanakan.

## Menjalankan dengan Docker

```bash
docker run -d --name haichat --restart unless-stopped \
  -p 3000:3000 -v haichat-data:/data \
  ghcr.io/arshaka-ibrahim/haichat:latest
```

Buka `http://IP-SERVER:3000`. Semua data (database, sesi WhatsApp, media) tersimpan di volume `haichat-data`
(folder `/data` di dalam kontainer), jadi aman saat image diperbarui. Image tersedia untuk amd64 dan arm64.

Saat pertama dibuka, wizard meminta **kode setup**. Kode ini dicetak di log server supaya hanya pemilik server
yang bisa membuat akun pemilik:

```bash
docker logs haichat
```

Di panel hosting (Coolify, EasyPanel, dan sejenisnya) kode terlihat di menu log aplikasi. Kode baru dibuat setiap
server dinyalakan ulang, dan tidak dipakai lagi setelah akun pemilik dibuat.

**Backup**: pemilik bisa mengunduh backup dari menu **Backup** di panel (satu file `.zip` berisi database,
`secret.key`, dan opsional sesi WhatsApp), lalu memulihkannya dari menu yang sama. Pemulihan diterapkan saat server
dimulai ulang; dengan `--restart unless-stopped` Docker menyalakannya lagi otomatis. Data sebelum pemulihan disimpan di
`/data/backups`. Setiap kali pembaruan membawa perubahan database, salinan otomatis juga dibuat di `/data/backups`
(5 terbaru). Simpan file backup di tempat lain, jangan hanya di server yang sama.

Cara manual tetap bisa: salin seluruh isi volume `/data`, termasuk `secret.key` (kunci enkripsi API key model AI) dan
folder `wa` (sesi WhatsApp). Jangan bagikan file backup atau `secret.key` kepada orang lain.

Kontainer berjalan sebagai user `node` (UID 1000). Bila memakai folder host sebagai pengganti volume
(`-v /srv/haichat:/data`), pastikan folder itu bisa ditulis UID 1000: `sudo chown 1000:1000 /srv/haichat`.

## Pengembangan

Butuh Node 24 dan pnpm (`npm i -g pnpm`).

```bash
pnpm install
pnpm dev          # server :3000 + web :5173 (buka http://localhost:5173)
pnpm test         # Vitest, server & web
pnpm lint         # Biome
pnpm typecheck
pnpm build        # build web lalu server
pnpm start        # jalankan hasil build di http://localhost:3000
```

| Folder | Isi |
|---|---|
| `apps/server` | Fastify, database SQLite (Drizzle), API. Migrasi di `apps/server/drizzle` |
| `apps/web` | React + Vite + Tailwind + shadcn/ui, PWA |
| `packages/shared` | Skema zod & tipe yang dipakai server dan web |

Variabel lingkungan server: `PORT` (bawaan 3000), `DATA_DIR` (bawaan `./data`, di Docker `/data`),
`WEB_DIR` (bawaan `apps/web/dist`), `TRUST_PROXY` (bawaan mati; isi `true` atau IP proxy bila HaiChat dipasang
di belakang reverse proxy seperti Caddy, supaya IP asli & HTTPS terbaca dan cookie login ditandai `Secure`),
`SECRET_KEY` (opsional, kunci enkripsi 32 byte base64 dari `openssl rand -base64 32`; bila kosong, dipakai
`DATA_DIR/secret.key` yang dibuat otomatis), `SIMULATOR` (isi `1` untuk mode simulasi: WhatsApp diganti panel "Simulasi" di inbox untuk mengirim pesan sebagai pelanggan fiktif, cocok untuk mencoba dan demo). Setelah mengubah `apps/server/src/db/schema.ts`, buat migrasi dengan
`pnpm db:generate`; migrasi dijalankan otomatis saat server mulai.

## Lisensi

[MIT](LICENSE)
