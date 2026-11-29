# ADR 0006: Backup satu file zip, pemulihan diterapkan saat server mulai

- Status: diterima
- Tanggal: 2026-11-29

## Konteks
Pengguna awam memasang HaiChat sendiri dan jarang tahu cara menyalin volume Docker. Data yang hilang berarti katalog,
riwayat chat, dan pengaturan hilang. Pembaruan aplikasi juga bisa membawa migrasi database yang gagal di tengah jalan.

## Keputusan
- **Backup = satu zip** yang diunduh pemilik dari panel. Isinya:
  - `manifest.json`: format, versi aplikasi, dan jumlah migrasi;
  - salinan database lewat `VACUUM INTO` (konsisten walau server sedang menulis);
  - `secret.key`;
  - sesi WhatsApp, opsional karena siapa pun yang memegangnya bisa memakai nomor itu.

  Zip dibuat dengan `fflate`, tanpa alat sistem.
- **Hanya pemilik** yang bisa mengunduh dan memulihkan, karena isinya mencakup kunci enkripsi.
- **Pemulihan tidak dilakukan saat server berjalan.** File diperiksa dulu:
  - manifest dan format;
  - versi skema tidak boleh lebih baru dari aplikasi;
  - nama berkas harus dari daftar yang diizinkan (mencegah path traversal);
  - header SQLite dan `integrity_check`.

  Setelah lolos, file disiapkan di `DATA_DIR/restore-pending/` dan diterapkan saat server mulai, sebelum database dibuka. Data lama dipindah ke `DATA_DIR/backups/sebelum-pulihkan-<waktu>/`, jadi pemulihan yang keliru bisa dibatalkan.
  - Tombol "Mulai ulang" menghentikan proses dengan SIGTERM. Docker (`--restart unless-stopped`) menyalakannya lagi.
  - Di luar Docker, server perlu dijalankan ulang oleh pengelola proses (systemd, pm2) atau manual.
- **Backup otomatis sebelum migrasi**: saat server mulai dan versi baru membawa migrasi, database disalin ke `DATA_DIR/backups/sebelum-pembaruan-<waktu>.db`. Lima terbaru disimpan.

## Akibat
- Menukar database di proses yang berjalan butuh semua komponen membuka ulang koneksi. Menerapkan saat mulai jauh lebih sederhana dan aman, dengan biaya server berhenti beberapa detik. Pesan WhatsApp selama itu tetap diterima ponsel dan diproses setelah server menyala.
- Salinan otomatis berada di disk yang sama, jadi tidak melindungi dari disk rusak. Panel menegaskan bahwa backup harus diunduh dan disimpan di tempat lain.
- Backup terjadwal ke penyimpanan luar (S3, Google Drive) belum ada, karena itu berarti data dikirim ke luar instalasi. Bila ditambah nanti, harus opsional dan diatur pemilik.
