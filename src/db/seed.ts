import { eq, sql } from "drizzle-orm";

import { db, sqlClient } from "./index.js";
import {
  bookAuthors,
  bookDiscounts,
  bookImages,
  bookKeywords,
  books,
  categories,
  submissionAssets,
  submissionAuthors,
  submissionKeywords,
  submissions,
  users,
} from "./schema.js";
import type { ProductStatus } from "../core/constants";
import { slugify } from "../core/utils/format";
import { hashPassword } from "../core/security/password";

const ADMIN_EMAIL = "admin@upnvj.ac.id";
const ADMIN_PASSWORD = "admin123";

const DEMO_EMAIL = "nadia.puspitasari@example.com";
const DEMO_PASSWORD = "user12345";

const CATEGORY_SEED = [
  {
    nama: "Teknologi & Pendidikan",
    deskripsi: "Karya mengenai teknologi, inovasi, dan pendidikan tinggi.",
  },
  { nama: "Hukum", deskripsi: "Kajian hukum, regulasi, dan kebijakan hukum." },
  {
    nama: "Ekonomi & Bisnis",
    deskripsi: "Ekonomi, kewirausahaan, dan pengelolaan bisnis.",
  },
  {
    nama: "Ilmu Sosial",
    deskripsi: "Kajian sosial, kebijakan publik, dan masyarakat.",
  },
  {
    nama: "Metodologi Penelitian",
    deskripsi: "Metode dan pendekatan penelitian akademik.",
  },
  {
    nama: "Komunikasi",
    deskripsi: "Komunikasi strategis dan media digital.",
  },
];

interface BookSeed {
  judul: string;
  penulis: string;
  harga: number;
  coverUrl: string;
  kategori: string;
  status: ProductStatus;
  isbn: string;
  tahunTerbit: string;
  deskripsi: string;
  kataKunci: string[];
  daftarPenulis: string[];
  gambarProduk: string[];
  discount?: { originalPrice: number; discountLabel: string };
}

const BOOK_SEED: BookSeed[] = [
  {
    judul: "Hukum Siber dan Perlindungan Data Pribadi di Indonesia",
    penulis: "Dr. Siti Rahmawati, S.H., M.H.",
    harga: 148000,
    coverUrl: "/books/book-1.webp",
    kategori: "Hukum",
    status: "published",
    isbn: "978-602-12345-8-9",
    tahunTerbit: "2025",
    deskripsi:
      "Kajian komprehensif mengenai regulasi perlindungan data pribadi dan kejahatan siber di era transformasi digital Indonesia.",
    kataKunci: ["Hukum siber", "Data pribadi", "Regulasi digital"],
    daftarPenulis: ["Dr. Siti Rahmawati, S.H., M.H.", "Ahmad Fauzi, S.H., LL.M."],
    gambarProduk: ["/books/book-1.webp", "/books/book-3.webp"],
  },
  {
    judul: "Pengantar Ekonomi Kreatif dan Kewirausahaan Berkelanjutan",
    penulis: "M. Faisal Akbar, S.E., M.M.",
    harga: 112000,
    coverUrl: "/books/book-2.webp",
    kategori: "Ekonomi & Bisnis",
    status: "published",
    isbn: "978-602-98765-4-3",
    tahunTerbit: "2025",
    deskripsi:
      "Prinsip-prinsip pengembangan kewirausahaan berbasis ekonomi kreatif dan keberlanjutan lingkungan bagi mahasiswa dan pelaku usaha.",
    kataKunci: ["Ekonomi kreatif", "Kewirausahaan", "Bisnis berkelanjutan"],
    daftarPenulis: ["M. Faisal Akbar, S.E., M.M."],
    gambarProduk: ["/books/book-2.webp", "/books/book-8.webp"],
    discount: { originalPrice: 155000, discountLabel: "Diskon 23%" },
  },
  {
    judul: "Metodologi Penelitian Sosial Kontemporer",
    penulis: "Dr. Anisa Lestari, M.A.",
    harga: 135000,
    coverUrl: "/books/book-3.webp",
    kategori: "Metodologi Penelitian",
    status: "archived",
    isbn: "978-623-44556-7-8",
    tahunTerbit: "2025",
    deskripsi:
      "Panduan praktis dan teoritis metode riset kuantitatif dan kualitatif untuk civitas akademika perguruan tinggi.",
    kataKunci: ["Metodologi penelitian", "Riset sosial", "Kualitatif & Kuantitatif"],
    daftarPenulis: ["Dr. Anisa Lestari, M.A."],
    gambarProduk: ["/books/book-3.webp"],
  },
  {
    judul: "Komunikasi Strategis di Era Media Digital",
    penulis: "A. M. Firman, M.I.Kom.",
    harga: 118000,
    coverUrl: "/books/book-4.webp",
    kategori: "Komunikasi",
    status: "archived",
    isbn: "978-623-33445-1-2",
    tahunTerbit: "2024",
    deskripsi:
      "Strategi komunikasi organisasi, kampanye digital, dan pengelolaan reputasi di ruang media sosial.",
    kataKunci: ["Komunikasi strategis", "Media digital", "Reputasi"],
    daftarPenulis: ["A. M. Firman, M.I.Kom."],
    gambarProduk: ["/books/book-4.webp"],
  },
  {
    judul: "Transformasi Digital dalam Pengelolaan Perguruan Tinggi",
    penulis: "Prof. Dr. Ir. Wahyudi, M.Kom.",
    harga: 160000,
    coverUrl: "/books/book-5.webp",
    kategori: "Teknologi & Pendidikan",
    status: "draft",
    isbn: "978-623-93350-1-6",
    tahunTerbit: "2025",
    deskripsi:
      "Buku ini membahas transformasi digital dalam tata kelola perguruan tinggi, mulai dari perencanaan strategis, pengembangan layanan akademik, hingga pemanfaatan data untuk pengambilan keputusan.",
    kataKunci: ["Transformasi digital", "Perguruan tinggi", "Tata kelola"],
    daftarPenulis: [
      "Prof. Dr. Ir. Wahyudi, M.Kom.",
      "Rina Kusumawati, S.E., M.M.",
      "Prof. Dr. Hendra Wijaya, M.Sc.",
    ],
    gambarProduk: ["/books/book-5.webp", "/books/book-1.webp"],
  },
  {
    judul: "Kebijakan Publik: Teori, Analisis, dan Praktik",
    penulis: "Drs. Hendro Wibowo, M.Si.",
    harga: 125000,
    coverUrl: "/books/book-6.webp",
    kategori: "Ilmu Sosial",
    status: "draft",
    isbn: "978-623-11223-3-4",
    tahunTerbit: "2025",
    deskripsi:
      "Pendekatan terpadu formulasi, implementasi, dan evaluasi kebijakan publik di tingkat daerah dan nasional.",
    kataKunci: ["Kebijakan publik", "Tata pemerintahan", "Analisis sosial"],
    daftarPenulis: ["Drs. Hendro Wibowo, M.Si."],
    gambarProduk: ["/books/book-6.webp"],
  },
  {
    judul: "Pengantar Ilmu Komputer & AI",
    penulis: "J. Glenn Brookshear",
    harga: 150000,
    coverUrl: "/books/book-1.webp",
    kategori: "Teknologi & Pendidikan",
    status: "published",
    isbn: "978-623-77889-0-1",
    tahunTerbit: "2025",
    deskripsi:
      "Pengantar komputasi modern, arsitektur sistem, jaringan, serta dasar-dasar kecerdasan buatan untuk pembaca awal.",
    kataKunci: ["Ilmu komputer", "Kecerdasan buatan", "Teknologi"],
    daftarPenulis: ["J. Glenn Brookshear"],
    gambarProduk: ["/books/book-1.webp"],
  },
  {
    judul: "Dasar-Dasar Manajemen Bisnis Modern",
    penulis: "M. K. Hartono",
    harga: 120000,
    coverUrl: "/books/book-2.webp",
    kategori: "Ekonomi & Bisnis",
    status: "published",
    isbn: "978-623-55667-2-3",
    tahunTerbit: "2024",
    deskripsi:
      "Konsep dasar manajemen bisnis modern, mulai dari perencanaan, organisasi, kepemimpinan, hingga pengendalian.",
    kataKunci: ["Manajemen bisnis", "Kepemimpinan", "Strategi"],
    daftarPenulis: ["M. K. Hartono"],
    gambarProduk: ["/books/book-2.webp", "/books/book-8.webp"],
    discount: { originalPrice: 275000, discountLabel: "Diskon 20%" },
  },
];

async function ensureUser(email: string, nama: string, password: string, role: "user" | "admin") {
  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  if (existing) {
    return existing;
  }

  const [created] = await db
    .insert(users)
    .values({
      nama,
      email,
      passwordHash: await hashPassword(password),
      role,
    })
    .returning();

  return created;
}

async function ensureCategory(nama: string, deskripsi: string) {
  const [existing] = await db
    .select()
    .from(categories)
    .where(sql`lower(${categories.nama}) = ${nama.toLowerCase()}`)
    .limit(1);

  if (existing) {
    return existing;
  }

  const [created] = await db.insert(categories).values({ nama, deskripsi }).returning();
  return created;
}

async function seedBook(book: BookSeed, categoryId: string) {
  const slug = slugify(book.judul);

  const [existing] = await db.select().from(books).where(eq(books.slug, slug)).limit(1);

  if (existing) {
    return existing;
  }

  const [created] = await db
    .insert(books)
    .values({
      slug,
      judul: book.judul,
      penulis: book.penulis,
      harga: book.harga,
      coverUrl: book.coverUrl,
      categoryId,
      status: book.status,
      deskripsi: book.deskripsi,
      isbn: book.isbn,
      tahunTerbit: book.tahunTerbit,
      berat: 0.65,
      panjang: 24,
      lebar: 16,
      tinggi: 3,
    })
    .returning();

  await db.insert(bookAuthors).values(
    book.daftarPenulis.map((nama, index) => ({
      bookId: created.id,
      nama,
      urutan: index,
    })),
  );

  if (book.kataKunci.length > 0) {
    await db.insert(bookKeywords).values(
      book.kataKunci.map((kataKunci) => ({ bookId: created.id, kataKunci })),
    );
  }

  await db.insert(bookImages).values(
    book.gambarProduk.map((url, index) => ({
      bookId: created.id,
      url,
      urutan: index,
      isPrimary: index === 0,
    })),
  );

  if (book.discount) {
    await db.insert(bookDiscounts).values({
      bookId: created.id,
      originalPrice: book.discount.originalPrice,
      discountLabel: book.discount.discountLabel,
    });
  }

  return created;
}

async function seedSubmission(
  userId: string,
  input: {
    kode: string;
    judulKarya: string;
    kategori: string;
    penulis: string;
    isbn: string;
    harga: number;
    deskripsi: string;
    kataKunci: string[];
    daftarPenulis: string[];
    aset: Array<{ nama: string; tipe: string; ukuran: string }>;
  },
) {
  const [existing] = await db
    .select()
    .from(submissions)
    .where(eq(submissions.kode, input.kode))
    .limit(1);

  if (existing) {
    return existing;
  }

  const [created] = await db
    .insert(submissions)
    .values({
      kode: input.kode,
      userId,
      judulKarya: input.judulKarya,
      kategori: input.kategori,
      penulis: input.penulis,
      status: "menunggu",
      isbn: input.isbn,
      tahunTerbit: "2025",
      harga: input.harga,
      deskripsi: input.deskripsi,
    })
    .returning();

  await db.insert(submissionAuthors).values(
    input.daftarPenulis.map((nama, index) => ({
      submissionId: created.id,
      nama,
      urutan: index,
    })),
  );

  await db.insert(submissionKeywords).values(
    input.kataKunci.map((kataKunci) => ({ submissionId: created.id, kataKunci })),
  );

  await db.insert(submissionAssets).values(
    input.aset.map((asset, index) => ({
      submissionId: created.id,
      nama: asset.nama,
      tipe: asset.tipe,
      ukuran: asset.ukuran,
      urutan: index,
    })),
  );

  return created;
}

async function main() {
  console.log("[seed] starting...");

  const admin = await ensureUser(ADMIN_EMAIL, "Admin UPNVJ", ADMIN_PASSWORD, "admin");
  const demoUser = await ensureUser(
    DEMO_EMAIL,
    "Nadia Puspitasari",
    DEMO_PASSWORD,
    "user",
  );

  const categoryIds = new Map<string, string>();
  for (const category of CATEGORY_SEED) {
    const row = await ensureCategory(category.nama, category.deskripsi);
    categoryIds.set(category.nama, row.id);
  }

  for (const book of BOOK_SEED) {
    const categoryId = categoryIds.get(book.kategori);
    if (!categoryId) continue;
    await seedBook(book, categoryId);
  }

  await seedSubmission(demoUser.id, {
    kode: "PUB-2025-0084",
    judulKarya: "Transformasi Digital dalam Pengelolaan Perguruan Tinggi",
    kategori: "Teknologi & Pendidikan",
    penulis: "Dr. Andika Pratama, S.Kom., M.T.",
    isbn: "978-623-93350-1-6",
    harga: 148000,
    deskripsi:
      "Buku ini membahas transformasi digital dalam tata kelola perguruan tinggi, mulai dari perencanaan strategis, pengembangan layanan akademik, hingga pemanfaatan data untuk pengambilan keputusan.",
    kataKunci: [
      "Transformasi digital",
      "Perguruan tinggi",
      "Tata kelola",
      "Teknologi pendidikan",
    ],
    daftarPenulis: [
      "Dr. Andika Pratama, S.Kom., M.T.",
      "Rina Kusumawati, S.E., M.M.",
      "Prof. Dr. Hendra Wijaya, M.Sc.",
    ],
    aset: [
      { nama: "Sampul_Depan.png", tipe: "PNG", ukuran: "1.1 MB" },
      { nama: "Gambar_Produk.png", tipe: "PNG", ukuran: "0.9 MB" },
      { nama: "Gambar_Produk2.png", tipe: "PNG", ukuran: "0.6 MB" },
    ],
  });

  await seedSubmission(demoUser.id, {
    kode: "PUB-2025-0033",
    judulKarya: "Hukum Siber dan Perlindungan Data Pribadi di Indonesia",
    kategori: "Hukum",
    penulis: "Dr. Siti Rahmawati, S.H., M.H.",
    isbn: "978-602-12345-8-9",
    harga: 135000,
    deskripsi:
      "Kajian komprehensif mengenai regulasi perlindungan data pribadi dan kejahatan siber di era transformasi digital Indonesia.",
    kataKunci: ["Hukum siber", "Data pribadi", "Regulasi digital"],
    daftarPenulis: [
      "Dr. Siti Rahmawati, S.H., M.H.",
      "Ahmad Fauzi, S.H., LL.M.",
    ],
    aset: [
      { nama: "Sampul_Depan.png", tipe: "PNG", ukuran: "1.2 MB" },
      { nama: "Naskah_Final.pdf", tipe: "PDF", ukuran: "4.5 MB" },
    ],
  });

  console.log("[seed] done.");
  console.log(`[seed] admin: ${ADMIN_EMAIL} / ${ADMIN_PASSWORD} (id ${admin.id})`);
  console.log(`[seed] user : ${DEMO_EMAIL} / ${DEMO_PASSWORD} (id ${demoUser.id})`);
}

main()
  .catch((error) => {
    console.error("[seed] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await sqlClient.end();
  });
