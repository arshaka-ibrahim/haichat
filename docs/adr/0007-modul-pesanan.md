# ADR 0007: Modul pesanan opsional dengan langkah tetap di kode

- Status: diterima (ruang lingkup awal; bisa diubah pemilik proyek)
- Tanggal: 2026-11-29

## Konteks
Usaha kecil mencatat pesanan dari chat secara manual (catatan HP, Excel). HaiChat sudah tahu produk, harga, dan stok,
jadi pencatatan bisa dibantu. Risikonya:
- AI mengarang total atau ongkir;
- pesanan iseng menahan stok;
- pelanggan menerima konfirmasi yang belum diperiksa staf.

## Keputusan
- **Opsional, mati bawaan.** Diaktifkan pemilik/admin dari halaman Pesanan. Usaha yang tidak butuh pesanan tidak
  melihat tombolnya di chat.
- **Langkah tetap di kode** (aturan emas 5): Baru → Dikonfirmasi → Dibayar → Dikirim → Selesai. Dibatalkan boleh
  sampai sebelum dikirim. Perpindahan lain ditolak server.
- **Harga disalin dari katalog saat pesanan dibuat**, bukan dari input, dan tidak berubah bila harga produk diubah
  kemudian. Hanya varian aktif dari produk aktif yang bisa dipesan.
- **Ongkir diisi staf saat konfirmasi** (boleh 0). Total baru ada setelah ongkir diisi. Belum ada perhitungan ongkir
  otomatis atau integrasi kurir.
- **Pembayaran diperiksa staf** (transfer manual, QRIS, COD). Belum ada payment gateway, karena itu menambah akun pihak
  ketiga dan data keluar instalasi.
- **Stok berkurang saat dikonfirmasi**, bukan saat dicatat, dan kembali bila pesanan yang sudah dikonfirmasi dibatalkan.
  Stok tidak cukup saat konfirmasi ditolak.
- **Bagian 1**: staf mencatat dan memproses pesanan (dari chat atau halaman Pesanan).
- **Bagian 2**: AI mencatat pesanan lewat tool (`keranjang_atur`, `keranjang_lihat`, `pesanan_buat`). Keranjang
  disimpan per chat. Tool hanya tersedia saat modul aktif. AI hanya boleh membuat pesanan berstatus Baru dan menyebut
  subtotal dari data; konfirmasi, ongkir, dan total tetap oleh staf.

## Akibat
- Alurnya sengaja sederhana dan bergantung pada staf untuk ongkir dan pembayaran. Ini cocok untuk usaha satu toko,
  tetapi belum untuk toko dengan volume besar.
- Perubahan alur (mis. ongkir otomatis, pembayaran online) cukup menambah langkah atau efek di `domain/order-state.ts`
  dan ADR baru.
