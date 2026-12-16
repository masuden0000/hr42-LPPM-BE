# LPPM-BE Agent Guidelines

Untuk konteks sistem penuh (relasi FE ↔ BE ↔ Supabase DB & Storage, daftar endpoint `/api/v1`, dan histori perubahan), baca `../SSoT.md`, `../AGENTS.md`, `README.md`, dan `docs/DATA-DAN-API.md`.

## Konvensi Backend & Database
- **Prefix & Parser HTTP (`src/app.ts`, `src/routes/index.ts`):**
  - Seluruh endpoint berada di bawah prefix **`/api/v1`** dan menggunakan method `PATCH` (bukan `PUT`) untuk pembaruan parsial.
  - Parser JSON global dibatasi `2mb`; endpoint unggahan base64 besar (`/api/v1/submissions/public` `35mb`, `/api/v1/admin/uploads/product-images` `25mb`, `/api/v1/admin/uploads/product-preview` `36mb`) wajib di-*bypass* dari parser `2mb` di `src/app.ts`.
- **Pool Koneksi (`src/db/index.ts`):** Jangan menurunkan `max` ke `1`; default saat ini `8` (dev) / `10` (prod) atau `DATABASE_POOL_MAX`, dengan `prepare: false` agar aman untuk PgBouncer / Supavisor.
- **Auth Middleware (`src/middleware/auth.ts`):** `requireAuth` memakai `authUserCache` TTL `60_000 ms`. Pastikan setiap mutasi akun/password memanggil `primeAuthUserCache` atau `invalidateAuthUserCache`.
- **Anti-Waterfall:** Gunakan `Promise.all` untuk `count()` + `rows` serta child relation di `src/lib/serializers.ts`. Filter relasi wajib menggunakan subquery `inArray` daripada pre-query terpisah.
- **Supabase Database & Storage (`src/db/schema.ts`, `src/lib/submission-media.ts`):**
  - Jaga sinkronisasi antara `src/db/schema.ts` (termasuk kolom `books.preview_url`, `preview_nama`, `preview_tipe`, `preview_ukuran` dan `submission_assets.is_preview`) dengan migrasi di project Supabase `ecommerce` (`fgizgwliobuhnjmvgqxb`).
  - Bucket Supabase Storage aktif: `pengajuan-media` (lampiran & preview pengajuan publik) dan `produk-media` (gambar produk & dokumen preview produk).
  - Semua 21 tabel `public` mengaktifkan RLS dengan policy `backend_only_deny_client`. Jangan membuka akses langsung `anon`/`authenticated` tanpa policy otorisasi yang tepat.
  - Gunakan index GIN `pg_trgm` (`extensions.gin_trgm_ops`) untuk kolom baru yang dicari dengan `ilike '%...%'`.
- **Git Remote:** Push hanya ke `origin` branch `main` (`https://github.com/masuden0000/hr42-LPPM-BE.git`), jangan ke `upstream` kecuali diminta.

## Verifikasi Sebelum Selesai
- Build & Lint: `npm run build` (`eslint src && tsc`)
- Health check runtime: `GET http://localhost:8001/api/v1/health`
- Pengujian route (opsional, transaksi rollback pada DB uji): `npm run test:routes` (`48` route unik `/api/v1`)
