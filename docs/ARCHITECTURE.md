# Arsitektur HaiChat

> v0.1 (2026-11-28), Fase 0. Keputusan: `adr/0001`-`0003`.

## 1. Tujuan & batasan
- CS AI WhatsApp yang **natural, ramah, berorientasi closing, dan tidak mengarang**, untuk satu usaha per instalasi.
- Dipasang sendiri oleh orang awam: satu image Docker, semua pengaturan lewat web (wizard), bukan file konfigurasi.
- Pengguna membawa model AI sendiri (URL + key). Data tetap di server pengguna, tanpa telemetri.
- Di luar v1: broadcast (pemicu blokir), multi-nomor, WhatsApp Cloud API (adapter disiapkan), pembayaran.

## 2. Komponen
```
[Browser / PWA]  ⇄ HTTPS + WebSocket ⇄  [satu proses Node]
                                          ├─ API (Fastify) + file statis frontend
                                          ├─ Realtime hub: event pesan, mode chat, aktivitas AI, status sesi
                                          ├─ ChannelAdapter → Baileys (kunci sesi di /data/wa)
                                          ├─ Pemroses percakapan (antrean di DB, satu per chat, debounce)
                                          │    └─ Engine: konteks → LLM ↔ tool → validator → humanizer → kirim
                                          ├─ LlmClient (OpenAI-compatible, preset penyedia)
                                          └─ SQLite /data/app.db  (+ /data/media, /data/backup)
```

### 2.1 Kontrak channel
`ChannelAdapter`: `markRead(chat)`, `setTyping(chat, on)`, `sendText(chat, text)`, `sendMedia(chat, media)`, `status()`.
Pesan masuk dinormalkan: `{messageId, chatId, from, type: text|image|location|…, text, media, lat, lng, fromMe, ts}`.
`fromMe` yang **tidak** dikirim sistem = ada orang membalas langsung dari HP → AI berhenti di chat itu (mode `JEDA`).
ID pesan yang dikirim sistem dicatat **sebelum/atomik dengan** pengiriman supaya gemanya tidak salah dianggap balasan manual.

## 3. Percakapan & handoff

### 3.1 Mode chat (eksplisit, setiap perpindahan dicatat)
| Mode | Siapa membalas | Masuk dari |
|---|---|---|
| `AI` | AI | bawaan; staf mengembalikan |
| `MENUNGGU_STAF` | tidak ada (pesan tunggu sudah dikirim) | AI menyerahkan / pemicu wajib |
| `DITANGANI` | satu staf (chat dikunci untuk staf itu) | staf mengambil alih |
| `JEDA` | manusia dari HP | balasan manual terdeteksi |

### 3.2 Pemroses percakapan (mencegah balasan hilang)
- Pesan pelanggan masuk → simpan → tandai chat "perlu diproses" → debounce 3-5 dtk.
- **Satu pemroses aktif per chat.** Pesan baru saat AI bekerja tidak membuat job yang bisa gagal; setelah AI selesai, pemroses
  **mengecek ulang pesan yang belum terjawab** dan memprosesnya lagi bila ada.
- **Kembali ke AI** → pesan pelanggan yang belum terjawab langsung diproses (staf bisa memilih "abaikan").
- Antrean tersimpan di DB: setelah restart, chat yang "perlu diproses" dilanjutkan.
- `MENUNGGU_STAF` > X menit → notifikasi ulang ke staf + pesan tunggu ke pelanggan (opsional kembali ke AI).

### 3.3 Aktivitas AI realtime
Engine memancarkan event per tahap: `membaca` → `memanggil_tool(nama, ringkasan)` → `menulis` → `mengirim(i/n)` → `selesai`
atau `gagal(alasan) → diserahkan`. Inbox menampilkannya di chat & daftar chat. Setiap balasan AI menyimpan **jejak**
(tool, data yang dipakai, alasan handoff) yang bisa dibuka staf.

### 3.4 Engine (grounding)
LLM hanya memahami maksud, memanggil tool, dan merangkai kalimat; suhu rendah.
| Tool | Isi |
|---|---|
| `cari_produk(kata, filter?)` | produk + varian + harga + stok + kolom kustom |
| `detail_produk(id)` | detail satu produk |
| `info_bisnis(topik)` | alamat, jam buka, pembayaran, pengiriman |
| `cari_faq(pertanyaan)` | FAQ dari pengguna |
| `keranjang_*`, `konfirmasi_pesanan` | modul pesanan (opsional), dijaga state machine |
| `serahkan_ke_staf(alasan)` | pindah ke `MENUNGGU_STAF` |
**Validator** sebelum kirim: harga & nama produk di balasan harus ada di hasil tool percakapan itu. Gagal → tulis ulang 1×, lalu serahkan.
**Pemicu handoff wajib** (bisa diatur): komplain, refund, minta bicara dengan orang, AI gagal paham 2×, pesanan grosir, di luar data.
**Humanizer**: jeda baca acak, mengetik ±40 karakter/dtk (maks ±8 dtk), balasan dipecah 1-3 bubble. Semua angka bisa diatur.

## 4. Fitur

### 4.1 Produk dinamis
Kategori → Produk (nama, deskripsi, foto, status) → Opsi (mis. Ukuran S/M/L, Warna) → **Varian otomatis** (SKU, harga, stok atau
"tidak lacak stok", status). Kolom kustom per kategori (teks/angka/pilihan/ya-tidak). Tabel ala spreadsheet (edit sel, tempel dari
Excel, ubah massal, filter), impor/ekspor XLSX/CSV dengan template + pratinjau + baris bermasalah disorot. HP: kartu + edit cepat.

### 4.2 Koneksi model AI
Klien OpenAI-compatible + preset (OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Anthropic, Ollama/LM Studio, vLLM, kustom; URL tiap
preset diverifikasi saat implementasi). Tes koneksi + uji tool-calling, model cadangan, penghitung token & perkiraan biaya. Key dienkripsi.

### 4.3 Persona (formulir terbimbing)
Identitas (nama AI, peran, nama & deskripsi bisnis) · gaya bicara (sapaan, formal/santai, emoji, panjang balasan) · tugas · boleh ·
tidak boleh (bawaan aman + tambahan) · kapan serahkan ke staf · pesan baku (sambutan, diserahkan, di luar jam) · contoh percakapan.
Setiap kolom punya penjelasan + contoh isi. Template per jenis usaha. Pratinjau prompt, riwayat versi, **playground** di sebelahnya.

### 4.4 Inbox
Mirip WhatsApp. Desktop 3 panel (daftar · chat · konteks pelanggan); HP: daftar → chat layar penuh, konteks di bottom sheet.
Status AI realtime, jejak AI, centang status pesan + kirim ulang, tab Semua/AI/Menunggu/Saya, cari, badge belum dibaca,
balasan cepat "/", catatan internal, draf saran AI, kirim kartu produk, ambil alih / kembalikan ke AI.

### 4.5 Lainnya
Wizard pertama kali · info bisnis & FAQ · jam kerja & pesan di luar jam · modul pesanan sederhana (opsional) · multi admin & peran
(pemilik/admin/agen) + audit log · kesehatan sesi WhatsApp (QR, sambung ulang, alert) · batas laju & panduan anti-blokir · kontak/CRM
ringan · analitik (chat, % selesai oleh AI, alasan handoff, waktu tanggap, biaya token) · backup/pulihkan & ekspor · retensi & hapus data
pelanggan · keamanan (argon2, 2FA opsional, batas login, rahasia terenkripsi) · pembaruan aman (backup sebelum migrasi) ·
media (gambar; vision bila model mendukung) · set uji perilaku AI (kasus jebakan) · notifikasi push PWA & Telegram.

## 5. Data (garis besar, final di Fase 1)
`users`, `settings`, `llm_providers`, `personas` (+ versi), `business_info`, `faqs`, `categories`, `category_fields`, `products`,
`product_options`, `variants`, `contacts`, `conversations` (mode, staf, perlu_diproses), `messages` (status, wa_id, jejak AI),
`jobs`, `orders`/`order_items` (opsional), `audit_logs`. Uang = integer. Lokasi pelanggan dihapus/dikaburkan setelah N hari (bisa diatur).

## 6. Instal
- VPS: `docker run -d -p 3000:3000 -v haichat-data:/data ghcr.io/arshaka-ibrahim/haichat:latest`, atau skrip satu baris
  yang memasang Docker bila belum ada (isi skrip ditampilkan di README).
- Template 1-klik untuk panel hosting (Coolify / EasyPanel / CapRover) dan PaaS dengan volume persisten (diverifikasi saat rilis).
- Laptop bisa untuk mencoba; layanan 24/7 butuh server yang selalu menyala.
- HTTPS: panduan reverse proxy (Caddy) atau fitur panel hosting.

## 7. Tahapan
| Fase | Isi | Selesai bila |
|---|---|---|
| 0 Fondasi | kerangka monorepo, CI (lint, typecheck, test), image Docker, halaman wizard kosong | `docker run` menampilkan wizard |
| 1 MVP | akun + wizard, produk (tabel + varian + impor), koneksi AI + tes, persona + playground, Baileys + QR, engine + validator, inbox realtime + handoff + aktivitas AI, tampilan HP | chat WhatsApp nyata dijawab dari data produk; handoff bolak-balik tanpa pesan terlewat |
| 2 Operasional | info bisnis + FAQ, jam kerja, notifikasi, balasan cepat, kontak, analitik | dipakai harian oleh satu usaha uji |
| 3 Rilis | modul pesanan, media, backup/pembaruan, bahasa Inggris, dokumentasi, repo publik | v1.0 |

## 8. Risiko
- Baileys tidak resmi: risiko blokir nomor (ADR 0002); library v7 masih RC.
- Panel admin terbuka ke internet: wajib HTTPS, password kuat, batas percobaan login.
- Biaya LLM ditanggung pengguna: harus jelas di wizard.
- Beban dukungan proyek gratis: README, FAQ, template issue, batas dukungan yang jelas.
