# ADR 0009: WhatsApp Cloud API resmi sebagai pilihan kedua di samping Baileys

- Status: diterima
- Tanggal: 2026-11-30

## Konteks
Baileys (ADR 0002) mudah dipakai orang awam (cukup scan QR) tetapi tidak resmi: nomor bisa diblokir WhatsApp.
Sebagian pemilik usaha butuh jalur yang legal dan stabil, dan siap memenuhi syaratnya: akun Meta Business, aplikasi di
Meta for Developers, serta server yang bisa dijangkau lewat HTTPS. Mitra resmi Meta (BSP) pada umumnya juga meneruskan
ke Cloud API yang sama.

## Keputusan
- Adapter `CloudChannel` memakai Graph API langsung (tanpa pustaka): kirim teks, unggah lalu kirim gambar, tanda baca.
  Pesan masuk lewat webhook `POST /api/whatsapp/cloud/webhook`; pendaftarannya lewat `GET` dengan verify token acak
  yang dibuat HaiChat.
- Webhook tidak memakai login, jadi setiap kiriman wajib bertanda tangan `X-Hub-Signature-256` (HMAC-SHA256 isi mentah
  dengan App Secret). Tanpa App Secret, webhook menolak semua kiriman.
- Access token dan App Secret dienkripsi seperti API key model AI (ADR 0005) dan tidak pernah dikirim balik ke browser.
- `SwitchableChannel` meneruskan semua panggilan ke kanal yang dipilih pemilik. Penyedia bisa diganti tanpa menyalakan
  ulang server; sesi Baileys tetap tersimpan saat Cloud API dipakai.
- Nomor pelanggan dari Cloud API diubah ke format chat yang sama dengan Baileys (`628…@s.whatsapp.net`), supaya pelanggan
  yang sama tetap satu percakapan bila penyedia diganti.
- Versi Graph API bisa diatur (bawaan v26.0), karena Meta menghentikan versi lama sekitar dua tahun setelah rilis.

## Konsekuensi
- Hanya membalas dalam jendela 24 jam sejak pesan pelanggan. Pesan template di luar jendela belum didukung; galat Meta
  untuk kasus ini diterjemahkan menjadi pesan yang jelas, dan chat diserahkan ke staf seperti kegagalan kirim lain.
- Tidak ada indikator mengetik; tanda baca dikirim per pesan.
- Instalasi di laptop tanpa domain tidak bisa menerima webhook. Halaman WhatsApp memberi peringatan bila dibuka lewat
  alamat lokal atau tanpa HTTPS.
- Biaya mengikuti harga Meta yang bisa berubah; dokumentasi HaiChat merujuk ke halaman harga resmi, bukan angka tetap.
