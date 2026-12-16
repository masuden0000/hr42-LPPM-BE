# Model Data dan Kontrak API

Dokumen ini merekam implementasi saat ini. [README](../README.md) menjelaskan setup dan daftar route. Definisi terperinci tetap berada di `src/db/schema.ts`, `src/validators/schemas.ts`, route, controller, dan serializer. Perbarui dokumen saat kontraknya berubah.

## Relasi database

```mermaid
erDiagram
    users ||--o{ addresses : memiliki
    users ||--o{ password_reset_tokens : meminta
    users o|--o{ submissions : mengirim
    submissions ||--o{ submission_assets : memiliki
    submissions ||--o{ submission_authors : memiliki
    submissions ||--o{ submission_keywords : memiliki
    categories o|--o{ books : mengelompokkan
    submissions o|--o{ books : menjadi
    books ||--o{ book_authors : memiliki
    books ||--o{ book_keywords : memiliki
    books ||--o{ book_images : memiliki
    books ||--o| book_discounts : memiliki
    users ||--o| carts : memiliki
    carts ||--o{ cart_items : berisi
    books ||--o{ cart_items : ditambahkan
    users o|--o{ orders : membuat
    addresses o|--o{ orders : dipakai
    orders ||--o{ order_items : berisi
    books o|--o{ order_items : direferensikan
    orders ||--o{ payments : memiliki
    orders ||--o{ order_status_history : mencatat
    users o|--o{ order_status_history : mengubah
    orders ||--o| shipments : memiliki
    shipments ||--o{ shipment_tracking_events : mencatat
```

Diagram menunjukkan foreign key dan batas unik yang ada di schema, bukan jaminan setiap data anak selalu tersedia. Pengajuan publik dapat memiliki `user_id = null`; kategori pengajuan disimpan sebagai teks. Penghapusan user/alamat/buku tertentu membuat referensi pesanan menjadi null. Snapshot penerima pada `orders` dan judul, penulis, harga, kuantitas, cover pada `order_items` menjaga isi transaksi tetap terbaca. Anak pengajuan, buku, keranjang dan pesanan yang memiliki `ON DELETE CASCADE` ikut terhapus bila parent dihapus.

## Siklus status yang benar-benar diterapkan

| Objek | Nilai dan perubahan |
| --- | --- |
| Buku | `draft`, `published`, `archived`. Buat default draft; endpoint status menerima setiap nilai enum. Katalog publik dan pembelian memeriksa published. |
| Pengajuan | `menunggu`, `diproses`, `selesai`. Pengajuan baru menunggu; endpoint process mengatur diproses; pembuatan buku dengan submissionId juga mengatur diproses. Endpoint status menerima nilai enum tanpa matriks transisi. |
| Pesanan | `pending_payment`, `paid`, `menunggu_pembayaran`, `menunggu_pengiriman`, `sedang_dikirim`, `selesai`, `gagal`. Pembuatan dimulai pending_payment. Pembayaran pembeli hanya menerima status pending_payment atau menunggu_pembayaran, lalu mengubah menjadi paid. Admin dapat mengirim nilai enum pada endpoint status; controller belum menerapkan matriks transisi. |
| Pembayaran | `pending`, `paid`, `expired`, `failed`. Pembuatan membuat pending; endpoint pay membuat paid. Perubahan status admin ke paid atau gagal memperbarui pembayaran ke paid atau failed. |

Endpoint pembayaran mensimulasikan konfirmasi: ia mengunci baris pesanan dan buku dalam transaksi, memeriksa stok, mengurangi stok, lalu mencatat pembayaran dan histori. Admin yang langsung mengubah status menjadi paid menggunakan jalur controller berbeda yang memperbarui pembayaran dan histori, tetapi tidak menjalankan pengurangan stok seperti endpoint pay. Jangan mengasumsikan enum berarti semua transisi memiliki aturan bisnis yang setara.

## Kontrak request

Semua path diawali `/api`; field yang tidak disebut tetap perlu dicek pada schema Zod. Identifier `:id` divalidasi sebagai string tidak kosong; beberapa helper menerima UUID atau identifier domain. `:bookId` untuk cart harus UUID.

| Fitur | Request dan validasi utama | Hasil / efek |
| --- | --- | --- |
| Registrasi | POST `/auth/register` JSON `{nama,email,password}`; nama 3–160, password 6–128, email valid | Membuat user dan mengembalikan user serta JWT. |
| Login | POST `/auth/login` atau `/auth/admin/login` dengan `{email,password}` | Mengembalikan `data.user` dan `data.token`; login admin memeriksa role. |
| Reset | POST `/auth/forgot-password` `{email}`, lalu `/auth/verify-otp` `{email,otp}`, lalu `/auth/reset-password` `{email,password}` | OTP enam digit, kedaluwarsa sesuai konfigurasi; respons lupa password menyertakan OTP pada non-production. |
| Profil | PATCH `/profile` `{nama,email}`; PATCH `/profile/password` `{password,currentPassword?}`; admin `/admin/password` `{currentPassword,newPassword}` | Password admin minimal 8, huruf besar, huruf kecil dan angka. |
| Alamat | POST `/addresses` dengan `namaPenerima,telepon,alamatLengkap,provinsi,kota,kodePos`; PUT `/:id` menerima sebagian field | Telepon 10–20 digit, kode pos 5 digit, alamat minimal 10 karakter. |
| Buku | GET `/books` atau `/admin/books` mendukung `page,limit,q,kategori,status,sort`; POST admin memerlukan `judul,deskripsi,isbn,tahunTerbit,harga,daftarPenulis` | `sort` salah satu terbaru, termurah, termahal, judul. Daftar penulis minimal satu; stok default 10 dan status default draft. Optional `kategori`/`categoryId`, `submissionId`, cover, dimensi dan gambar. |
| Status buku | PATCH `/admin/books/:id/status` `{status}`; PUT `/admin/books/:id` menerima field parsial | Respons berisi buku yang diserialisasi. |
| Kategori | POST `/admin/categories` `{nama,deskripsi?}`; PUT menerima field parsial | Nama minimal dua karakter, deskripsi default string kosong. |
| Keranjang BE | POST `/cart/items` `{bookId,qty?}`; PATCH `/cart/items/:bookId` `{qty}` | Qty tambah 1–99, update 0–99. Periksa implementasi FE karena keranjang FE saat ini lokal. |
| Pesanan | POST `/orders` `{paymentMethod,addressId?,address?,items?}`; wajib addressId atau address. Item berisi `{bookId,qty}` | Metode BCA_VA, BNI_VA atau BRI_VA. Jika items tidak disediakan BE memakai keranjang BE. |
| Bayar | POST `/orders/:id/pay`, token pemilik | Menghasilkan pesanan terserialisasi; status tidak cocok atau stok kurang menghasilkan 409. |
| Pengajuan pengguna | POST `/submissions` dengan `judulKarya,kategori,deskripsi` dan `penulis` atau `daftarPenulis`; optional ISBN, tahun, harga, kata kunci, aset | Membuat pengajuan menunggu; pengajuan milik user dapat dibaca pada `/submissions`. |
| Pengajuan publik | POST `/public/submissions` dengan judul, kategori, deskripsi, setidaknya satu penulis dan optional `files` | Kategori harus ada di DB. File memuat `filename,mimeType,contentBase64`, optional `sizeBytes,isPreview`; maksimum 15 file, 25 MB/file dan body total 35 MB. |
| Pengajuan admin | GET `/admin/submissions` menerima `page,limit,status,q,startDate,endDate`; PATCH `/:id/status` `{status}` atau PATCH `/:id/process` | Mengembalikan data pengajuan yang diserialisasi. |
| Pesanan admin | GET `/admin/orders` menerima `page,limit,status,q,startDate,endDate`; PATCH `/:id/status` `{status,note?}` | Update dan histori disimpan dalam transaksi. |

Contoh payload produk minimum

```json
{
  "judul": "Buku Contoh",
  "kategori": "Hukum",
  "deskripsi": "Deskripsi buku",
  "isbn": "9780000000000",
  "tahunTerbit": "2026",
  "harga": 100000,
  "daftarPenulis": ["Nama Penulis"]
}
```

Respons sukses list memiliki `data` berupa array dan `meta` berisi `page,limit,total,totalPages`. Data buku mencakup kategori, daftar penulis, kata kunci, gambar dan diskon. Data pengajuan memiliki UUID `id` dan kode tampilan `kode`. Data pesanan mencakup snapshot item, alamat, pembayaran dan pengiriman. `src/lib/serializers.ts` adalah acuan bentuk lengkapnya. Errors validasi memakai status 422 dengan `errors` berisi `path` dan `message`.

## Alur fitur

1. **Login dan akses.** Route memvalidasi JSON → controller memverifikasi password dan membuat JWT → FE menyimpan token → middleware memverifikasi token, membaca/cache user dan memeriksa role. Mutasi user harus menyegarkan atau menghapus cache auth.
2. **Pengajuan.** Form publik → validasi dan lookup kategori → unggah file → transaksi insert pengajuan dan anak → serializer → event `submission-created` ke subscriber SSE. Upload terjadi sebelum transaksi insert; kegagalan setelah upload perlu diperhatikan saat menangani file yang tertinggal.
3. **Katalog.** Admin membuat atau mengubah buku beserta relasinya melalui transaksi → serializer memuat kategori, penulis, gambar, kata kunci dan diskon → FE memperbarui cache. Katalog publik membaca buku published.
4. **Checkout.** Resolve alamat dan item → validasi stok/status → hitung subtotal, ongkir dan biaya admin → transaksi menulis order, item, payment dan history. Pembayaran selanjutnya mengunci dan mengurangi stok.
5. **Laporan.** Endpoint admin menyediakan daftar dan statistik; FE admin saat ini menghitung laporan dari data buku, kategori dan pesanan yang dimuat ke admin-store.

## SSE, keamanan, dan verifikasi

`GET /admin/submissions/stream` memerlukan Bearer admin dan mengirim `connected`, `submission-created`, serta komentar heartbeat setiap 25 detik. Event bus berada dalam memori proses, sehingga event tidak otomatis dibagikan antar instance.

RLS dan index wajib diselaraskan antara schema dan Supabase sesuai AGENTS. Tes `npm run test:routes` menggunakan database yang dikonfigurasi dalam transaksi rollback; cakupannya belum termasuk public submission dan SSE. Jalankan dengan database uji dan periksa alur tersebut terpisah. Dokumentasi ini meninjau kode, bukan bukti bahwa semua endpoint telah diuji pada lingkungan tertentu.
