# 1. Memasang HaiChat

HaiChat berjalan di server milik Anda sendiri. Yang dibutuhkan:

- server Linux (VPS) dengan Docker, minimal 1 GB RAM; atau panel hosting yang bisa menjalankan image Docker
  (Coolify, EasyPanel, dan sejenisnya);
- nomor WhatsApp khusus untuk toko (bukan nomor pribadi atau nomor utama usaha, lihat [risiko](#risiko-whatsapp));
- akun di penyedia model AI beserta API key-nya, atau model lokal (Ollama, LM Studio).

## Dengan Docker

```bash
docker run -d --name haichat --restart unless-stopped \
  -p 3000:3000 -v haichat-data:/data \
  ghcr.io/arshaka-ibrahim/haichat:latest
```

Buka `http://IP-SERVER:3000` di browser. Semua data tersimpan di volume `haichat-data`, jadi tidak hilang saat image
diperbarui. Opsi `--restart unless-stopped` penting: HaiChat menyala lagi sendiri setelah server reboot atau setelah
pemulihan backup.

## Kode setup

Halaman pertama meminta **kode setup** (format `XXXX-XXXX`). Kode ini ada di log server, supaya orang lain yang
kebetulan membuka alamat server lebih dulu tidak bisa mengambil alih:

```bash
docker logs haichat
```

Di panel hosting, kode terlihat di menu log aplikasi. Kode baru dibuat setiap server dinyalakan ulang dan tidak
berlaku lagi setelah akun pemilik dibuat.

## HTTPS dan domain

Panel HaiChat berisi data pelanggan dan API key. Bila dibuka lewat internet, pasang domain dengan HTTPS (mis. lewat
Caddy, Nginx Proxy Manager, atau fitur domain di panel hosting). Bila HaiChat berada di balik proxy, jalankan dengan
`-e TRUST_PROXY=1` supaya batas percobaan login membaca alamat IP pengunjung yang benar.

## Risiko WhatsApp

HaiChat terhubung ke WhatsApp lewat **Baileys**, library tidak resmi. WhatsApp tidak mendukung cara ini dan **nomor
bisa diblokir**. Untuk memperkecil risiko:

- pakai nomor khusus;
- jangan mengirim pesan massal (HaiChat memang tidak punya fitur broadcast, hanya membalas chat yang masuk);
- biarkan jeda mengetik yang dibuat HaiChat, jangan dimatikan.
