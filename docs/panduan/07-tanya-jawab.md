# 7. Tanya jawab

**AI menjawab "saya teruskan ke admin" terus.**
Biasanya karena datanya tidak ada. Buka jejak AI di chat itu dan lihat apa yang dicari. Lengkapi produk, info toko, atau
FAQ, lalu uji di playground. Bila tertulis "AI gagal menjawab (model tidak bisa dihubungi)", periksa Model AI: saldo,
API key, atau nama model.

**AI menyebut harga yang salah.**
AI hanya menyalin harga dari produk. Periksa harga varian di menu Produk, dan pastikan tidak ada produk lain dengan nama
mirip. Balasan yang menyebut harga di luar data produk ditolak otomatis sebelum terkirim.

**Pelanggan bilang sudah chat, tapi tidak muncul di inbox.**
Buka menu WhatsApp dan lihat waktu pesan pelanggan terakhir. Bila sudah lama, tekan Putuskan lalu tautkan ulang. Pastikan nomor toko
tidak sedang dibuka di WhatsApp Web lain yang menggeser sesi.

**Kode QR terus berganti atau berhenti.**
QR berganti tiap beberapa puluh detik; itu normal. Setelah beberapa menit tidak di-scan, HaiChat berhenti meminta QR
supaya tidak membebani. Tekan Tautkan nomor lagi saat HP sudah siap.

**Lupa kata sandi pemilik.**
Belum ada fitur reset lewat email. Pulihkan dari backup yang dibuat saat kata sandi masih diingat, atau hubungi orang
yang mengelola server.

**Mengapa harus nomor khusus?**
Koneksi WhatsApp lewat library tidak resmi. Bila nomor diblokir, nomor utama usaha Anda tetap aman.

**Apakah data saya dikirim ke HaiChat?**
Tidak. HaiChat tidak punya telemetri. Data hanya keluar dari server Anda ke penyedia model AI yang Anda pilih (isi
percakapan yang perlu dijawab) dan ke WhatsApp.

**Halaman tidak berubah setelah pembaruan.**
HaiChat dipasang sebagai aplikasi (PWA) dan menyimpan berkas di perangkat. Tutup semua tab HaiChat lalu buka lagi.
Bila halaman gagal dimuat, HaiChat memuat ulang sendiri satu kali.
