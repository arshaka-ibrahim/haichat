# ADR 0001: TypeScript satu proses + SQLite, dikemas satu image Docker

- Status: diterima
- Tanggal: 2026-11-28

## Konteks
HaiChat ditujukan untuk orang awam yang memasang sendiri di VPS murah. Proyek CS AI sebelumnya (Laravel + MySQL + Redis/Horizon +
Reverb + nginx + gateway Node terpisah) butuh 6-7 kontainer dan ±2,5 GB RAM, serta komunikasi HTTP + token antara inti dan gateway.
Itu terlalu berat untuk "instal sekali klik" dan menambah titik gagal.

## Keputusan
- **Satu proses Node 24 LTS, TypeScript** di server dan frontend. Baileys adalah library Node, jadi berjalan di proses yang sama
  (tanpa gateway terpisah).
- **Fastify** untuk HTTP + WebSocket; **zod** untuk validasi, skemanya dibagi dengan frontend (`packages/shared`).
- **SQLite (mode WAL) + Drizzle ORM** sebagai database bawaan. Satu file di `/data`, backup = salin file. Drizzle dipilih agar
  Postgres bisa ditambahkan nanti bila ada kebutuhan multi-instans.
- **Antrean di dalam proses**, tersimpan di tabel DB (bertahan saat restart), dengan **satu pemroses per percakapan**.
- Monorepo **pnpm workspaces**: `apps/server`, `apps/web`, `packages/shared`. Test: Vitest. Lint/format: Biome.
- Rilis = **satu image Docker multi-arch** (amd64, arm64). Versi tiap dependensi dikunci saat kerangka dibuat.

## Alternatif yang ditolak
- **Laravel (stack lama)**: matang, tetapi butuh banyak layanan pendamping dan gateway Node terpisah.
- **Go/Rust biner tunggal**: instal paling ringan, tetapi tidak ada library WhatsApp setara Baileys, dan ekosistem UI tetap JS.
- **Postgres/MySQL bawaan**: menambah kontainer dan konfigurasi, tanpa manfaat berarti untuk satu toko per instalasi.
- **Redis/BullMQ untuk antrean**: menambah layanan; beban satu toko jauh di bawah batas antrean berbasis DB.

## Akibat
- Target < 400 MB RAM (tanpa LLM lokal), muat di VPS 1 GB.
- Satu proses = satu titik gagal: wajib restart otomatis (Docker `restart: unless-stopped`) dan antrean yang bertahan restart.
- SQLite membatasi ke satu instans aplikasi per database; skala besar (banyak toko) bukan sasaran v1.
- Modul native (driver SQLite) dibangun di image Docker untuk kedua arsitektur.
