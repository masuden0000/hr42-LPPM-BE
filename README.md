# LPPM Store — Blueprint Backend

Dokumen ini menjelaskan backend Express dan kontrak data LPPM Store untuk developer dan AI. Baca juga [aturan agent](AGENTS.md). Blueprint frontend ada di [LPPM-FE](../LPPM-FE/README.md) jika repo berada dalam workspace yang sama. Perbarui dokumen ini saat arsitektur, API, atau alur data berubah.

Lihat [Model Data dan Kontrak API](docs/DATA-DAN-API.md) untuk relasi tabel, siklus status, payload dan alur fitur.

## Gambaran sistem

Frontend mengirim HTTP ke Express 5 pada prefix `/api`. Middleware memvalidasi input dan token, controller menjalankan aturan bisnis, Drizzle ORM mengakses PostgreSQL, lalu serializer menyusun respons untuk FE. Database menyimpan pengguna, katalog, pengajuan, keranjang, pesanan, pembayaran, dan pengiriman.

```text
FE → routes → auth / validate → controllers → Drizzle → PostgreSQL
                                      ↘ serializers → JSON → FE
                                      ↘ Storage dan SSE untuk pengajuan
```

## Menjalankan lokal

1. Siapkan Node.js, PostgreSQL yang kompatibel, dan kredensial proyek. Jalankan `npm ci`.
2. Buat file `.env` di root BE. Variabel yang digunakan mencakup `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `NODE_ENV`, `PORT`, `CORS_ORIGINS`, `OTP_TTL_MINUTES`, `SHIPPING_FEE`, dan `ADMIN_FEE`. Gunakan nilai sesuai lingkungan dan simpan rahasia di luar Git.
3. Jalankan `npm run dev`. Server default menggunakan `127.0.0.1:8000`; set `PORT=8001` bila FE diarahkan ke port tersebut.
4. Periksa `GET /api/health`. Untuk build jalankan `npm run build`, lalu `npm start` menjalankan hasil di `dist`.

Pengaturan tambahan mencakup `HOST`, `DATABASE_SSL`, `DATABASE_POOL_MAX`, `BASE_URL`, `MIGRATE_DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, dan `SUPABASE_STORAGE_BUCKET`. Periksa penggunaan dan nilai default dalam kode sebelum konfigurasi deployment. Konfigurasi `DATABASE_SSL` saat ini memeriksa keberadaan string, sehingga nilai `false` sebagai teks tetap dianggap aktif.

## Peta folder

| Lokasi | Tanggung jawab |
| --- | --- |
| `src/index.ts`, `src/app.ts` | Start server, CORS, parser, static uploads, router dan error handler |
| `src/routes/index.ts` | Metode, path, middleware dan controller setiap endpoint |
| `src/validators/schemas.ts` | Validasi Zod untuk body, parameter dan query |
| `src/middleware` | Autentikasi, validasi dan penanganan error |
| `src/controllers` | Aturan bisnis menurut domain |
| `src/db/schema.ts` | Tabel, relasi, index dan enum Drizzle |
| `src/db/index.ts`, `src/db/seed.ts` | Pool database dan data contoh |
| `src/lib` | Serializer, pagination, JWT, helper domain, media dan event |
| `src/constants.ts` | Nilai status dan konstanta bersama schema/validator |
| `tests/routes.cjs` | Pengujian HTTP terintegrasi terhadap database |

## Kontrak HTTP

Respons sukses umumnya berbentuk `{ success, message, data }`. Endpoint daftar berpaginasi juga mengembalikan `meta` dengan `page`, `limit`, `total`, dan `totalPages`. Default pagination adalah 10 item, maksimum 100. Respons error menggunakan `{ success: false, message, errors? }`. Validasi gagal menghasilkan 422, autentikasi gagal 401, akses role ditolak 403, dan beberapa konflik data 409.

Header `Authorization: Bearer <token>` diperlukan untuk endpoint terlindungi. `requireAuth` memverifikasi JWT dan memeriksa pengguna, sedangkan `requireAdmin` memeriksa role `admin`. Cache pengguna berumur 60 detik; mutasi akun harus menggunakan fungsi prime/invalidate yang sesuai. Logout meminta client membuang token. JWT bersifat stateless.

Express 5 memiliki getter `req.query`. Middleware validasi menyimpan query hasil parse di `res.locals.query`; controller yang memakai query tervalidasi harus membacanya dari sana. Schema Zod dan kode route menjadi acuan lengkap field, filter, default, dan batasan.

### Peta endpoint

Semua path berikut diawali `/api`.

| Kelompok | Method dan path |
| --- | --- |
| Health | GET `/health` |
| Auth | POST `/auth/register`, `/auth/login`, `/auth/admin/login`, `/auth/forgot-password`, `/auth/verify-otp`, `/auth/reset-password`, `/auth/logout`; GET `/auth/me` |
| Profil dan alamat | GET/PATCH `/profile`, PATCH `/profile/password`, GET/POST `/addresses`, PUT/DELETE `/addresses/:id` |
| Katalog publik | GET `/books`, `/books/:id`, `/categories` |
| Keranjang | GET/DELETE `/cart`, POST `/cart/items`, PATCH/DELETE `/cart/items/:bookId` |
| Pesanan | GET/POST `/orders`, GET `/orders/:id`, POST `/orders/:id/pay` |
| Pengajuan | POST/GET `/submissions`, GET `/submissions/:id`; POST publik `/public/submissions` |
| Admin produk | GET/POST `/admin/books`, GET/PUT/DELETE `/admin/books/:id`, PATCH `/admin/books/:id/status` |
| Admin kategori | GET/POST `/admin/categories`, PUT/DELETE `/admin/categories/:id` |
| Admin pesanan | GET `/admin/orders`, GET `/admin/orders/:id`, PATCH `/admin/orders/:id/status`, GET `/admin/stats` |
| Admin pengajuan | GET `/admin/submissions`, `/admin/submissions/:id`, `/admin/submissions/stream`; PATCH `/admin/submissions/:id/status`, `/admin/submissions/:id/process` |
| Admin akun | PATCH `/admin/password` |

Route publik tidak memerlukan token. Route profil, alamat, keranjang, pesanan, dan pengajuan pengguna memerlukan login. Seluruh `/admin/*` memerlukan token dengan role admin. Login admin menerima JSON `{ "email": "...", "password": "..." }` dan mengembalikan user serta token.

Contoh respons health

```json
{ "success": true, "message": "LPPM backend is running.", "data": { "timestamp": "2026-12-16T00:00:00.000Z" } }
```

Contoh alur request admin adalah login, ambil `data.token`, lalu kirim token pada header Bearer ketika memanggil `GET /api/admin/books?page=1&limit=10`. Daftar yang diterima ada di `data`; informasi jumlah halaman ada di `meta.totalPages`. Identifier dan isi respons aktual berasal dari database.

## Data dan alur bisnis

- Identitas disimpan di `users`; password di-hash. Status dan role yang diizinkan didefinisikan di `src/constants.ts`.
- Buku memiliki kategori, penulis, kata kunci, gambar dan kemungkinan diskon. Status produk adalah `draft`, `published`, atau `archived`.
- Pengajuan memiliki aset, penulis dan kata kunci. Produk dapat menyimpan hubungan ke pengajuan. Pembuatan produk dan perubahan status perlu mengikuti validasi dan transaksi di controller.
- Pesanan menyimpan snapshot item, alamat, biaya, pembayaran, dan status. Checkout dan pembayaran menggunakan logika di `order.controller.ts`; respons disusun oleh `serializeOrders`.
- Form pengajuan publik menerima JSON hingga 35 MB; pemeriksaan media membatasi 25 MB per file. Storage menggunakan Supabase jika dikonfigurasi, dengan fallback file lokal untuk development. SSE menggunakan event bus dalam proses; koneksi multi-instance memerlukan koordinasi bersama.
- Parser JSON umum dibatasi 2 MB. Origin development default mengizinkan localhost dan 127.0.0.1 port 3000; `CORS_ORIGINS` dapat mengaturnya.

## Database dan verifikasi

`npm run db:generate` membuat migrasi dari schema; `npm run db:migrate` menerapkannya ke database yang dikonfigurasi; `npm run db:seed` menambahkan data contoh. Periksa target database dan isi migrasi sebelum menjalankannya. Seed bukan mekanisme reset password akun yang sudah ada. Konfigurasi Drizzle berada di `drizzle.config.ts`. Skrip `db:reset:dev` menunjuk file yang saat ini tidak tersedia.

Jaga sinkronisasi schema Drizzle dan Supabase, termasuk index serta RLS, sesuai AGENTS. Pertahankan policy `backend_only_deny_client` dan lakukan pemeriksaan Supabase yang diwajibkan setelah perubahan schema. Pool menggunakan `prepare: false`; pemuatan relasi dan query independen diparalelkan bila memungkinkan.

`npm run test:routes` membangun aplikasi dan menjalankan tes HTTP pada database yang dikonfigurasi. Tes menggunakan transaksi yang di-rollback dan mencakup 50 route yang dihitung di skrip. Gunakan database uji untuk menjalankannya. Tes tersebut belum mencakup form publik dan stream SSE; cek kedua alur tersebut secara terpisah saat terkait perubahan. Health check hanya memastikan server merespons, bukan membuktikan seluruh endpoint atau database berfungsi.
