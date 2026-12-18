# LPPM Store — Blueprint Backend

Dokumen ini menjelaskan backend Express dan kontrak data LPPM Store untuk developer dan agent AI. Baca juga [aturan agent](AGENTS.md) dan [SSoT workspace](../SSoT.md). Blueprint frontend ada di [LPPM-FE](../LPPM-FE/README.md) bila kedua repo berada dalam workspace yang sama. Perbarui dokumen ini saat arsitektur, API, atau alur data berubah.

Lihat [Model Data dan Kontrak API](docs/DATA-DAN-API.md) untuk relasi tabel, siklus status, payload, dan alur fitur.

## Gambaran sistem

Frontend mengirim HTTP ke Express 5 pada prefix **`/api/v1`**. Middleware memvalidasi input dan token, controller menjalankan aturan bisnis, Drizzle ORM mengakses PostgreSQL (Supabase), lalu serializer menyusun respons JSON untuk FE. Database menyimpan pengguna, katalog buku (termasuk metadata dokumen preview), pengajuan publikasi, keranjang, pesanan, pembayaran, dan pengiriman, sedangkan berkas media disimpan di Supabase Storage (`pengajuan-media` dan `produk-media`).

```text
FE → /api/v1 routes → auth / validate → controllers → Drizzle → PostgreSQL (Supabase)
                                              ↘ serializers → JSON → FE
                                              ↘ Supabase Storage & SSE untuk pengajuan/media
```

## Menjalankan lokal

1. Siapkan Node.js, PostgreSQL/Supabase yang kompatibel, dan kredensial proyek. Jalankan `npm ci`.
2. Buat file `.env` di root BE. Variabel utama mencakup `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `NODE_ENV`, `PORT`, `CORS_ORIGINS`, `OTP_TTL_MINUTES`, `SHIPPING_FEE`, `ADMIN_FEE`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` (default `pengajuan-media`), dan `SUPABASE_PRODUCT_BUCKET` (default `produk-media`). Simpan seluruh rahasia di luar Git.
3. Jalankan `npm run dev` (atau `npm run build` lalu `npm run start`). Server default memakai `127.0.0.1:8000`; proyek lokal LPPM menjalankan BE pada `PORT=8001` agar selaras dengan `NEXT_PUBLIC_API_URL=http://localhost:8001/api/v1` di FE.
4. Periksa `GET /api/v1/health`.

Pengaturan tambahan mencakup `HOST`, `DATABASE_SSL`, `DATABASE_POOL_MAX` (default `8` di development, `10` di production), `BASE_URL`, dan `MIGRATE_DATABASE_URL`. Catatan: pemeriksaan `DATABASE_SSL` membaca keberadaan string non-kosong, sehingga teks `"false"` tetap dianggap aktif—kosongkan variabel jika tidak ingin memaksa SSL kustom.

## Peta folder

| Lokasi | Tanggung jawab |
| --- | --- |
| `src/index.ts`, `src/app.ts` | Bootstrap server, CORS, batas JSON parser, static `/uploads`, mount `/api/v1`, error handler |
| `src/routes/index.ts` | Definisi method, path, middleware, dan controller setiap endpoint `/api/v1` |
| `src/validators/schemas.ts` | Skema validasi Zod untuk body, parameter, dan query |
| `src/middleware` | Autentikasi JWT + cache TTL user (`auth.ts`), validasi Zod, dan penanganan error |
| `src/controllers` | Aturan bisnis per domain (auth, profil, alamat, katalog, keranjang, pesanan, pengajuan, admin) |
| `src/db/schema.ts` | Definisi 21 tabel, enum, foreign key, dan index Drizzle (termasuk GIN `pg_trgm`) |
| `src/db/index.ts`, `src/db/seed.ts` | Konfigurasi pool `postgres.js` (`prepare: false`) dan data contoh |
| `src/lib` | Serializer paralel, pagination, JWT, password, upload Supabase Storage (`submission-media.ts`), event bus SSE |
| `src/constants.ts` | Nilai enum status/role bersama schema dan validator |
| `tests/routes.cjs` | Pengujian integrasi HTTP (`50` route unik `/api/v1`) di dalam transaksi rollback |

## Kontrak HTTP

- Respons sukses berbentuk `{ success: true, message, data }` (ditambah `meta: { page, limit, total, totalPages }` untuk daftar berpaginasi; default `limit = 10`, maksimum `100`).
- Respons gagal berbentuk `{ success: false, message, errors? }` (`422` validasi gagal, `401` token tidak ada/kedaluwarsa, `403` role ditolak, `404` data tidak ditemukan, `409` konflik bisnis, `413` ukuran unggahan melebihi batas).
- Header `Authorization: Bearer <token>` wajib untuk route terlindungi. `requireAuth` memverifikasi JWT dan memakai cache in-memory 60 detik (`authUserCache`); `requireAdmin` memastikan `role === "admin"`.
- Pada Express 5, `req.query` bersifat getter read-only; middleware `validate` menaruh query tervalidasi di `res.locals.query`.

### Peta endpoint

Seluruh path berikut diawali **`/api/v1`**:

| Kelompok | Method dan path |
| --- | --- |
| Health | `GET /health` |
| Auth | `POST /auth/register` menerima `nama`, `email`, `password`, dan `alamat` opsional untuk membuat alamat awal. Rute lain `POST /auth/login`, `/auth/admin/login`, `/auth/forgot-password`, `/auth/verify-otp`, `/auth/reset-password`, `/auth/logout`, dan `GET /auth/me`. |
| Profil dan alamat | `PATCH /profile`, `PATCH /profile/password`, `PATCH /profile/email`; `GET/POST /addresses`, `PATCH/DELETE /addresses/:id` |
| Katalog publik | `GET /books`, `GET /books/:id` (`slug` atau UUID), `GET /book-collections`, dan `GET /categories`. Buku berstatus `published` dibaca dari sumber yang sama dengan admin. Slug tetap sama saat judul diedit. |
| Keranjang | `GET/DELETE /cart`, `POST /cart/items`, `PATCH/DELETE /cart/items/:bookId` |
| Pesanan pembeli | `GET/POST /orders`, `GET /orders/:id` (`orderNumber` atau UUID), `POST /orders/:id/pay` |
| Pengajuan internal | `POST /submissions/public`, `POST/GET /submissions`, `GET /submissions/:id` (`kode` atau UUID). Semua memerlukan token admin. |
| Admin unggahan media | `POST /admin/uploads/product-images`, `POST /admin/uploads/product-preview` |
| Admin produk | `GET/POST /admin/books`, `PATCH /admin/books/bulk-discount`, `GET/PATCH/DELETE /admin/books/:id` (`slug` atau UUID), `PATCH /admin/books/:id/status` |
| Admin kategori | `GET/POST /admin/categories`, `POST /admin/categories/bulk-delete`, `PATCH/DELETE /admin/categories/:id` |
| Admin pesanan & statistik | `GET /admin/orders`, `GET /admin/orders/:id` (`orderNumber` atau UUID), `PATCH /admin/orders/:id/status`, `GET /admin/dashboard/stats` |
| Admin pengajuan | `GET /admin/submissions/stream` (SSE), `GET /admin/submissions`, `GET /admin/submissions/:id` (`kode` atau UUID), `PATCH /admin/submissions/:id/status` |

Contoh respons `GET /api/v1/health`:

```json
{ "success": true, "message": "LPPM backend is running.", "data": { "timestamp": "2026-12-16T00:00:00.000Z" } }
```

## Data, penyimpanan media, dan alur bisnis

- **Akun & keamanan:** Identitas disimpan di `users` dengan hash password; `PATCH /profile/password` melayani perubahan password pembeli maupun admin (dengan validasi kekuatan password admin: minimal 8 karakter, huruf besar, huruf kecil, dan angka).
- **Produk & dokumen preview:** Buku (`books`) memiliki relasi kategori, daftar penulis (`book_authors`), kata kunci (`book_keywords`), galeri gambar (`book_images`), diskon (`book_discounts`), referensi opsional `submission_id`, serta metadata dokumen preview (`preview_url`, `preview_nama`, `preview_tipe`, `preview_ukuran` → `previewDokumen` di JSON). Status produk adalah `draft`, `published`, atau `archived`.
- **Unggahan media (`src/lib/submission-media.ts`):**
  - Parser JSON default dibatasi `2mb`. Tiga route unggahan dilewatkan dari limit `2mb` di `src/app.ts`:
    1. `POST /api/v1/submissions/public` (`35mb` JSON, maks. 15 file, maks. `25 MB`/file: `isPreview: true` **khusus `PDF`**, sedangkan gambar produk `isPreview: false` **khusus `JPG/PNG/WEBP`**) → bucket `pengajuan-media/<kode>/*`.
    2. `POST /api/v1/admin/uploads/product-images` (`25mb` JSON, maks. 10 gambar, maks. `5 MB`/gambar, `JPG/PNG/WEBP`) → bucket `produk-media/<YYYY-MM-DD>/*`.
    3. `POST /api/v1/admin/uploads/product-preview` (`36mb` JSON, 1 dokumen maks. `25 MB`, **khusus `PDF`**) → bucket `produk-media/previews/<YYYY-MM-DD>/*`.
  - Di production, `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` wajib tersedia; fallback ke folder lokal `uploads/` hanya diizinkan pada non-production.
- **Pesanan & rekonsiliasi biaya:** Pesanan menyimpan snapshot item, alamat penerima, `subtotal`, `shippingFee`, `adminFee`, `discountAmount`, `total`, status pembayaran, dan riwayat pengiriman (`shipments` + `shipment_tracking_events`).

## Database dan verifikasi

- `npm run build` menjalankan `eslint src && tsc`.
- `npm run db:generate` membuat migrasi Drizzle dari `src/db/schema.ts`; `npm run db:migrate` menerapkannya; `npm run db:seed` mengisi data contoh (bukan mekanisme reset password akun lama).
- Untuk database lama, terapkan [SQL penghapusan stok](supabase/schema-changes/20261217_remove_book_stock.sql) setelah backend baru berjalan.
- Jaga sinkronisasi `src/db/schema.ts` dengan Supabase (`fgizgwliobuhnjmvgqxb`), pertahankan RLS + policy `backend_only_deny_client` di seluruh 21 tabel `public`, dan jalankan pemeriksaan `get_issues` Supabase setiap kali mengubah skema.
- `npm run test:routes` membangun aplikasi lalu menguji **`50` route unik `/api/v1`** terhadap database dalam transaksi yang di-rollback. Route `POST /submissions/public`, `POST /admin/uploads/*`, dan SSE `/admin/submissions/stream` diuji secara terpisah karena melibatkan penyimpanan objek/stream terbuka.
