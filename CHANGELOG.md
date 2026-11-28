# Changelog

Format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.1.0/), versi mengikuti [SemVer](https://semver.org/lang/id/).

## [Belum dirilis]
### Ditambahkan
- Fondasi dokumentasi: README, ARCHITECTURE.md, ADR 0001 (stack TypeScript satu proses + SQLite),
  ADR 0002 (WhatsApp lewat Baileys), ADR 0003 (frontend React + shadcn/ui + Motion), lisensi MIT.
- Kerangka monorepo pnpm: `apps/server`, `apps/web`, `packages/shared`.
- Server Fastify dengan `GET /api/health`, SQLite mode WAL di `DATA_DIR` lewat Drizzle, migrasi otomatis saat mulai,
  dan penyajian hasil build web (rute SPA).
- Web React + Vite + Tailwind + shadcn/ui: kerangka wizard pengaturan awal (6 langkah, belum menyimpan data),
  indikator status server, mode gelap mengikuti perangkat, PWA dasar (manifest + service worker).
- Biome (lint & format), Vitest untuk server dan web.
- Dockerfile multi-stage (Node 24, user non-root, volume `/data`, port 3000, healthcheck).
- CI GitHub Actions: lint, typecheck, test, build, uji image Docker, build multi-arch amd64/arm64;
  push ke ghcr.io hanya dari `main`.
