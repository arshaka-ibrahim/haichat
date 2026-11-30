# Kebijakan keamanan

HaiChat menyimpan percakapan pelanggan, API key model AI, dan akses WhatsApp sebuah usaha. Laporan celah keamanan
sangat kami hargai.

## Cara melapor

**Jangan buka issue publik.** Laporkan secara privat lewat GitHub: tab **Security** → **Report a vulnerability**
di repositori ini.

Sertakan:

- versi atau commit HaiChat yang Anda uji;
- langkah untuk mereproduksi, dan dampaknya (data apa yang bisa dibaca, diubah, atau dikirim);
- usulan perbaikan, bila ada.

Kami berusaha membalas dalam 7 hari dan mengabari perkembangan perbaikannya. Mohon beri waktu sampai perbaikan
dirilis sebelum mempublikasikan temuan.

## Cakupan

Termasuk: server dan API, tampilan web, adapter WhatsApp (termasuk webhook Cloud API), penyimpanan rahasia, backup &
pemulihan, image Docker resmi.

Di luar cakupan: risiko pemblokiran nomor saat memakai jalur WhatsApp tidak resmi (sudah diketahui dan dijelaskan di
README), celah pada penyedia model AI atau layanan Meta, dan serangan yang butuh akses penuh ke server pemasang.

## Versi yang didukung

HaiChat masih alfa; perbaikan keamanan hanya dirilis untuk versi terbaru di cabang `main` dan image `latest`.
