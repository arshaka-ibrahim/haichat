# 2. Langkah pertama

## Wizard

Wizard muncul saat HaiChat pertama dibuka:

1. **Akun pemilik**: kode setup, nama, email, dan kata sandi (minimal 12 karakter).
2. **Info bisnis**: nama usaha, jenis usaha, dan zona waktu (WIB, WITA, atau WIT).
3. **Model AI**: penjelasan singkat; koneksinya diatur di menu Model AI setelah wizard.
4. **WhatsApp**: baca dan setujui penjelasan risiko. Nomor ditautkan di menu WhatsApp setelah wizard.

Wizard bisa ditutup kapan saja; saat dibuka lagi, wizard melanjutkan dari langkah terakhir.

## Model AI

Menu **Model AI** (khusus pemilik).

1. Pilih penyedia: OpenAI, Google Gemini, OpenRouter, Groq, DeepSeek, Anthropic, Ollama, LM Studio, vLLM, atau
   Kustom untuk layanan lain yang kompatibel dengan OpenAI.
2. Tempel API key. Tautan "Buat key di …" membawa ke halaman penyedia.
3. Tekan **Muat daftar** lalu pilih modelnya, atau ketik nama model.
4. Tekan **Uji koneksi**. HaiChat memeriksa dua hal: model bisa menjawab, dan model bisa memanggil fungsi (tool).
   Yang kedua wajib, karena AI mengambil harga dan stok lewat tool. Model yang gagal tahap ini tidak cocok.
5. Centang **Model ini bisa membaca gambar** hanya bila modelnya mendukung gambar (mis. model "vision" atau
   multimodal). Gambar dari pelanggan lalu ikut dikirim ke model.
6. Simpan. Boleh juga mengisi **model cadangan** yang dipakai saat model utama gagal.

API key disimpan terenkripsi dan tidak pernah ditampilkan lagi; yang terlihat hanya 4 karakter terakhir.

**Biaya.** Tagihan model AI dibayar langsung ke penyedia, bukan ke HaiChat. Pantau pemakaian token di menu
**Analitik** dan pasang batas belanja di dasbor penyedia.

## Menautkan WhatsApp

Menu **WhatsApp** (khusus pemilik). Hubungkan Model AI lebih dulu; tanpa model AI setiap pelanggan hanya akan menerima
pesan "diteruskan ke admin", jadi HaiChat menolak menautkan nomor.

1. Tekan **Tautkan nomor**. Kode QR muncul.
2. Di HP nomor toko: WhatsApp → Perangkat tertaut → Tautkan perangkat → scan kode QR.
3. Status berubah menjadi **Tersambung** dan nomornya tampil.

Kode QR yang tidak di-scan akan berhenti diminta setelah beberapa menit; tekan Tautkan nomor lagi bila perlu. Sesi tersimpan,
jadi setelah server mulai ulang HaiChat tersambung sendiri. Bila perangkat diputus dari HP, sesi dihapus dan nomor
perlu ditautkan ulang.

Halaman ini juga menampilkan waktu **pesan pelanggan terakhir**. Status "tersambung" belum tentu berarti pesan
benar-benar masuk; bila waktunya sudah lama padahal pelanggan mengaku sudah chat, tekan **Putuskan** lalu tautkan ulang.

## Mencoba tanpa WhatsApp

Untuk mencoba atau merekam demo, jalankan HaiChat dengan `-e SIMULATOR=1`. Inbox mendapat tombol **Simulasi** untuk
mengirim pesan (dan gambar) sebagai pelanggan fiktif. Balasan tidak dikirim ke mana pun.
