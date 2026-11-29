# 3. Produk, kategori, dan impor

AI hanya menyebut harga dan stok yang ada di menu **Produk**. Produk berstatus **Draf** atau **Diarsipkan** tidak dipakai AI.

## Produk dan varian

- **Varian**: tekan **Tambah varian**, isi jenisnya (mis. Ukuran) dan pilihannya (S, M, L). Bisa sampai 3 jenis, mis.
  Ukuran dan Warna; HaiChat membuat semua kombinasinya, lalu harga dan stok diisi per varian.
- Tiap varian punya harga, SKU (boleh kosong), dan stok. Kosongkan stok bila tidak ingin dilacak; AI akan bilang
  produk itu bisa dipesan, tanpa menyebut stok tersedia. Stok 0 dibaca AI sebagai habis.
- Kosongkan harga bila harganya ditanyakan ke admin (mis. kue pesanan khusus). AI akan bilang produknya ada dan harga
  dikonfirmasi admin, lalu meneruskan chat ke staf. Varian tanpa harga tidak bisa masuk pesanan sampai harganya diisi.
- Varian yang dimatikan tidak ditawarkan AI.
- **Foto produk**: maksimal 5 foto, foto pertama jadi foto utama (ketuk bintang untuk menggantinya). Foto dari HP diperkecil
  otomatis sebelum diunggah. Bila pelanggan minta foto, AI mengirim foto produk itu setelah balasannya (maks. 3 foto).
- **Deskripsi** dibaca AI untuk menjawab pertanyaan seperti bahan atau cara pakai. Tulis yang benar dan seperlunya.

## Kategori dan kolom tambahan

**Produk → Kategori**. Tiap kategori bisa punya hingga 10 kolom tambahan:

| Jenis | Contoh |
|---|---|
| Teks | Catatan cuci |
| Angka (dengan satuan) | Berat, satuan gram |
| Pilihan | Bahan: Katun, Polyester |

Kolom muncul di editor produk sebagai **Detail kategori**. AI membacanya (mis. "Berat: 250 gram") dan pencarian produk
ikut mencocokkan isinya. Mengganti nama kolom aman; menghapus kolom tidak menghapus isian lama di produk.

## Impor dari Excel atau CSV

**Produk → Impor**.

1. Unduh template.
2. Isi di Excel atau Google Sheets. Satu baris = satu varian; baris dengan nama produk sama digabung jadi satu produk.
3. Pilih file `.xlsx` atau `.csv` (dari Google Sheets: File → Download). Untuk Excel, hanya lembar pertama yang dibaca.
4. Periksa pratinjau: jumlah produk baru dan yang diperbarui, kategori baru, dan baris bermasalah beserta nomornya.
5. Tekan **Impor**.

Kolom harga boleh kosong atau berisi "tanya admin" untuk harga yang ditanyakan ke admin. Produk yang namanya sudah
ada akan diperbarui. Kolom tambahan kategori bisa ikut diimpor dengan judul kolom sama dengan
nama kolomnya (mis. `Berat`). Maksimal 5.000 baris sekali impor. Format `.xls` lama perlu disimpan ulang sebagai `.xlsx`.

**Ekspor** menghasilkan file dengan format yang sama, jadi bisa diubah di Excel lalu diimpor lagi.
