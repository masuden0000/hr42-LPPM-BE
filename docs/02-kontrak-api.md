# 02 — Kontrak HTTP, Siklus Status & Endpoint API

Seluruh endpoint backend berada di bawah prefix **`/api/v1`** dan menggunakan metode **`PATCH`** (bukan `PUT`) untuk pembaruan parsial.

## Format Respons & Kode Status

- **Sukses:** `{ success: true, message, data }` (ditambah `meta: { page, limit, total, totalPages }` untuk endpoint paginasi; default `limit = 10`, maks. `100`).
- **Gagal:** `{ success: false, message, errors? }`:
  - `401`: Token tidak ada / tidak valid
  - `403`: Role ditolak (misalnya user biasa mengakses endpoint admin)
  - `404`: Data tidak ditemukan
  - `409`: Konflik bisnis (duplikasi kategori/email atau status pesanan sudah diproses)
  - `413`: Ukuran body JSON melebihi batas parser
  - `422`: Validasi Zod atau syarat bisnis gagal

## Aturan Parameter Identifier

- `:id` buku menerima `slug` atau UUID.
- `:id` pengajuan menerima `kode` (`PUB-...`) atau UUID.
- `:id` pesanan menerima `orderNumber` (`ORD-...`) atau UUID.
- `:bookId` pada keranjang wajib UUID.

## Siklus Status Domain

| Objek | Enum & Perilaku |
| --- | --- |
| Buku (`product_status`) | `draft`, `published`, `archived`. Default Zod/DB jika tidak dikirim adalah `draft`; form **Buat Produk** di FE admin mengirim `status: "published"` secara eksplisit. Katalog publik (`GET /books`, `GET /book-collections`, `GET /books/search`) dan checkout hanya memakai buku `published`. |
| Pengajuan (`submission_status`) | `menunggu`, `diproses`, `selesai`. Pengajuan baru bernilai `menunggu`; pembuatan buku yang menyertakan `submissionId` memperbarui pengajuan terkait ke `diproses` di DB. |
| Pesanan (`order_status`) | `pending_payment`, `paid`, `menunggu_pembayaran`, `menunggu_pengiriman`, `sedang_dikirim`, `selesai`, `gagal`. Pesanan baru dimulai dari `pending_payment`. `POST /orders/:id/pay` mengunci baris (`FOR UPDATE`), mengubah status ke `paid`, mengisi `courierName` (`J&T Express Indonesia`), meng-upsert baris `shipments` (`awaiting_pickup`), dan mencatat event tracking awal secara otomatis. Tidak ada endpoint admin untuk mengubah status pesanan secara manual. |
| Pembayaran (`payment_status`) | `pending`, `paid`, `expired`, `failed`. Dibuat `pending` saat checkout dan berubah menjadi `paid` saat konfirmasi pembayaran berhasil. |

## Daftar Endpoint (`/api/v1`)

| Kelompok | Endpoint & Validasi | Efek & Perilaku Utama |
| --- | --- | --- |
| **Health** | `GET /health` | Status hidup backend & timestamp ISO |
| **Auth** | `POST /auth/register` (`{ nama, alamat?, email, password }`) | Buat user `role: "user"` + alamat awal opsional dalam 1 transaksi, return `{ user, token }` |
| **Auth** | `POST /auth/login`, `POST /auth/admin/login` | Mengembalikan `{ user, token }`; `/auth/admin/login` menolak non-admin (`403`) |
| **Auth** | `POST /auth/forgot-password`, `POST /auth/verify-otp`, `POST /auth/reset-password` | OTP 6 digit; OTP mentah hanya dikembalikan pada `NODE_ENV !== "production"`; invalidasi cache auth |
| **Auth** | `GET /auth/me`, `POST /auth/logout` | Profil user login (memakai `authUserCache` TTL `60s`) & endpoint logout |
| **Profil & Alamat** | `PATCH /profile`, `PATCH /profile/password`, `PATCH /profile/email` | Admin memakai `changeAdminPasswordSchema` (min. 8 char, huruf besar+kecil+angka); `updateEmail` cek `currentPassword` & unik `409`; seluruh mutasi menyinkronkan `authUserCache` |
| **Profil & Alamat** | `GET/POST /addresses`, `PATCH/DELETE /addresses/:id` | Telepon 10–20 digit angka, kode pos 5 digit, alamat min. 10 karakter |
| **Katalog Publik** | `GET /books`, `GET /books/:id` (`slug`/UUID) | Hanya buku `published`, format via `serializeBooks` |
| **Semantic Search** | `GET /books/search` (`q, limit`) | Semantic search berbobot atas `judul` & `deskripsi` dengan ekspansi konsep akademik dwi-bahasa (ID–EN) |
| **Koleksi Beranda** | `GET /book-collections` | `{ latest, promotions, bestsellers }` maks. 8 buku `published` per kelompok (`bestsellers` dari total unit pesanan berstatus `paid`) |
| **Kategori Publik** | `GET /categories` | Daftar kategori + jumlah buku `published` |
| **Keranjang** | `GET/DELETE /cart`, `POST /cart/items`, `PATCH/DELETE /cart/items/:bookId` | Maks. 99 unit/buku, `qty = 0` menghapus item; hanya buku `published` dengan harga live terbaru |
| **Pesanan Pembeli** | `GET/POST /orders`, `GET /orders/:id`, `POST /orders/:id/pay` | `paymentMethod: "BNI_VA"`, `courier: "J&T Express Indonesia"`, butuh `addressId` atau `address`; bila `items` kosong membaca keranjang BE |
| **Pengajuan Intake Publisher** | `POST /submissions/public/sign-upload`, `POST /submissions/public` | **Terbuka tanpa middleware auth**; client meminta signed upload URL (`maks. 15 berkas`), mengunggah biner langsung ke Supabase Storage (`pengajuan-media`), lalu mengirim metadata + `aset` ke `/submissions/public` dan memancarkan event SSE `submission-created` |
| **Pengajuan Internal** | `POST/GET /submissions`, `GET /submissions/:id` | **Token admin wajib**; pengajuan baru berstatus `menunggu` |
| **Admin Media** | `POST /admin/uploads/product-images/sign`, `POST /admin/uploads/product-preview/sign` | Generator Signed Upload URL untuk direct upload dari browser ke bucket `produk-media`: gambar maks. 10 file (`5 MB`/gambar, `JPG/PNG/WEBP`), preview 1 file (`25 MB`, khusus `PDF`) |
| **Admin Produk** | `GET/POST /admin/books`, `GET/PATCH/DELETE /admin/books/:id`, `PATCH /admin/books/:id/status`, `PATCH /admin/books/bulk-discount` | Buku `published` wajib >= 1 gambar & `previewDokumen` PDF; diskon massal (`apply`/`remove`, `discountPercent`) dijalankan dalam 1 transaksi |
| **Admin Kategori** | `GET/POST /admin/categories`, `POST /admin/categories/bulk-delete`, `PATCH/DELETE /admin/categories/:id` | `bulk-delete` menolak seluruh batch (`400`) jika ada kategori yang masih dipakai produk |
| **Admin Pesanan & Stats** | `GET /admin/orders`, `GET /admin/orders/:id`, `GET /admin/dashboard/stats` | Read-only untuk admin (filter `q`, `status`, `startDate`, `endDate`) |
| **Admin SSE** | `GET /admin/submissions/stream`, `GET /admin/submissions`, `GET /admin/submissions/:id`, `PATCH /admin/submissions/:id/status` | Stream event `connected`, `submission-created`, dan ping heartbeat setiap `25_000 ms` |

## Contoh Payload `POST /api/v1/admin/books`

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
  "gambarProduk": [
    "https://fgizgwliobuhnjmvgqxb.supabase.co/storage/v1/object/public/produk-media/2026-12-16/cover.webp"
  ],
  "previewDokumen": {
    "nama": "preview-bab-1.pdf",
    "tipe": "PDF",
    "ukuran": "1,2 MB",
    "url": "https://fgizgwliobuhnjmvgqxb.supabase.co/storage/v1/object/public/produk-media/previews/2026-12-16/preview-bab-1.pdf"
  }
}
```
