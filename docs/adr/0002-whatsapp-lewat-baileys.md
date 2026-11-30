# ADR 0002: Koneksi WhatsApp lewat Baileys, di belakang ChannelAdapter

- Status: diterima
- Tanggal: 2026-11-28

## Konteks
Pengguna sasaran (usaha kecil) perlu mencoba tanpa proses verifikasi bisnis Meta dan tanpa biaya. WhatsApp Cloud API resmi
adalah jalur yang aman, tetapi butuh akun Meta Business, verifikasi, dan konfigurasi yang sulit bagi awam.

## Keputusan
- v1 memakai **Baileys** (protokol WhatsApp multi-device lewat WebSocket, tanpa browser), ditautkan lewat QR di web.
- Semua akses WhatsApp lewat antarmuka **`ChannelAdapter`** (terima pesan, tandai dibaca, mengetik, kirim). Domain & engine tidak
  mengenal Baileys, sehingga **adapter Cloud API resmi** bisa ditambahkan tanpa menulis ulang inti.
- **Tidak ada broadcast/pesan massal**; hanya membalas chat masuk. Ada batas laju kirim.
- Risiko **ditampilkan jujur** di README, wizard (wajib dicentang "saya paham"), dan halaman koneksi WhatsApp.
- Versi Baileys dikunci tepat; naik versi hanya setelah diuji.

## Risiko (diterima pemilik proyek)
- Melanggar ketentuan WhatsApp: nomor pengguna bisa diblokir kapan saja.
- Perubahan protokol WhatsApp bisa merusak library sementara.
- Sesi bisa terputus: wajib status sesi, sambung ulang otomatis, dan alert.

## Alternatif yang ditolak (untuk v1)
- **Cloud API saja**: aman tetapi menghambat adopsi awam; tetap direncanakan sebagai adapter kedua.
- **Otomasi WhatsApp Web lewat browser** (whatsapp-web.js/Playwright): berat (Chromium ±1 GB) dan rusak tiap tampilan WhatsApp berubah.
