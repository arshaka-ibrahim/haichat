# HaiChat

**CS AI untuk WhatsApp, gratis dan open source.** HaiChat membalas chat pelanggan dengan AI yang menjawab dari
**data produk Anda sendiri** (bukan karangan), lalu menyerahkan chat ke staf saat perlu. Dipasang di server Anda sendiri.

> Status: **pra-alfa (Fase 0)**. Belum siap dipakai. Rencana: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Yang sedang dibangun
- Kelola produk & varian dengan mudah (tabel ala spreadsheet, impor Excel/CSV).
- Pilih model AI sendiri: cukup isi URL API dan key (OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Ollama, dan lain-lain).
- Atur persona AI lewat formulir yang jelas, lengkap dengan contoh dan uji coba langsung.
- Inbox realtime: lihat apa yang sedang dikerjakan AI, ambil alih chat, kembalikan ke AI tanpa pesan terlewat.
- Nyaman di HP (bisa dipasang sebagai aplikasi / PWA).
- Instal dengan satu perintah (satu image Docker).

## ⚠️ Penting: risiko WhatsApp
HaiChat terhubung ke WhatsApp memakai **Baileys**, library **tidak resmi**. Cara ini tidak didukung WhatsApp dan
**nomor Anda bisa diblokir**. Gunakan nomor khusus (bukan nomor utama bisnis), jangan mengirim pesan massal/broadcast,
dan pahami risikonya sebelum memakai. Dukungan WhatsApp Cloud API resmi direncanakan.

## Lisensi
[MIT](LICENSE)
