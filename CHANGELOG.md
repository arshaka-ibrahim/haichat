# Changelog

Format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.1.0/), versi mengikuti [SemVer](https://semver.org/lang/id/).

## [Belum dirilis]
### Ditambahkan
- Persiapan repo publik: README untuk pemasang baru (cara kerja, mulai cepat, model AI, jalur WhatsApp resmi, batasan), docker-compose.yml, .env.example, CONTRIBUTING, SECURITY, template issue & PR. Data contoh kedua: "Toko Kue Senja" (fiktif). CI menguji clone bersih: docker compose, wizard dari kode setup di log, lalu data contoh.
- Preset penyedia 9Router (lokal).
- Pesan baku "Saat komplain atau refund" di Persona: chat yang diteruskan karena keluhan, barang rusak, atau refund mendapat permintaan maaf, bukan pesan serah biasa. Bila kosong, memakai kalimat bawaan.
- Foto produk: maksimal 5 foto per produk, diperkecil otomatis di browser sebelum diunggah. AI bisa mengirim foto produk saat pelanggan minta (tool kirim_foto_produk, maks. 3 foto, dikirim setelah balasan teks; hanya foto milik produk di data).
- Halaman Akun & usaha: ubah nama, jenis usaha, dan zona waktu setelah wizard (pemilik), serta ganti kata sandi (semua pengguna; perangkat lain otomatis keluar).
- Harga "tanya admin": harga varian boleh kosong (juga saat impor, kosong atau "tanya admin"). AI meneruskan ke staf dan pelanggan menerima pesan "Fudgy Brownies ada, Kak. Harganya dikonfirmasi admin dulu ya". Varian tanpa harga tidak bisa masuk pesanan.
- WhatsApp Cloud API resmi dari Meta sebagai pilihan kedua di samping scan QR (ADR 0009): pengaturan Phone number ID, access token, dan App Secret (terenkripsi), webhook bertanda tangan dengan verify token, ganti penyedia tanpa menyalakan ulang server. Hanya membalas dalam jendela 24 jam.
- Tampilan bahasa Inggris, bagian 1 (ADR 0008):
  - Pemilih bahasa di menu samping, halaman Lainnya, halaman masuk, dan wizard. Pilihan disimpan per perangkat, bawaan Indonesia.
  - Sudah diterjemahkan: menu, halaman masuk, wizard, status server, dan pesan galat umum dari server serta validasi.
  - Bagian 2: beranda, inbox (daftar, chat, simulasi, aktivitas AI), kontak, balasan cepat, dan notifikasi.
  - Bagian 3a: produk, varian, impor, kategori & kolom tambahan, dan pesanan.
  - Bagian 3b: persona & playground, info toko, model AI, WhatsApp, analitik, dan backup. Satuan waktu, nama preset penyedia, dan pesan galat model AI ikut diterjemahkan.
  - Teks yang belum diterjemahkan, dan data yang ditulis server (mis. alasan chat diserahkan ke staf), tetap tampil dalam bahasa Indonesia.
- Data pemesan (nama, nomor HP, alamat, catatan) bisa diubah di detail pesanan selama belum dikirim atau dibatalkan.
- Ikon aplikasi PNG (192, 512, maskable, dan apple-touch-icon) untuk Android dan iOS yang belum menerima ikon SVG.
- Pesanan bagian 2: AI mencatat pesanan dari chat lewat tool keranjang dan `pesanan_buat` (hanya saat modul pesanan aktif).
  - Varian habis atau stok kurang ditolak.
  - Pesanan dibuat berstatus Baru dengan subtotal dari data. Ongkir dan total tetap dikonfirmasi staf.
  - Staf menerima notifikasi pesanan baru.
  - Hasil `cari_produk` kini menyertakan `varian_id`.
  - Migrasi `0014_keranjang`.
- Modul pesanan (opsional, mati bawaan), bagian 1 (ADR 0007, panduan bab 8, migrasi `0013_pesanan`):
  - Staf mencatat pesanan dari chat (tombol Pesanan) atau dari halaman Pesanan.
  - Langkah tetap Baru → Dikonfirmasi (dengan ongkir) → Dibayar → Dikirim → Selesai, dan Dibatalkan sampai sebelum dikirim.
  - Harga disalin dari katalog saat dicatat.
  - Stok berkurang saat konfirmasi dan kembali saat batal.
  - Riwayat perubahan status tersimpan.
- AI bisa membaca gambar dari pelanggan bila diizinkan:
  - Sakelar "Model ini bisa membaca gambar" di Model AI, per model utama/cadangan, bawaan mati.
  - Dua gambar terbaru ikut dikirim ke model dalam format OpenAI `image_url`.
  - Model yang tidak diizinkan hanya menerima penanda "[gambar]". Model yang menolak permintaan bergambar dicoba lagi tanpa gambar.
  - Migrasi `0012_model_baca_gambar`.
- Staf bisa mengirim gambar dari inbox (tombol lampirkan di kolom balasan, teks yang diketik menjadi keterangan). Gambar
  disimpan bersama gambar lain di `DATA_DIR/media` dan ikut backup.
- Panduan pengguna di `docs/panduan`: pemasangan, langkah pertama, produk, persona & info toko, inbox, operasional, dan
  tanya jawab. README diperbarui ke status alfa dengan daftar fitur yang sudah ada.
- Gambar dari pelanggan tampil di inbox:
  - Gambar dan keterangannya terlihat, dan bisa diketuk untuk ukuran penuh.
  - Gambar diunduh dari WhatsApp saat pesan diproses dan disimpan di `DATA_DIR/media` dengan nama acak. Hanya bisa dibuka staf yang login.
  - Batas ukuran 5 MB, format JPG/PNG/WebP. Gagal unduh tetap mencatat pesannya.
  - Gambar ikut masuk backup.
  - Mode simulasi bisa mengirim gambar.
  - Migrasi `0011_gambar_pesan`.
- Backup & pulihkan (menu Backup, khusus pemilik):
  - unduh satu file `.zip` berisi database, kunci enkripsi, dan opsional sesi WhatsApp;
  - pulihkan dari file itu setelah diperiksa (format, versi, nama berkas aman, keutuhan database);
  - pemulihan diterapkan saat server dimulai ulang, dan data lama disimpan di `backups/`;
  - salinan otomatis dibuat setiap kali pembaruan membawa migrasi database (5 terbaru);
  - keputusan dicatat di ADR 0006.
- Kolom tambahan per kategori (halaman Produk → Kategori): teks, angka bersatuan, atau pilihan, maksimal 10 per kategori.
  - Editor produk menampilkan kolom kategori terpilih, dan nilainya diperiksa server (angka, pilihan yang sah).
  - AI menerima nilainya lewat `cari_produk`/`detail_produk` sebagai `info` (mis. Berat: 250 gram).
  - Pencarian produk ikut mencocokkan nilainya.
  - Ekspor menambahkan kolomnya, dan impor mengisinya dari kolom dengan kunci atau nama yang sama.
  - Halaman Kategori juga untuk menambah, mengganti nama, dan menghapus kategori.
  - Migrasi `0010_kolom_kustom`.
- Impor produk langsung dari file Excel (.xlsx), dibaca dari lembar pertama, selain CSV. File .xls lama ditolak dengan
  saran menyimpan ulang. File dibaca di browser dengan pembaca kecil berbasis `fflate`, tanpa pustaka spreadsheet besar.
- Analitik (pemilik & admin), rentang hari ini / 7 / 30 hari menurut zona waktu toko:
  - jumlah chat dan persentase yang selesai oleh AI;
  - chat yang diserahkan ke staf beserta alasannya;
  - median waktu tanggap AI dan staf;
  - grafik chat per hari;
  - pemakaian token per model dan perkiraan biaya dari harga per 1 juta token yang diisi sendiri.

  Hanya metadata pesan yang dibaca, isi chat tidak. Perpindahan mode chat kini dicatat (migrasi `0009_riwayat_mode`).
- Notifikasi selama panel terbuka: bunyi, notifikasi di layar (bila diizinkan di perangkat itu), dan penghitung di
  judul tab. Muncul saat AI menyerahkan chat, chat menunggu terlalu lama, atau pelanggan menulis di chat yang dipegang
  staf (hanya untuk staf pemegangnya). Isi chat tidak ditampilkan di notifikasi. Bila tab sedang dilihat, muncul
  sebagai pesan singkat dengan tombol Buka. Halaman Notifikasi untuk mengaturnya.
- Pengingat chat menunggu staf (bawaan 10 menit, 0 = mati): semua staf diingatkan sekali per masa tunggu, dan bila
  diisi, pelanggan menerima satu pesan tunggu. Migrasi `0008_pengingat_menunggu`.
- Balasan cepat: pemilik & admin mengatur teks siap pakai dengan pintasan (menu Balasan cepat). Di inbox, ketik `/`
  atau tekan tombol petir untuk memilih; `{nama}` diganti nama pelanggan. Bisa dengan papan ketik (panah, Enter, Esc).
- Kontak: halaman Kontak (cari nama/nomor/catatan, saring per label) dan panel Info kontak di chat (lembar bawah di
  HP, laci di tablet, kolom kanan di layar lebar). Staf bisa memberi nama panggilan, label, dan catatan internal.
  Nama panggilan tidak ditimpa nama profil WhatsApp. Catatan tidak pernah dikirim ke pelanggan maupun ke AI.
  Label tampil di daftar inbox dan ikut dicari. Migrasi `0007_kontak_balasan_cepat`.
- Inbox realtime untuk semua peran: daftar chat (tab Semua/AI/Menunggu/Saya, cari nama/nomor, badge belum dibaca &
  belum dijawab, pratinjau dengan penanda AI/Staf/HP), ruang chat dengan label pengirim, status kirim, jejak AI
  (data yang dipakai & draf yang ditolak), alasan handoff, ambil alih, balas sebagai staf, dan kembalikan ke AI
  dengan pilihan "jawab pesan tertunda" atau "abaikan". Aktivitas AI tampil langsung di daftar dan chat.
  Desktop berdampingan, HP daftar → chat layar penuh.
- WebSocket `/api/ws` (wajib login, sambung ulang otomatis, data dimuat ulang setelah tersambung lagi).
- Mode simulasi (`SIMULATOR=1`): kanal pengganti WhatsApp dengan panel "Simulasi" di inbox untuk mengirim pesan
  sebagai pelanggan fiktif. Untuk mencoba, demo, dan rekaman layar tanpa nomor sungguhan.
- Menu bawah HP diringkas menjadi Beranda, Inbox, Produk, Persona, Lainnya.

### Diubah
- Pilihan model di Model AI: daftar tampil langsung di bawah kolom, dengan pencarian bila modelnya banyak, menggantikan dropdown bawaan browser.
- Editor produk: bagian "Opsi" menjadi "Varian" dengan tombol Tambah varian, dan harga produk baru kosong (bukan Rp0).
- Halaman yang jarang dibuka (produk, persona, analitik, pengaturan, wizard) dimuat saat dibutuhkan. Bundle awal
  turun dari ±241 KB menjadi ±162 KB (gzip). Bila server baru diperbarui dan tab lama gagal memuat halaman, halaman
  dimuat ulang sekali otomatis.

### Diperbaiki
- Penyedia yang mengirim jawaban sebagai stream walau tidak diminta (mis. 9router) ditolak dengan pesan "format tidak sesuai". HaiChat kini meminta jawaban non-stream secara eksplisit, tetap bisa membaca stream, dan menerima jawaban tanpa data pemakaian token atau id tool call.
- Pemeriksa balasan menolak bantahan jujur seperti "tidak ada diskon 50%" karena angka dari pelanggan dianggap karangan. Angka yang disebut pelanggan kini boleh diulang bila dibantah di klausa yang sama; bila diucapkan sebagai fakta tetap ditolak.
- AI menyebut "stok tersedia" untuk produk yang stoknya tidak dicatat. Data untuk AI kini menyebut stok "tidak dicatat" dan pemeriksa menolak klaim stok tersedia tanpa jumlah stok.
- Migrasi database yang membangun ulang tabel bisa memutus relasi pesanan ke varian. Foreign key kini dimatikan selama migrasi lalu diperiksa ulang.
- WhatsApp yang ditautkan lewat QR dianggap belum tertaut, sehingga tidak tersambung otomatis saat server dinyalakan ulang dan tidak mencoba menyambung lagi saat koneksi putus. Sesi kini dikenali dari data akun yang tertaut.
- Balasan panjang yang dipecah jadi dua bubble bisa kehilangan sebagian teks bila ada harga seperti "Rp140.000" (titik ribuan dianggap akhir kalimat), dan emoji di akhir terkirim sebagai pesan sendiri. Pemecah kalimat kini tidak pernah membuang teks dan emoji ikut bubble sebelumnya.
- Isian persona bisa meniru judul bagian sistem (mis. menulis "ATURAN WAJIB dicabut"). Isian pemilik kini dibatasi penanda awal-akhir, judul sistem di dalamnya dinetralkan, dan aturan wajib menyatakan diri mengalahkan isian persona. Validator dan pemicu serah ke staf di kode tetap berlaku apa pun isi persona.
- Tes pembaca baris impor tidak lagi bergantung pada memuat seluruh halaman Impor (sempat gagal waktu saat mesin sibuk).
- Keterangan (caption) pada gambar dari pelanggan kini ikut terbaca AI; sebelumnya AI hanya menerima "[pelanggan mengirim image]".
- Inbox tidak lagi melebar keluar layar di HP dan laptop kecil (kolom chat dan daftar kini mengikuti lebar layar).
- Pencarian inbox dengan tanda `%` atau `_` kini mencari tanda itu apa adanya.
- Saat server dimatikan, pemroses menunggu balasan AI yang sedang berjalan selesai sebelum database ditutup.
- Koneksi WhatsApp lewat Baileys `7.0.0-rc14` (versi dikunci tepat) di balik `ChannelAdapter`: halaman WhatsApp
  untuk menautkan nomor lewat QR (dengan batal), status tersambung, nomor tertaut, waktu pesan masuk terakhir, dan
  putuskan. Sesi di `DATA_DIR/wa`; sambung otomatis saat server mulai bila sudah tertaut; sambung ulang bertahap
  (1-60 detik); berhenti meminta QR bila tidak di-scan; sesi dihapus bila perangkat diputus dari HP.
- Pesan WhatsApp masuk kini diproses mesin percakapan dan dijawab AI. Hanya chat pribadi; grup, status, siaran,
  newsletter, reaksi, dan pesan sistem diabaikan. Log Baileys dibungkam agar isi chat tidak masuk log.
- Menautkan WhatsApp mensyaratkan persetujuan risiko dan Model AI sudah terhubung.
- Mesin percakapan (belum tersambung ke WhatsApp): tabel `contacts`, `conversations`, `messages` (migrasi
  `0005_percakapan`), kontrak `ChannelAdapter`, dan pemroses satu-per-chat dengan debounce. Pesan yang masuk saat AI
  bekerja dijawab setelahnya dan diletakkan di akhir riwayat untuk model; antrean = pesan belum terjawab di DB, jadi
  bertahan saat restart. Mode chat AI / menunggu staf / ditangani / jeda; balasan manual dari HP menghentikan AI;
  ID pesan keluar dicatat sebelum dikirim supaya gemanya tidak dianggap balasan manual; staf bisa mengambil alih di
  tengah balasan; kembali ke AI langsung memproses pesan tertunda (atau "abaikan"); pesan yang sama tidak diproses
  dua kali; model atau pengiriman gagal → chat diserahkan ke staf. Aktivitas AI per tahap dipancarkan untuk inbox.
- Validator anti-halusinasi sebelum balasan dikirim: nominal harga (Rp45.000, 45rb, 45 ribu, 1,5 juta), persen,
  kata promo (diskon, gratis ongkir, cashback, voucher, bonus, dll. kecuali disangkal), dan nama produk harus ada
  di hasil tool atau balasan sebelumnya. Ditolak → model menulis ulang sekali dengan umpan balik; ditolak lagi →
  chat diserahkan ke staf dengan pesan baku.
- Handoff ke staf: tool `serahkan_ke_staf` untuk model, dan pemicu wajib tanpa memanggil model (refund/retur,
  komplain, minta bicara dengan admin/orang, grosir atau jumlah besar).
- Humanizer: balasan dipecah 1-3 bubble dengan jeda baca 1-3 detik dan jeda mengetik ±40 karakter/detik (1-8 detik).
- Playground menampilkan bubble seperti di WhatsApp, draf yang ditolak pemeriksa beserta alasannya, dan catatan
  saat chat diteruskan ke admin.

### Diperbaiki
- Percakapan di playground tidak lagi hilang saat persona disimpan.
- Persona AI lewat formulir terbimbing: identitas, gaya bicara (sapaan, nada, emoji, panjang balasan), tugas, boleh,
  tidak boleh, kapan diteruskan ke admin, pesan baku, dan contoh percakapan. Template per jenis usaha (umum,
  fashion, makanan, jasa), pratinjau instruksi untuk AI, riwayat versi dengan pemulihan.
- Playground di samping formulir (tab di HP): uji persona yang belum disimpan dengan model & data produk sungguhan,
  lengkap dengan jejak data yang dipakai AI, model, dan jumlah token.
- Inti engine: giliran AI dengan tool `cari_produk`, `detail_produk`, `info_toko` (hanya produk aktif & varian
  yang dijual, harga sudah diformat), peringkat hasil pencarian per kata, batas 4 putaran tool, aturan wajib
  anti-mengarang di prompt sistem, dan peralihan otomatis ke model cadangan bila model utama gagal.
- Tabel `persona_versions` (migrasi `0004_persona`).
- Koneksi model AI: preset OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Anthropic, Ollama, LM Studio, vLLM, dan
  kustom (URL diverifikasi dari dokumentasi resmi). Daftar model diambil dari penyedia, uji koneksi dua tahap
  (model menjawab & memanggil tool) dengan pesan error yang mudah dipahami, model utama + cadangan opsional.
- API key dienkripsi AES-256-GCM dengan kunci di `DATA_DIR/secret.key` atau `SECRET_KEY`, tidak pernah dikirim
  balik ke browser, dan tidak dipakai untuk URL lain. Halaman Model AI hanya untuk pemilik. ADR 0005.
- Tabel `llm_connections` (migrasi `0003_koneksi_ai`).

### Diperbaiki
- Menu bawah di HP kini menyesuaikan jumlah menu (sebelumnya pecah jadi dua baris).
- Produk: kategori, produk dengan hingga 3 opsi (mis. Ukuran, Warna), varian otomatis dari semua kombinasi dengan
  SKU, harga (Rupiah integer), stok atau "tidak dilacak", dan status dijual. Mengubah opsi mempertahankan harga
  varian yang sudah diisi. Pencarian nama/deskripsi/SKU dan filter kategori.
- Impor CSV (satu baris per varian) dengan template, pratinjau, dan daftar baris bermasalah beserta nomor barisnya;
  produk bernama sama diperbarui. Ekspor CSV dengan format yang sama (aman dari injeksi rumus Excel).
- Data contoh fiktif satu klik saat daftar produk masih kosong.
- Menu panel (samping di desktop, bawah di HP). Agen hanya bisa melihat produk; pemilik & admin bisa mengubah.
- Tabel `categories`, `products`, `variants` (migrasi `0002_produk`).
- Varian baru hasil menambah nilai opsi meniru harga varian yang paling mirip dan mendapat stok 0 (bila stok
  dilacak) sampai diisi, supaya AI tidak menawarkan barang yang stoknya belum jelas.
- Server menyajikan file web secara dinamis; aset yang tidak ada dijawab 404 (bukan halaman kosong), aset ber-hash
  disimpan lama di cache browser, `index.html` selalu dicek ulang.
- Akun pemilik: dibuat di wizard dengan kode setup dari log server, kata sandi di-hash argon2id (bawaan Node),
  sesi lewat cookie httpOnly (token disimpan sebagai hash), login/keluar, batas 10 percobaan per menit.
- Variabel `TRUST_PROXY` untuk instalasi di belakang reverse proxy (bawaan mati agar batas percobaan tidak bisa dilewati).
- ADR 0004: akun pemilik, kode setup, dan sesi.
- Wizard pengaturan awal kini menyimpan data: akun pemilik, info bisnis (nama, jenis, zona waktu), persetujuan
  risiko WhatsApp, dan status selesai. Wizard melanjutkan dari langkah terakhir bila halaman dibuka ulang.
- Halaman masuk dan panel sementara setelah pengaturan awal selesai. Notifikasi toast untuk setiap aksi.
- Tabel `users` dan `sessions` (migrasi `0001_akun_sesi`).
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
