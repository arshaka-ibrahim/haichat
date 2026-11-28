# ADR 0004: Akun pemilik dengan kode setup, argon2id bawaan Node, sesi di database

- Status: diterima
- Tanggal: 2026-11-28

## Konteks
HaiChat dipasang di VPS yang langsung terbuka ke internet, sering lewat `http://IP:3000` sebelum HTTPS diatur.
Instalasi baru belum punya akun, jadi siapa pun yang lebih dulu membuka alamatnya bisa membuat akun pemilik
dan mengambil alih instalasi. Pengguna sasaran awam, jadi pengamannya tidak boleh merepotkan.

## Keputusan
- **Kode setup**: selama belum ada pemilik, server membuat kode acak 8 karakter (`XXXX-XXXX`, tanpa huruf/angka
  yang mirip) di setiap start dan mencetaknya ke log. Wizard meminta kode ini saat membuat akun pemilik.
  Log bisa dibaca lewat `docker logs` atau menu log di panel hosting. Kode tidak berlaku lagi setelah pemilik dibuat.
- **Kata sandi**: argon2id dari `node:crypto` (Node 24), parameter minimum OWASP (19 MiB, 2 iterasi). Tanpa modul
  native tambahan. Hash disimpan dalam format PHC agar parameter bisa dinaikkan tanpa memutus hash lama.
- **Sesi**: token acak 32 byte di cookie `httpOnly`, `SameSite=Lax`, `Secure` otomatis bila lewat HTTPS. Database
  hanya menyimpan hash SHA-256 token, berlaku 30 hari. Keluar menghapus sesi di server.
- **Batas percobaan**: login dan pembuatan pemilik dibatasi 10 kali per menit per IP.
- **Header proxy tidak dipercaya secara bawaan** (`TRUST_PROXY` mati). Bila dipercaya tanpa proxy, penyerang bisa
  memalsukan `X-Forwarded-For` untuk melewati batas percobaan. Di belakang reverse proxy, pengguna mengisi
  `TRUST_PROXY` agar IP asli dan HTTPS terbaca.

## Alternatif yang ditolak
- **Tanpa kode setup**: paling mudah, tetapi instalasi baru bisa diambil alih orang lain.
- **Kode setup di variabel lingkungan**: aman, tetapi menambah langkah konfigurasi untuk awam.
- **JWT tanpa tabel sesi**: tidak bisa dicabut saat keluar atau saat akun dinonaktifkan.
- **Paket `argon2` (native)**: setara, tetapi menambah biner per arsitektur padahal Node sudah menyediakannya.

## Akibat
- Pengguna harus membuka log sekali saat instalasi; README dan wizard menjelaskan caranya.
- Cookie tanpa `Secure` saat diakses lewat HTTP biasa: panduan HTTPS tetap wajib sebelum dipakai harian.
- Batas percobaan disimpan di memori proses, hilang saat restart (cukup untuk satu instalasi).
