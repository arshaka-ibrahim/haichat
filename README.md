# HaiChat

**CS AI untuk WhatsApp, gratis dan open source.** HaiChat membalas chat pelanggan dengan AI yang menjawab dari
**data produk Anda sendiri** (bukan karangan), lalu menyerahkan chat ke staf saat perlu. Dipasang di server Anda sendiri.

> Status: **pra-alfa (Fase 0)**. Belum siap dipakai. Rencana: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Yang sedang dibangun

- Kelola produk & varian dengan mudah (tabel ala spreadsheet, impor Excel/CSV).
- Pilih model AI sendiri: cukup isi URL API dan key (OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Ollama, dan lain-lain).
- Atur persona AI lewat formulir yang jelas, lengkap dengan contoh dan uji coba langsung.
- Inbox realtime: lihat apa yang sedang dikerjakan AI, ambil alih chat, kembalikan ke AI tanpa pesan terlewat.
- Nyaman di HP (bisa dipasang sebagai aplikasi / PWA).
- Instal dengan satu perintah (satu image Docker).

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
