# HaiChat

**CS AI untuk WhatsApp, gratis dan open source.** HaiChat membalas chat pelanggan dengan AI yang menjawab dari
**data produk Anda sendiri**, bukan karangan, lalu menyerahkan chat ke staf saat perlu. Dipasang di server Anda sendiri;
data pelanggan tidak dikirim ke mana pun selain ke model AI pilihan Anda.

> *English: HaiChat is a self-hosted, open-source AI customer service for WhatsApp. It answers only from your own
> product catalog and store info, refuses replies with prices that are not in your data, and hands the chat to a human
> when unsure. The UI is available in Indonesian and English.*

> Status: **alfa**. Fitur inti sudah berjalan dan diuji dengan WhatsApp sungguhan, tetapi belum rilis v1.0.
> Panduan lengkap: [docs/panduan](docs/panduan/README.md).

## Cara kerjanya

1. Pelanggan mengirim chat ke nomor WhatsApp toko.
2. AI mencari jawabannya di data Anda (produk, harga, stok, info toko, FAQ) lewat *tool*, bukan dari ingatannya.
3. Sebelum terkirim, **pemeriksa** menolak balasan yang menyebut harga, diskon, stok, atau produk yang tidak ada di data.
4. Refund, komplain, permintaan bicara dengan orang, pesanan grosir, atau saat AI ragu: chat **diserahkan ke staf** dan
   AI diam di chat itu sampai staf mengembalikannya.

## Fitur

- **AI yang tidak mengarang**: pemeriksa balasan di kode (bukan sekadar perintah ke model), pemicu wajib serah ke staf,
  dan aturan keamanan yang tidak bisa dimatikan lewat persona.
- **Produk**: varian (ukuran, warna, rasa), stok atau "tidak dicatat", harga "tanya admin", foto produk yang bisa
  dikirim AI saat pelanggan minta, kolom tambahan per kategori, impor/ekspor Excel & CSV.
- **Model AI pilihan sendiri**: OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Anthropic, Ollama, LM Studio, vLLM,
  9Router, atau layanan kompatibel OpenAI lain. Uji koneksi, model cadangan, API key terenkripsi.
- **Persona lewat formulir** dengan template per jenis usaha, riwayat versi, dan playground untuk mencoba.
- **Inbox realtime**: jejak AI (data apa yang dipakai untuk menjawab), ambil alih dan kembalikan ke AI tanpa pesan
  terlewat, balasan cepat `/`, kontak dengan label & catatan, gambar dari pelanggan (dibaca AI bila model mendukung).
- **Dua jalur WhatsApp**: scan QR (cepat, tidak resmi) atau **WhatsApp Cloud API resmi dari Meta**.
- **Operasional**: jam kerja, notifikasi & pengingat chat menunggu, analitik (persentase selesai oleh AI, alasan
  diserahkan, waktu tanggap, pemakaian token & perkiraan biaya), backup & pulihkan, modul pesanan opsional.
- Nyaman di HP (PWA), tampilan Indonesia/Inggris, satu image Docker (amd64/arm64), tanpa telemetri.

## Coba dalam 5 menit

Butuh [Docker](https://docs.docker.com/get-docker/). Unduh [`docker-compose.yml`](docker-compose.yml) lalu jalankan:

```bash
docker compose up -d
docker compose logs haichat   # salin "Kode setup HaiChat: XXXX-XXXX"
```

Atau tanpa compose:

```bash
docker run -d --name haichat --restart unless-stopped \
  -p 3000:3000 -v haichat-data:/data \
  ghcr.io/arshaka-ibrahim/haichat:latest
docker logs haichat
```

Buka `http://IP-SERVER:3000` dan ikuti wizard:

1. **Kode setup** dari log, lalu buat akun pemilik. Kode hanya ada di log supaya hanya pemilik server yang bisa
   membuat akun pertama.
2. **Info usaha**: nama, jenis usaha, zona waktu.
3. **Model AI** (menu Model AI): pilih penyedia, tempel API key, tekan **Uji koneksi**. Model harus lulus uji *tool*,
   karena AI mengambil harga dan stok lewat tool.
   - **OpenRouter**: satu key untuk banyak model, termasuk model gratis.
   - **9Router**: router model yang dijalankan sendiri; pilih preset *9Router (lokal)*, isi alamatnya
     (mis. `http://IP-KOMPUTER:20128/v1`), lalu **Muat daftar** untuk memilih model.
4. **Produk**: isi sendiri, impor Excel/CSV, atau tekan **Contoh toko kue** untuk data contoh fiktif
   "Toko Kue Senja" (kue kering, puding, kue tart, dan satu produk harga tanya admin).
5. **Persona**: mulai dari template, lalu coba di **Playground** tanpa WhatsApp.
6. **WhatsApp**: scan QR, atau isi pengaturan Cloud API resmi.

Mau mencoba tanpa WhatsApp sama sekali? Jalankan dengan `-e SIMULATOR=1`: inbox mendapat panel *Simulasi* untuk
mengirim pesan sebagai pelanggan fiktif.

## ⚠️ Risiko WhatsApp dan jalur resmi

**Scan QR** memakai [Baileys](https://github.com/WhiskeySockets/Baileys), library **tidak resmi**. Cara ini tidak
didukung WhatsApp dan **nomor Anda bisa diblokir**. Pakai nomor khusus (bukan nomor utama usaha), dan jangan pakai
untuk pesan massal. HaiChat sengaja tidak punya fitur broadcast; ia hanya membalas chat masuk.

**WhatsApp Cloud API resmi** (tab *Cloud API resmi* di menu WhatsApp) tidak berisiko diblokir karena library, tetapi
butuh akun Meta Business, aplikasi di Meta for Developers, dan HaiChat yang bisa dijangkau lewat **domain HTTPS
publik**. HaiChat hanya membalas dalam 24 jam sejak pesan terakhir pelanggan; di luar itu Meta hanya mengizinkan pesan
template (belum didukung). Biaya mengikuti [halaman harga resmi Meta](https://developers.facebook.com/docs/whatsapp/pricing).
Langkah lengkap: [panduan langkah pertama](docs/panduan/02-langkah-pertama.md).

## Batasan yang perlu Anda tahu

- **Butuh server yang menyala 24 jam.** Laptop cukup untuk mencoba; bila laptop mati, AI berhenti membalas.
- **Kualitas jawaban bergantung pada model.** Model gratis biasanya punya batas permintaan atau kuota harian, dan
  sebagian tidak bisa memakai *tool* dengan baik. Siapkan model cadangan.
- **Pemeriksa membandingkan angka dan nama produk, bukan satuan.** Bila model menambah satuan yang salah
  (mis. "Rp55.000 per loyang" padahal harga per toples), pemeriksa belum menangkapnya. Tulis satuan di nama varian
  atau deskripsi produk supaya model menyalinnya dengan benar.
- Satu toko per instalasi; belum ada akun staf terpisah dengan peran berbeda.
- Status alfa: cadangkan data secara berkala (menu **Backup**).

## Backup dan pembaruan

Menu **Backup** mengunduh satu file `.zip` (database, `secret.key`, dan opsional sesi WhatsApp) dan bisa memulihkannya
lagi. Setiap pembaruan yang mengubah database otomatis membuat salinan di `/data/backups` (5 terbaru). Simpan backup di
tempat lain, jangan hanya di server yang sama, dan jangan bagikan file backup atau `secret.key`.

Memperbarui: `docker compose pull && docker compose up -d` (atau `docker pull` lalu jalankan ulang kontainer).

Kontainer berjalan sebagai user `node` (UID 1000). Bila memakai folder host (`-v /srv/haichat:/data`), pastikan folder
itu bisa ditulis UID 1000: `sudo chown 1000:1000 /srv/haichat`.

## Konfigurasi

Semua pengaturan dilakukan lewat web. Variabel lingkungan hanya untuk hal di tingkat server; daftar lengkapnya ada di
[`.env.example`](.env.example): `PORT`, `HOST`, `DATA_DIR`, `WEB_DIR`, `TRUST_PROXY` (isi bila di belakang reverse proxy
seperti Caddy), `SECRET_KEY` (opsional), dan `SIMULATOR`.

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
| `apps/server` | Fastify, SQLite (Drizzle), engine percakapan, adapter WhatsApp & model AI. Migrasi di `apps/server/drizzle` |
| `apps/web` | React + Vite + Tailwind + shadcn/ui, PWA |
| `packages/shared` | Skema zod & tipe yang dipakai server dan web |
| `docs` | [Arsitektur](docs/ARCHITECTURE.md), [keputusan desain (ADR)](docs/adr), [panduan](docs/panduan/README.md) |

Setelah mengubah `apps/server/src/db/schema.ts`, buat migrasi dengan `pnpm db:generate`; migrasi dijalankan otomatis
saat server mulai.

## Kontribusi dan keamanan

- Cara berkontribusi: [CONTRIBUTING.md](CONTRIBUTING.md).
- Menemukan celah keamanan? Jangan buka issue publik; ikuti [SECURITY.md](SECURITY.md).

## Lisensi

[MIT](LICENSE) © 2026 arshaka-ibrahim
