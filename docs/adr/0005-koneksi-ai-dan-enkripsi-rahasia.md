# ADR 0005: Koneksi model AI lewat klien OpenAI-compatible, rahasia dienkripsi dengan kunci di luar database

- Status: diterima
- Tanggal: 2026-11-28

## Konteks
Pengguna membawa model AI sendiri (ARCHITECTURE §4.2). Penyedia yang umum dipakai (OpenAI, Gemini, OpenRouter, Groq,
DeepSeek, Anthropic, Ollama, LM Studio, vLLM) menyediakan API Chat Completions ala OpenAI. API key adalah rahasia
bernilai uang: bila bocor, tagihan penyedia bisa membengkak.

## Keputusan
- **Satu klien OpenAI-compatible** berbasis `fetch` bawaan Node, tanpa SDK penyedia. Engine hanya mengenal antarmuka
  `LlmClient` (`chat`, `listModels`), sehingga adapter lain bisa ditambah tanpa mengubah engine.
- **Preset** berisi URL resmi tiap penyedia (diverifikasi dari dokumentasi masing-masing). Nama model tidak
  di-hardcode karena cepat berubah; diambil dari `GET /models` penyedia atau diketik pengguna.
- **Uji koneksi dua tahap**: model menjawab, lalu model memanggil tool. Tahap tool wajib lolos karena HaiChat
  mengambil harga & stok lewat tool (aturan emas 1).
- **Model utama + cadangan** (opsional). Cadangan dipakai engine saat utama gagal (diimplementasikan bersama engine).
- **Enkripsi**: AES-256-GCM. Kunci dari variabel `SECRET_KEY`, atau file `DATA_DIR/secret.key` (dibuat otomatis,
  mode 600). API key tidak pernah dikirim balik ke browser; yang ditampilkan hanya 4 karakter terakhir.
- **Key tersimpan hanya dipakai untuk URL yang sama.** Bila URL API diganti, key harus diisi ulang, supaya key tidak
  terkirim ke alamat lain.
- Pengaturan model AI hanya untuk pemilik. Uji koneksi dibatasi 20 kali per menit.

## Alternatif yang ditolak
- **SDK resmi tiap penyedia**: menambah banyak dependensi untuk fungsi yang sama.
- **Key disimpan apa adanya di database**: file `app.db` yang tersalin (backup, kiriman untuk minta bantuan)
  langsung membocorkan key.
- **Kunci enkripsi diturunkan dari kata sandi pemilik**: server tidak bisa menjawab chat setelah restart sampai
  pemilik login, padahal layanan harus jalan 24 jam.

## Akibat
- Backup harus menyertakan `secret.key` (atau mencatat `SECRET_KEY`). Tanpa kunci itu, API key tersimpan tidak bisa
  dibuka dan harus diisi ulang; data lain tetap aman.
- Kunci dan database berada di volume yang sama: enkripsi melindungi dari bocornya file database saja, bukan dari
  akses penuh ke server. Pengguna yang butuh pemisahan bisa memakai `SECRET_KEY`.
- Server memanggil URL yang diisi pemilik, termasuk alamat jaringan lokal (memang dibutuhkan untuk Ollama).
