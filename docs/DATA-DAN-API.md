# Model Data dan Kontrak API

Dokumen ini merekam implementasi backend saat ini pada prefix **`/api/v1`**. [README](../README.md) menjelaskan setup dan peta route, sedangkan definisi rinci berada di `src/db/schema.ts`, `src/validators/schemas.ts`, `src/routes/index.ts`, controller, dan `src/lib/serializers.ts`. Perbarui dokumen ini setiap kali skema atau kontrak API berubah.

## Relasi database (21 tabel `public`)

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

Catatan penting skema:
- Pengajuan dari formulir internal (`/api/v1/submissions/public`) memiliki `user_id = null`. Nama kategori disimpan sebagai teks setelah divalidasi terhadap `categories`.
- `submission_assets` memiliki kolom `is_preview` (`boolean`, default `false`) untuk membedakan **Dokumen Preview** dari lampiran naskah/berkas lainnya.
- `books` menyimpan `submission_id` opsional serta empat kolom dokumen preview (`preview_url`, `preview_nama`, `preview_tipe`, `preview_ukuran`) yang diserialisasi ke objek `previewDokumen: { nama, tipe, ukuran, url } | null`.
- Snapshot penerima pada `orders` serta snapshot judul, penulis, harga, kuantitas, dan cover pada `order_items` menjaga histori transaksi tetap utuh walaupun katalog atau alamat berubah.
- Seluruh 21 tabel `public` mengaktifkan RLS dengan policy `backend_only_deny_client` serta dilengkapi index B-tree pada FK dan index GIN `pg_trgm` pada kolom pencarian teks (`books`, `orders`, `submissions`).

## Siklus status yang diterapkan

| Objek | Nilai enum dan perilaku |
| --- | --- |
| Buku (`product_status`) | `draft`, `published`, `archived`. Default kolom DB/Zod bila tidak dikirim adalah `draft`, tetapi form **Buat Produk** di FE admin mengirim `status: "published"` secara eksplisit agar produk langsung tayang. `PATCH /admin/books/:id/status` menerima nilai enum apa pun. Katalog publik (`GET /books`) dan checkout hanya membaca buku `published`. |
| Pengajuan (`submission_status`) | `menunggu`, `diproses`, `selesai`. Pengajuan baru bernilai `menunggu`; pembuatan buku yang menyertakan `submissionId` memperbarui pengajuan terkait ke `diproses` di DB. Catatan UI: panel admin FE saat ini tidak menampilkan kolom/filter status pengajuan dan mengizinkan pengajuan mana pun dipublikasikan menjadi produk. |
| Pesanan (`order_status`) | `pending_payment`, `paid`, `menunggu_pembayaran`, `menunggu_pengiriman`, `sedang_dikirim`, `selesai`, `gagal`. Pesanan baru dimulai dari `pending_payment`. Konfirmasi bayar pembeli (`POST /orders/:id/pay`) mengubah status ke `paid`, membuat/memperbarui baris `shipments` (`awaiting_pickup`), serta mencatat event tracking awal secara otomatis. Tidak ada endpoint admin untuk mengubah status pesanan secara manual karena pembaruan pengiriman berasal otomatis dari layanan pembayaran/ekspedisi. |
| Pembayaran (`payment_status`) | `pending`, `paid`, `expired`, `failed`. Dibuat `pending` saat checkout; `POST /orders/:id/pay` mengubah ke `paid` dan memicu inisialisasi pengiriman. |

`POST /orders/:id/pay` mengunci baris pesanan dalam transaksi (`FOR UPDATE`) untuk mencegah konfirmasi ganda. Konfirmasi memperbarui pesanan, pembayaran, dan histori dalam transaksi yang sama.

## Kontrak request utama

Seluruh path diawali **`/api/v1`**. Parameter `:id` pada buku menerima `slug` atau UUID; pada pengajuan menerima `kode` atau UUID; pada pesanan menerima `orderNumber` atau UUID. Parameter `:bookId` pada keranjang wajib UUID.

| Fitur | Endpoint dan validasi utama | Hasil / efek |
| --- | --- | --- |
| Registrasi | `POST /auth/register` `{ nama, alamat?, email, password }` (`nama` 3–160, `alamat` 10–500 saat dikirim, `password` 6–128) | Membuat user `role: "user"` beserta alamat awal dalam satu transaksi dan mengembalikan `{ user, token }`. Klien lama dapat mendaftar tanpa `alamat`. Alamat awal muncul di `user.alamatList` dan harus dilengkapi sebelum dipakai untuk pesanan. |
| Login | `POST /auth/login` atau `POST /auth/admin/login` `{ email, password }` | Mengembalikan `{ user, token }`; login admin menolak non-admin (`403`). |
| Reset password | `POST /auth/forgot-password` `{ email }` → `POST /auth/verify-otp` `{ email, otp }` → `POST /auth/reset-password` `{ email, password }` | OTP 6 digit; OTP mentah hanya disertakan di respons pada `NODE_ENV !== "production"`. Menginvalidasi cache auth user saat reset. |
| Profil, email & password | `PATCH /profile` `{ nama, email }`; `PATCH /profile/password` `{ currentPassword?, password?, newPassword? }`; `PATCH /profile/email` `{ currentPassword, newEmail }` | Untuk admin, `updatePassword` menerapkan `changeAdminPasswordSchema` (min. 8 karakter, huruf besar, huruf kecil, angka) lalu menginvalidasi cache auth. `updateEmail` memverifikasi `currentPassword`, mengecek keunikan email (`409` jika dipakai akun lain), lalu mem-*prime* cache auth. |
| Alamat | `GET/POST /addresses`, `PATCH/DELETE /addresses/:id` | Telepon 10–20 digit angka, kode pos 5 digit, alamat min. 10 karakter. |
| Katalog buku | `GET /books` & `GET /admin/books` (`page, limit, q, kategori, status, sort`), `GET /books/:id` (slug atau UUID) | Semua memakai `serializeBooks`. `gambarProduk` menempatkan sampul pertama dan menyertakan setiap URL gambar satu kali. Endpoint publik hanya menyediakan buku `published`. Slug ditetapkan saat buku dibuat dan tetap sama ketika judul diubah. Urutan daftar publik memakai ID sebagai pengurutan tambahan saat nilai utama sama. Pilihan `sort` meliputi `newest` (default), `price_asc`, `price_desc`, dan `title_asc` dengan alias lama `terbaru`, `termurah`, `termahal`, dan `judul`. |
| Koleksi beranda | `GET /book-collections` | Mengembalikan `data: { latest, promotions, bestsellers }` dengan maksimal delapan objek buku `published` per kelompok. `latest` diurutkan dari waktu pembuatan terbaru, `promotions` dari persentase potongan terbesar, dan `bestsellers` dari jumlah unit dalam pesanan dengan pembayaran berstatus `paid`. Semua memakai `serializeBooks`. |
| Unggah gambar produk | `POST /admin/uploads/product-images` `{ files: [{ filename, mimeType, contentBase64 }] }` | Limit body `25mb`; 1–10 gambar, maks. `5 MB`/gambar (`JPG/PNG/WEBP`), diunggah ke bucket `produk-media/<YYYY-MM-DD>/*`, mengembalikan `{ urls: string[] }`. |
| Unggah preview produk | `POST /admin/uploads/product-preview` `{ file: { filename, mimeType, contentBase64 } }` | Limit body `36mb`; 1 berkas maks. `25 MB` (**khusus `PDF`**), diunggah ke bucket `produk-media/previews/<YYYY-MM-DD>/*`, mengembalikan `{ nama, tipe, ukuran, url }`. |
| Buat, ubah & diskon buku | `POST /admin/books`, `PATCH /admin/books/:id`, `PATCH /admin/books/:id/status`, `PATCH /admin/books/bulk-discount`, `DELETE /admin/books/:id` | Saat buat, isi `judul, deskripsi, isbn, tahunTerbit, harga, daftarPenulis` (min. 1). Mendukung `kategori`/`categoryId`, `status`, dimensi/berat, `kataKunci`, `gambarProduk`, `previewDokumen` (`{ nama, tipe, ukuran, url }` atau `null`), `submissionId`, serta `originalPrice` dan `discountLabel`. Kirim `null` pada kedua field diskon saat `PATCH` untuk menghapus diskon. `PATCH /admin/books/bulk-discount` menerima `bookIds`, `action` (`apply` atau `remove`), dan `discountPercent` dalam satu transaksi. |
| Kategori | `GET /categories` (publik); `GET/POST /admin/categories`, `POST /admin/categories/bulk-delete`, `PATCH/DELETE /admin/categories/:id` | `nama` unik min. 2 karakter, `deskripsi` opsional; `bulk-delete` (`{ ids }`) menolak seluruh batch (`400`) jika ada kategori yang masih dipakai produk. |
| Keranjang BE | `GET/DELETE /cart`, `POST /cart/items` `{ bookId, qty? }`, `PATCH/DELETE /cart/items/:bookId` | Tambah buku `published` hingga total 99 unit per buku. Ubah jumlah ke 0–99, dengan `0` menghapus item. Harga item mengikuti harga katalog terbaru dan disinkronkan oleh `cart-store` di FE. |
| Pesanan pembeli | `GET/POST /orders`, `GET /orders/:id`, `POST /orders/:id/pay` | Pesanan baru menerima `paymentMethod: "BNI_VA"` dan menetapkan `shipping.courier` ke `J&T Express Indonesia` sementara. Wajib `addressId` atau objek `address`. Bila `items` tidak dikirim, BE membaca keranjang BE user. Saat dibayar, status berubah otomatis ke `paid` dan inisialisasi `shipments` + `shipment_tracking_events`. |
| Pengajuan internal | `POST/GET /submissions`, `GET /submissions/:id` | Token admin wajib. Pengajuan baru berstatus `menunggu`. |
| Unggahan formulir internal | `POST /submissions/public` (limit body `35mb`) | Token admin wajib. Memvalidasi kategori terhadap `categories` di DB, menyimpan maks. 15 file (`25 MB`/file, termasuk `isPreview`) ke bucket `pengajuan-media`, menulis pengajuan dalam transaksi, lalu mengirim event SSE `submission-created`. |
| Pengajuan admin | `GET /admin/submissions` (`page, limit, status, q, startDate, endDate`), `GET /admin/submissions/:id`, `PATCH /admin/submissions/:id/status`, `GET /admin/submissions/stream` | Mengembalikan pengajuan beserta `daftarPenulis`, `kataKunci`, dan `aset` (termasuk flag `isPreview`). |
| Pesanan & statistik admin | `GET /admin/orders` (`page, limit, status, q, startDate, endDate`), `GET /admin/orders/:id`, `GET /admin/dashboard/stats` | `serializeOrders` memuat item, pembayaran, pengiriman, dan tracking secara paralel. Bersifat read-only untuk admin. |

Contoh payload `POST /api/v1/admin/books`:

```json
{
  "judul": "Pengantar Hukum Digital",
  "kategori": "Hukum",
  "deskripsi": "Buku referensi hukum siber dan tata kelola digital.",
  "isbn": "978-623-00000-0-2",
  "tahunTerbit": "2026",
  "harga": 120000,
  "status": "published",
  "daftarPenulis": ["Ahmad Fauzi"],
  "gambarProduk": ["https://fgizgwliobuhnjmvgqxb.supabase.co/storage/v1/object/public/produk-media/2026-12-16/cover.webp"],
  "previewDokumen": {
    "nama": "preview-bab-1.pdf",
    "tipe": "PDF",
    "ukuran": "1,2 MB",
    "url": "https://fgizgwliobuhnjmvgqxb.supabase.co/storage/v1/object/public/produk-media/previews/2026-12-16/preview-bab-1.pdf"
  }
}
```

## SSE, keamanan, dan verifikasi

- `GET /api/v1/admin/submissions/stream` memerlukan header `Authorization: Bearer <admin-token>` dan mengirimkan event `connected`, `submission-created` (`{ id, kode, judulKarya, createdAt }`), serta komentar heartbeat setiap 25 detik. Event bus berada di memori proses (`src/lib/submission-events.ts`), sehingga deployment multi-instance memerlukan pub/sub bersama.
- Seluruh perubahan skema wajib menjaga keselarasan Drizzle (`src/db/schema.ts`) ↔ Supabase (`fgizgwliobuhnjmvgqxb`), RLS `backend_only_deny_client`, dan pemeriksaan `get_issues` Supabase.
- `npm run test:routes` memverifikasi `49` route unik `/api/v1` dalam transaksi rollback. Alur unggahan Storage (`POST /submissions/public`, `POST /admin/uploads/*`) dan SSE diuji terpisah.
