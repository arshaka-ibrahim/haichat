# 8. Pesanan

Modul pesanan bersifat opsional. Aktifkan dari menu **Pesanan** (pemilik atau admin).

## Mencatat pesanan

- Dari chat: tombol **Pesanan** (ikon tas) di atas chat → **Buat pesanan**. Nama pemesan terisi dari kontak.
- Dari menu **Pesanan** → **Buat pesanan**.

Cari produk, pilih variannya, atur jumlah, lalu isi nomor HP, alamat, dan catatan bila perlu. Harga diambil dari katalog
saat itu dan tidak berubah walau harga produk diubah kemudian. Produk berstatus Draf, Diarsipkan, atau varian yang
dimatikan tidak bisa dipesan.

## Pesanan yang dicatat AI

Saat modul aktif, AI bisa mencatat pesanan dari chat:

1. AI memasukkan barang yang diminta ke keranjang. Varian yang habis atau stoknya kurang ditolak.
2. AI menyebutkan ringkasan isi keranjang dan subtotal, lalu meminta nama dan alamat kirim.
3. Setelah pelanggan setuju, AI membuat pesanan berstatus **Baru** dan menyampaikan bahwa admin akan mengonfirmasi
   ongkir dan total.

AI tidak pernah menyebut ongkir atau total akhir. Staf menerima notifikasi "Pesanan baru dari …", lalu memeriksa dan
mengonfirmasi pesanan seperti biasa. Pesanan dari AI ditandai "dicatat AI". Di playground, pesanan hanya disimulasikan
dan tidak disimpan.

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
- Data pemesan bisa diubah lewat **Ubah data pemesan** selama pesanan belum dikirim atau dibatalkan.
