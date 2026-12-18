# 03 — Skema Database (21 Tabel), Supabase Storage & Keamanan

Dokumen ini memetakan relasi tabel PostgreSQL pada `src/db/schema.ts` (project Supabase `ecommerce` / `fgizgwliobuhnjmvgqxb`, region `ap-southeast-2`), konfigurasi pool koneksi, indeks pencarian, RLS, dan bucket Supabase Storage.

## Relasi Database (21 Tabel `public`)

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

## Detail Penting Skema & Keamanan

- **RLS 21 Tabel `public`:** Seluruh 21 tabel mengaktifkan Row Level Security (`ENABLE ROW LEVEL SECURITY`) dengan policy eksplisit `backend_only_deny_client` agar `anon`/`authenticated` Supabase tidak dapat mengakses tabel secara langsung di luar backend API.
- **Koneksi Pool (`src/db/index.ts`):** `postgres.js` dikonfigurasi dengan `max = 8` (dev) / `10` (prod) atau `DATABASE_POOL_MAX`, serta `prepare: false` agar kompatibel dengan PgBouncer / Supavisor.
- **Indeks Performa:** Seluruh FK memakai index B-tree; kolom pencarian teks (`books`, `orders`, `submissions`) memakai index GIN `pg_trgm` (`extensions.gin_trgm_ops`) untuk mempercepat query `ilike '%...%'`.
- **Snapshot Transaksi:** `orders` menyimpan snapshot alamat penerima dan `order_items` menyimpan snapshot judul, penulis, harga, kuantitas, serta cover agar histori pesanan tetap utuh meskipun katalog atau alamat diubah.
- **Kolom Preview & Pengajuan:**
  - `books` menyimpan `submission_id` opsional serta empat kolom preview (`preview_url`, `preview_nama`, `preview_tipe`, `preview_ukuran`), tanpa kolom `stok` (dihapus via `supabase/schema-changes/20261217_remove_book_stock.sql`).
  - `submission_assets` memiliki kolom `is_preview` (`boolean`, default `false`) untuk membedakan Dokumen Preview (`PDF`) dari lampiran gambar/berkas lainnya.

## Supabase Storage (`src/core/storage/supabase-storage.ts`)

Seluruh unggahan media memakai pola **Direct Upload (*Signed Upload URL*)**: FE mengirim metadata berkas ke endpoint `/sign` / `/sign-upload`, BE memvalidasi format & batas ukuran lalu menerbitkan `signedUrl` + `publicUrl` dari Supabase Storage (`SUPABASE_SERVICE_ROLE_KEY`), dan browser mengunggah biner langsung ke Supabase Storage via HTTP `PUT` (`cache-control: 31536000`).

| Bucket | Penggunaan | Aturan Validasi |
| --- | --- | --- |
| `pengajuan-media` | Berkas pengajuan publikasi (`submissions/<YYYY-MM-DD>/*` & `submissions/previews/<YYYY-MM-DD>/*`) via `/submissions/public/sign-upload` + `/submissions/public` | Maks. 15 file per pengajuan, maks. `25 MB`/file (`JPG/PNG/WEBP` atau `PDF` untuk preview) |
| `produk-media` | Gambar produk (`<YYYY-MM-DD>/*`) & preview PDF (`previews/<YYYY-MM-DD>/*`) via `/admin/uploads/*-sign` | Gambar: 1–10 file, maks. `5 MB`/file (`JPG/PNG/WEBP`); Preview: 1 file maks. `25 MB` (khusus `PDF`) |

## Benchmark Terukur DB & Optimasi Latensi

- **Profil Supabase (`fgizgwliobuhnjmvgqxb`):** `max_connections = 60`, Postgres cache hit ratio `99,94%`, eksekusi SQL internal `0,06–0,38 ms`, RTT lokal → `ap-southeast-2` sekitar `228 ms`.
- **Dampak Optimasi:** Pool `max = 8`, `authUserCache` TTL `60_000 ms` (maks `1000` entri), dan paralelisasi query (`Promise.all`) menurunkan total durasi 5 endpoint paralel admin dari **`12458 ms`** menjadi **`2519 ms`**.
