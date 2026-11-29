# 6. Notifikasi, analitik, backup, dan pembaruan

## Notifikasi

Menu **Notifikasi**.

- **Di perangkat ini**: bunyi dan notifikasi di layar. Pilihan ini berlaku per browser, jadi atur di setiap HP atau
  laptop staf. Notifikasi muncul selama HaiChat terbuka (boleh di tab lain). Isi chat tidak ditampilkan di notifikasi.
- **Pengingat chat menunggu**: bila chat yang diserahkan AI belum diambil staf setelah sekian menit (bawaan 10), semua
  staf diingatkan lagi. Bila diisi, pelanggan menerima satu **pesan tunggu**. Isi 0 untuk mematikan.

Notifikasi saat aplikasi benar-benar ditutup belum tersedia.

## Analitik

Menu **Analitik** (pemilik dan admin), untuk hari ini, 7 hari, atau 30 hari:

- jumlah chat dan persentase yang selesai oleh AI;
- jumlah dan alasan chat diserahkan ke staf. Alasan yang sering muncul biasanya tanda FAQ atau info toko perlu
  dilengkapi;
- waktu tanggap AI dan staf;
- pemakaian token dan perkiraan biaya. Isi harga per 1 juta token dari halaman harga penyedia model supaya perkiraan
  biaya muncul.

## Backup

Menu **Backup** (khusus pemilik).

- **Unduh backup** menghasilkan satu file `.zip`: data, gambar chat, dan kunci enkripsi API key. Centang "Sertakan sesi
  WhatsApp" bila ingin nomor tidak perlu ditautkan ulang setelah dipulihkan.
- Simpan file backup di tempat lain (mis. Google Drive pribadi) dan jangan dibagikan: siapa pun yang memegangnya bisa
  membuka data dan, bila sesi WhatsApp ikut, memakai nomor toko.
- **Pulihkan**: pilih file backup. HaiChat memeriksanya dulu, lalu menampilkan **Mulai ulang & pulihkan**. Server
  berhenti beberapa detik dan menyala lagi dengan data dari backup. Data sebelumnya tetap disimpan di folder `backups`.

## Pembaruan

```bash
docker pull ghcr.io/arshaka-ibrahim/haichat:latest
docker stop haichat && docker rm haichat
docker run -d --name haichat --restart unless-stopped \
  -p 3000:3000 -v haichat-data:/data \
  ghcr.io/arshaka-ibrahim/haichat:latest
```

Data di volume tetap aman. Bila versi baru mengubah struktur database, HaiChat membuat salinan otomatis lebih dulu di
folder `backups` (5 terbaru disimpan). Tetap unduh backup sebelum memperbarui.
