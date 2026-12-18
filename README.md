# LPPM Store — Blueprint Backend

Dokumentasi arsitektur, tech stack, kontrak API, dan panduan perawatan backend **LPPM Store (UPNVJ Press)** di dalam repo `LPPM-BE`. Baca juga [aturan agent](AGENTS.md) sebelum mengubah kode.

## Indeks Dokumentasi (`docs/`)

| Dokumen | Fokus Bahasan |
| --- | --- |
| [docs/01-arsitektur.md](docs/01-arsitektur.md) | Tech stack, alur request HTTP end-to-end, dan peta folder `src/` (`core/`, `db/`, `routes/`, `modules/`) |
| [docs/02-kontrak-api.md](docs/02-kontrak-api.md) | Prefix `/api/v1`, format respons, siklus status domain, contoh payload, dan daftar endpoint (50 route teruji) |
| [docs/03-database-dan-storage.md](docs/03-database-dan-storage.md) | ERD 21 tabel PostgreSQL (`src/db/schema.ts`), RLS `backend_only_deny_client`, indeks `pg_trgm`, bucket Storage, dan benchmark DB |
| [docs/04-panduan-maintenance.md](docs/04-panduan-maintenance.md) | Konfigurasi `.env`, perintah verifikasi wajib, checklist PR/perubahan, dan changelog |

## Tech Stack Ringkas

- **API Server:** Node.js `20+`, Express `5.2.1`, TypeScript `5.9.3`, Zod `4.3.6`
- **Database & Storage:** PostgreSQL `17.11` (Supabase `ap-southeast-2`), Drizzle ORM `0.45.4`, `postgres.js` (`max = 8/10`, `prepare: false`), Supabase Storage (`pengajuan-media`, `produk-media`)
- **Keamanan & Performa:** `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `authUserCache` TTL `60s`, query paralel `Promise.all`, GIN `pg_trgm`

## Menjalankan & Memverifikasi Secara Cepat

1. Jalankan `npm ci` dan siapkan `.env` (rincian variabel ada di [docs/04-panduan-maintenance.md](docs/04-panduan-maintenance.md)).
2. Jalankan `npm run dev` untuk development atau `npm run build` lalu `npm run start` untuk runtime terkompilasi pada port `8001`.
3. Periksa health check: `GET http://localhost:8001/api/v1/health`.
4. Jalankan suite integrasi route: `npm run test:routes` (`50` route unik `/api/v1` dalam transaksi rollback DB nyata).
