# LPPM-BE Agent Guidelines

Seluruh dokumentasi backend bersifat mandiri di dalam repository ini. Sebelum memodifikasi kode, baca [README.md](./README.md) serta dokumentasi di `docs/`:
- [docs/01-arsitektur.md](./docs/01-arsitektur.md) — Peta folder (`src/core/`, `src/routes/`, `src/modules/`), tech stack, dan alur request.
- [docs/02-kontrak-api.md](./docs/02-kontrak-api.md) — Prefix `/api/v1`, siklus status, format respons, dan daftar lengkap endpoint (termasuk 50 route teruji).
- [docs/03-database-dan-storage.md](./docs/03-database-dan-storage.md) — Relasi 21 tabel Drizzle/Supabase, RLS, indeks `pg_trgm`, pool, dan bucket Storage.
- [docs/04-panduan-maintenance.md](./docs/04-panduan-maintenance.md) — Setup lokal, checklist verifikasi, dan changelog backend.

## Aturan Wajib Backend & Database
1. **Konfigurasi Environment (`src/core/env.ts`):**
   - Seluruh variabel environment divalidasi dengan Zod di `src/core/env.ts`. Jangan memanggil `dotenv.config()` atau membaca `process.env` langsung di modul lain (kecuali `drizzle.config.ts` untuk CLI migrasi).
2. **Arsitektur Modular (`src/core/`, `src/routes/index.ts`, `src/modules/*`):**
   - Infrastruktur lintas domain (`env.ts`, `constants.ts`, `http/`, `security/`, `storage/`, `middleware/`, `utils/`, `types/express.d.ts`) ditempatkan di `src/core/`.
   - Setiap domain bisnis (`auth`, `account`, `catalog`, `cart`, `orders`, `submissions`, `admin`) berdiri mandiri di `src/modules/<domain>/` dan seluruh routing dirangkai oleh aggregator tipis `src/routes/index.ts`.
3. **Prefix & Parser HTTP (`src/app.ts`, `src/routes/index.ts`):**
   - Seluruh endpoint berada di bawah prefix **`/api/v1`** dan menggunakan `PATCH` (bukan `PUT`) untuk pembaruan parsial.
   - Parser JSON global dibatasi `2mb`; tiga route unggahan base64 besar (`/api/v1/submissions/public` `35mb`, `/api/v1/admin/uploads/product-images` `25mb`, `/api/v1/admin/uploads/product-preview` `36mb`) wajib di-*bypass* dari parser `2mb` di `src/app.ts`.
   - Pada Express 5, `req.query` bersifat read-only; middleware `validate` menempatkan query tervalidasi di `res.locals.query`.
4. **Pool Koneksi (`src/db/index.ts`):**
   - Jangan menurunkan `max` ke `1`; default saat ini `8` (dev) / `10` (prod) atau `DATABASE_POOL_MAX`, dengan `prepare: false` agar aman untuk PgBouncer / Supavisor.
5. **Auth Middleware & Cache (`src/core/middleware/auth.ts`):**
   - `requireAuth` memakai `authUserCache` in-memory TTL `60_000 ms` (max `1000` entri). Setiap mutasi akun/email/password/role wajib memanggil `primeAuthUserCache` atau `invalidateAuthUserCache`.
6. **Anti-Waterfall Query:**
   - Gunakan `Promise.all` untuk `count()` + `rows` serta relasi anak di `*.serializer.ts`. Filter relasi wajib menggunakan subquery `inArray` daripada pre-query terpisah.
7. **Supabase Database, Storage & Keamanan RLS (`src/db/schema.ts`, `src/core/storage/supabase-storage.ts`):**
   - Jaga sinkronisasi antara `src/db/schema.ts` (21 tabel `public`, termasuk kolom `books.preview_*` dan `submission_assets.is_preview`) dengan migrasi di project Supabase `ecommerce` (`fgizgwliobuhnjmvgqxb`), lalu periksa via `get_issues` Supabase.
   - Bucket Supabase Storage aktif: `pengajuan-media` (lampiran gambar produk `JPG/PNG/WEBP` & dokumen preview `PDF` pengajuan) dan `produk-media` (gambar produk & dokumen preview produk `PDF`).
   - Semua 21 tabel `public` mengaktifkan RLS (`ENABLE ROW LEVEL SECURITY`) dengan policy eksplisit `backend_only_deny_client`. Jangan menonaktifkan RLS atau membuka akses langsung `anon`/`authenticated` tanpa policy otorisasi penuh.
   - Gunakan index GIN `pg_trgm` (`extensions.gin_trgm_ops`) untuk kolom baru yang dicari dengan `ilike '%...%'`.
8. **Aturan Bisnis Pesanan & Keranjang:**
   - Status pesanan bersifat **otomatis dari sistem** (checkout → `pending_payment`; bayar `POST /orders/:id/pay` → `paid` + inisialisasi `shipments` & `shipment_tracking_events`); jangan menambah endpoint mutasi status manual untuk admin.
   - Keranjang (`/cart*`) dan pembuatan pesanan (`/orders`) selalu merujuk harga terkini dan status `published` dari tabel `books`.
9. **Git Remote:**
   - Push hanya ke `origin` branch `main` (`https://github.com/masuden0000/hr42-LPPM-BE.git`), jangan membuat branch lain dan jangan push/PR ke `upstream` kecuali diminta.

## Verifikasi & Dokumentasi Sebelum Selesai (Wajib)
1. **Build & Lint:** `npm run build` (`eslint src && tsc`).
2. **Uji Integrasi API:** `npm run test:routes` (`50` route unik `/api/v1` dalam transaksi rollback) dan verifikasi `GET http://localhost:8001/api/v1/health`.
3. **Update Dokumentasi (Wajib setiap ada perubahan kode signifikan):**
   - Perbarui [README.md](./README.md) dan dokumen relevan di [docs/](./docs/01-arsitektur.md) (`01-arsitektur.md`, `02-kontrak-api.md`, `03-database-dan-storage.md`, serta **Riwayat Perubahan** di `04-panduan-maintenance.md`) setiap kali menambah/mengubah endpoint `/api/v1`, skema Drizzle/Supabase, bucket Storage, aturan validasi Zod, atau struktur/tech stack.
