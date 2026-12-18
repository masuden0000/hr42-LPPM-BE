import { inArray } from "drizzle-orm";

import { db } from "../../db";
import {
  bookAuthors,
  bookDiscounts,
  bookImages,
  bookKeywords,
  categories,
  type BookRow,
} from "../../db/schema";
import { formatDateId, uniqueStrings } from "../../core/utils/format";

function roundDimension(value: number | null | undefined): number | undefined {
  if (value === null || value === undefined || Number.isNaN(value)) return undefined;
  return Math.round(value * 100) / 100;
}

export async function serializeBooks(rows: BookRow[]) {
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const categoryIds = uniqueStrings(rows.map((row) => row.categoryId));

  const [categoryRows, authorRows, keywordRows, imageRows, discountRows] = await Promise.all([
    categoryIds.length
      ? db.select().from(categories).where(inArray(categories.id, categoryIds))
      : Promise.resolve([]),
    db.select().from(bookAuthors).where(inArray(bookAuthors.bookId, ids)),
    db.select().from(bookKeywords).where(inArray(bookKeywords.bookId, ids)),
    db.select().from(bookImages).where(inArray(bookImages.bookId, ids)),
    db.select().from(bookDiscounts).where(inArray(bookDiscounts.bookId, ids)),
  ]);

  const categoryMap = new Map(categoryRows.map((row) => [row.id, row.nama]));
  const discountMap = new Map(discountRows.map((row) => [row.bookId, row]));

  const authorsMap = new Map<string, string[]>();
  for (const row of [...authorRows].sort((a, b) => a.urutan - b.urutan)) {
    const list = authorsMap.get(row.bookId) ?? [];
    list.push(row.nama);
    authorsMap.set(row.bookId, list);
  }

  const keywordsMap = new Map<string, string[]>();
  for (const row of keywordRows) {
    const list = keywordsMap.get(row.bookId) ?? [];
    list.push(row.kataKunci);
    keywordsMap.set(row.bookId, list);
  }

  const imagesMap = new Map<string, string[]>();
  for (const row of [...imageRows].sort((a, b) => a.urutan - b.urutan)) {
    const list = imagesMap.get(row.bookId) ?? [];
    list.push(row.url);
    imagesMap.set(row.bookId, list);
  }

  return rows.map((book) => {
    const discount = discountMap.get(book.id);
    const authors = authorsMap.get(book.id) ?? [book.penulis];
    // Use the same ordered gallery in Kelola Produk and on the storefront.
    const images = uniqueStrings([book.coverUrl, ...(imagesMap.get(book.id) ?? [])]);

    return {
      id: book.id,
      slug: book.slug,
      judul: book.judul,
      penulis: book.penulis,
      harga: book.harga,
      coverUrl: images[0] ?? "",
      kategori: book.categoryId ? (categoryMap.get(book.categoryId) ?? "") : "",
      categoryId: book.categoryId,
      status: book.status,
      terakhirDiubah: formatDateId(book.updatedAt),
      updatedAt: book.updatedAt,
      createdAt: book.createdAt,
      deskripsi: book.deskripsi ?? undefined,
      isbn: book.isbn ?? undefined,
      tahunTerbit: book.tahunTerbit ?? undefined,
      berat: roundDimension(book.berat),
      panjang: roundDimension(book.panjang),
      lebar: roundDimension(book.lebar),
      tinggi: roundDimension(book.tinggi),
      kataKunci: keywordsMap.get(book.id) ?? [],
      daftarPenulis: authors,
      gambarProduk: images,
      previewDokumen: book.previewUrl
        ? {
            nama: book.previewNama || "Dokumen Preview",
            tipe: book.previewTipe || "PDF",
            ukuran: book.previewUkuran || "—",
            url: book.previewUrl,
          }
        : null,
      submissionId: book.submissionId,
      discount: discount
        ? {
            originalPrice: discount.originalPrice,
            discountLabel: discount.discountLabel,
          }
        : undefined,
    };
  });
}
