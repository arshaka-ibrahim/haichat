# 8. Pesanan

Modul pesanan bersifat opsional. Aktifkan dari menu **Pesanan** (pemilik atau admin).

## Mencatat pesanan

- Dari chat: tombol **Pesanan** (ikon tas) di atas chat → **Buat pesanan**. Nama pemesan terisi dari kontak.
- Dari menu **Pesanan** → **Buat pesanan**.

Cari produk, pilih variannya, atur jumlah, lalu isi nomor HP, alamat, dan catatan bila perlu. Harga diambil dari katalog
saat itu dan tidak berubah walau harga produk diubah kemudian. Produk berstatus Draf, Diarsipkan, atau varian yang
dimatikan tidak bisa dipesan.

## Langkah pesanan

| Status | Artinya | Langkah berikutnya |
|---|---|---|
| Baru | Pesanan dicatat, belum diperiksa | Konfirmasi (isi ongkir) atau Batalkan |
| Dikonfirmasi | Total dengan ongkir sudah final dan disampaikan ke pelanggan | Tandai dibayar atau Batalkan |
| Dibayar | Pembayaran sudah diterima | Tandai dikirim atau Batalkan |
| Dikirim | Barang sudah dikirim | Selesai |

- **Ongkir** wajib diisi saat konfirmasi; isi 0 bila diambil sendiri atau gratis ongkir.
- **Stok** berkurang saat pesanan dikonfirmasi, dan kembali bila pesanan itu dibatalkan. Bila stok tidak cukup,
  konfirmasi ditolak.
- **Pembayaran** diperiksa sendiri oleh staf (transfer, QRIS, COD); HaiChat belum menerima pembayaran online.
- Riwayat setiap pesanan mencatat siapa yang mengubah statusnya dan kapan.
