# LPPM-BE Agent Guidelines

Untuk konteks sistem penuh (relasi FE ↔ BE ↔ Supabase DB, daftar endpoint, dan histori perubahan), baca `../SSoT.md` dan `../AGENTS.md`.

## Konvensi Backend & Database
- **Pool Koneksi (`src/db/index.ts`):** Jangan menurunkan `max` ke `1`; default saat ini `8` (dev) / `10` (prod) atau `DATABASE_POOL_MAX`, dengan `prepare: false` agar aman untuk PgBouncer / Supavisor.
- **Auth Middleware (`src/middleware/auth.ts`):** `requireAuth` memakai `authUserCache` TTL `60_000 ms`. Pastikan setiap mutasi akun memanggil `primeAuthUserCache` atau `invalidateAuthUserCache`.
- **Anti-Waterfall:** Gunakan `Promise.all` untuk `count()` + `rows` serta child relation di `src/lib/serializers.ts`. Filter relasi sebaiknya menggunakan subquery `inArray` daripada pre-query terpisah.
- **Supabase & Drizzle (`src/db/schema.ts`):**
  - Jaga sinkronisasi antara `src/db/schema.ts` dan migrasi di project Supabase `ecommerce` (`fgizgwliobuhnjmvgqxb`).
  - Semua 21 tabel `public` mengaktifkan RLS dengan policy `backend_only_deny_client`. Jangan membuka akses langsung `anon`/`authenticated` tanpa policy otorisasi yang tepat.
  - Gunakan index GIN `pg_trgm` (`extensions.gin_trgm_ops`) untuk kolom baru yang dicari dengan `ilike '%...%'`.

## Verifikasi Sebelum Selesai
- Build & Lint: `npm run build` (`eslint src && tsc`)
- Health check runtime: `GET http://localhost:8001/api/v1/health`
