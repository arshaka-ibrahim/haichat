# ADR 0003: Frontend React + shadcn/ui + Motion, PWA mobile-first

- Status: diterima
- Tanggal: 2026-11-28

## Konteks
Pemilik proyek ingin HaiChat dijual lewat **pengalaman**, bukan hanya fungsi: nyaman, menarik, dan enak dipakai di HP.
Bagian tersulit: tabel produk ala spreadsheet, inbox realtime dengan status AI, formulir persona yang membimbing, dan wizard awal.

## Keputusan
- **React + Vite + TypeScript**, styling **Tailwind CSS**, komponen **shadcn/ui** (di atas Radix: aksesibel, kode komponen
  milik kita sehingga bebas dirancang ulang), animasi **Motion** untuk transisi yang halus dan bermakna.
- Data & state server: **TanStack Query** (cache + pembaruan dari event WebSocket). Tabel produk: **TanStack Table**
  dengan sel yang bisa diedit (komponen grid dipilih final di Fase 1; tidak memakai library berlisensi non-komersial).
- Pola HP: drawer/bottom sheet untuk konteks & aksi, daftar → layar penuh untuk chat, palet perintah (cmdk) di desktop,
  notifikasi toast untuk setiap aksi.
- **PWA**: bisa dipasang di layar utama dan menerima notifikasi push (handoff, sesi WhatsApp putus).
- Ikon: lucide. Mode gelap sejak awal. Bahasa UI lewat i18n (Indonesia dulu).

## Alternatif yang ditolak
- **Vue + PrimeVue/Nuxt UI** (pernah dipakai di proyek lain): bagus, tetapi ekosistem komponen siap-rancang, animasi,
  dan tabel di React lebih kaya; kontributor open source juga lebih banyak.
- **Svelte**: ringan dan menyenangkan, tetapi pilihan komponen aksesibel & grid lebih sedikit.
- **Next.js**: SSR tidak dibutuhkan untuk panel admin yang dipasang sendiri; menambah kompleksitas server.

## Akibat
- Standar UX yang wajib dicek per fitur: mobile 360 px, target sentuh ≥ 44 px, status loading/kosong/gagal, umpan balik setiap aksi,
  dan animasi yang tidak menghalangi (hormati `prefers-reduced-motion`).
