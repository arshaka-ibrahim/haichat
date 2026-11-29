# ADR 0008: Terjemahan tampilan dengan fungsi t() sendiri, teks Indonesia sebagai kunci

- Status: diterima
- Tanggal: 2026-11-29

## Konteks
HaiChat ditujukan untuk usaha di Indonesia, tetapi akan menjadi repo publik dan perlu tampilan bahasa Inggris. Teks
tampilan tersebar di sekitar 40 komponen, pesan galat datang dari server dan dari skema zod bersama, dan tidak
mungkin diterjemahkan sekaligus.

## Keputusan
- Fungsi `t(teks, nilai?)` sendiri di `apps/web/src/i18n`, tanpa pustaka (react-i18next dan sejenisnya membawa
  dependensi dan konfigurasi yang tidak diperlukan untuk dua bahasa).
- **Kunci = teks Indonesia persis.** Teks yang belum diterjemahkan tampil dalam bahasa Indonesia, jadi terjemahan bisa
  dilengkapi per halaman tanpa merusak tampilan. Penanda `{nama}` untuk nilai yang berubah.
- Bahasa dipilih per perangkat (localStorage), bawaan Indonesia. Mengganti bahasa memuat ulang halaman supaya semua
  teks ikut berganti tanpa perlu hook di setiap komponen. Atribut `lang` halaman ikut diganti.
- Pesan dari server dan validasi zod tetap ditulis dalam bahasa Indonesia di kode bersama, lalu diterjemahkan di
  tampilan (`errorMessage`, `FormField`, `SaveBar`) bila kalimatnya ada di kamus.
- Tes memastikan setiap `t('…')` di kode punya terjemahan dan penanda `{…}` di terjemahan sama dengan aslinya.
- Teks untuk AI (prompt sistem, template persona) tidak diterjemahkan: itu bahasa percakapan dengan pelanggan, bukan
  bahasa tampilan panel.

## Akibat
- Pesan server yang memuat nilai berubah (mis. nama kategori) belum bisa diterjemahkan lewat kamus; tetap tampil dalam
  bahasa Indonesia sampai server mengirim kode pesan.
- Mengubah teks Indonesia berarti mengubah kuncinya; tes terjemahan akan menunjukkan kunci yang perlu diperbarui.
