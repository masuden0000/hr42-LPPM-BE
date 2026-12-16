import { and, asc, count, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Request, Response } from "express";

import { db } from "../db";
import {
  bookAuthors,
  bookDiscounts,
  bookImages,
  bookKeywords,
  books,
  categories,
  submissions,
} from "../db/schema";
import {
  requireBookByIdentifier,
  resolveCategoryId,
  resolveSubmissionId,
  uniqueSlug,
} from "../lib/catalog-helpers";
import { HttpError } from "../lib/http-error";
import { getPagination, paginationMeta } from "../lib/pagination";
import { serializeBooks } from "../lib/serializers";
import { storeAdminProductImages, storeAdminProductPreviewFile } from "../lib/submission-media";
import type {
  BookListQuery,
  CreateBookInput,
  UpdateBookInput,
  UpdateBookStatusInput,
  UploadAdminProductMediaInput,
  UploadAdminProductPreviewInput,
} from "../validators/schemas.js";

function sortExpression(sort: BookListQuery["sort"]) {
  switch (sort) {
    case "price_asc":
    case "termurah":
      return asc(books.harga);
    case "price_desc":
    case "termahal":
      return desc(books.harga);
    case "title_asc":
    case "judul":
      return asc(books.judul);
    case "newest":
    case "terbaru":
    default:
      return desc(books.createdAt);
  }
}

function buildAdminConditions(query: BookListQuery) {
  const conditions: SQL[] = [];

  if (query.status) {
    conditions.push(eq(books.status, query.status));
  }

  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(books.judul, pattern),
        ilike(books.penulis, pattern),
        ilike(books.isbn, pattern),
      )!,
    );
  }

  if (query.kategori) {
    conditions.push(
      inArray(
        books.categoryId,
        db
          .select({ id: categories.id })
          .from(categories)
          .where(sql`lower(${categories.nama}) = ${query.kategori.toLowerCase()}`),
      ),
    );
  }

  return conditions.length > 0 ? and(...conditions)! : undefined;
}

export async function listAdminBooks(req: Request, res: Response) {
  const query = res.locals.query as BookListQuery;
  const { page, limit, offset } = getPagination(query);
  const where = buildAdminConditions(query);

  const [[{ value: total }], rows] = await Promise.all([
    db.select({ value: count() }).from(books).where(where),
    db
      .select()
      .from(books)
      .where(where)
      .orderBy(sortExpression(query.sort))
      .limit(limit)
      .offset(offset),
  ]);

  res.json({
    success: true,
    message: "Daftar produk berhasil diambil.",
    data: await serializeBooks(rows),
    meta: paginationMeta(page, limit, Number(total)),
  });
}

export async function getAdminBook(req: Request<{ id: string }>, res: Response) {
  const book = await requireBookByIdentifier(req.params.id);
  const [serialized] = await serializeBooks([book]);

  res.json({
    success: true,
    message: "Detail produk berhasil diambil.",
    data: serialized,
  });
}

export async function createBook(req: Request, res: Response) {
  const payload = req.body as CreateBookInput;

  if (
    (payload.originalPrice !== undefined && payload.discountLabel === undefined) ||
    (payload.originalPrice === undefined && payload.discountLabel !== undefined)
  ) {
    throw new HttpError(422, "originalPrice dan discountLabel harus dikirim bersamaan.");
  }

  const categoryId = await resolveCategoryId(payload.categoryId, payload.kategori);
  const slug = await uniqueSlug(payload.judul);
  const primaryAuthor = payload.daftarPenulis[0];
  const coverUrl = payload.coverUrl ?? payload.gambarProduk[0] ?? "";
  const images =
    payload.gambarProduk.length > 0
      ? payload.gambarProduk
      : coverUrl
        ? [coverUrl]
        : [];
  const submissionId = payload.submissionId
    ? await resolveSubmissionId(payload.submissionId)
    : null;

  const created = await db.transaction(async (tx) => {
    const [book] = await tx
      .insert(books)
      .values({
        slug,
        judul: payload.judul,
        penulis: primaryAuthor,
        harga: payload.harga,
        stok: payload.stok,
        coverUrl,
        categoryId,
        status: payload.status,
        deskripsi: payload.deskripsi,
        isbn: payload.isbn,
        tahunTerbit: payload.tahunTerbit,
        berat: payload.berat,
        panjang: payload.panjang,
        lebar: payload.lebar,
        tinggi: payload.tinggi,
        submissionId,
        previewUrl: payload.previewDokumen?.url ?? null,
        previewNama: payload.previewDokumen?.nama ?? null,
        previewTipe: payload.previewDokumen?.tipe ?? null,
        previewUkuran: payload.previewDokumen?.ukuran ?? null,
      })
      .returning();

    await tx.insert(bookAuthors).values(
      payload.daftarPenulis.map((nama, index) => ({
        bookId: book.id,
        nama,
        urutan: index,
      })),
    );

    if (payload.kataKunci.length > 0) {
      await tx.insert(bookKeywords).values(
        payload.kataKunci.map((kataKunci) => ({
          bookId: book.id,
          kataKunci,
        })),
      );
    }

    if (images.length > 0) {
      await tx.insert(bookImages).values(
        images.map((url, index) => ({
          bookId: book.id,
          url,
          urutan: index,
          isPrimary: index === 0,
        })),
      );
    }

    if (payload.originalPrice !== undefined && payload.discountLabel !== undefined) {
      await tx.insert(bookDiscounts).values({
        bookId: book.id,
        originalPrice: payload.originalPrice,
        discountLabel: payload.discountLabel,
      });
    }

    if (submissionId) {
      await tx
        .update(submissions)
        .set({
          status: "diproses",
          processedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(submissions.id, submissionId));
    }

    return book;
  });

  const [serialized] = await serializeBooks([created]);

  res.status(201).json({
    success: true,
    message: "Produk berhasil ditambahkan.",
    data: serialized,
  });
}

export async function updateBook(req: Request<{ id: string }>, res: Response) {
  const current = await requireBookByIdentifier(req.params.id);
  const payload = req.body as UpdateBookInput;

  const updates: Partial<typeof books.$inferInsert> = { updatedAt: new Date() };

  if (payload.judul !== undefined) {
    updates.judul = payload.judul;
    updates.slug = await uniqueSlug(payload.judul, current.id);
  }

  if (payload.categoryId !== undefined || payload.kategori !== undefined) {
    updates.categoryId = await resolveCategoryId(payload.categoryId, payload.kategori);
  }

  if (payload.deskripsi !== undefined) updates.deskripsi = payload.deskripsi;
  if (payload.isbn !== undefined) updates.isbn = payload.isbn;
  if (payload.tahunTerbit !== undefined) updates.tahunTerbit = payload.tahunTerbit;
  if (payload.harga !== undefined) updates.harga = payload.harga;
  if (payload.stok !== undefined) updates.stok = payload.stok;
  if (payload.status !== undefined) updates.status = payload.status;
  if (payload.berat !== undefined) updates.berat = payload.berat;
  if (payload.panjang !== undefined) updates.panjang = payload.panjang;
  if (payload.lebar !== undefined) updates.lebar = payload.lebar;
  if (payload.tinggi !== undefined) updates.tinggi = payload.tinggi;

  if (payload.gambarProduk !== undefined) {
    updates.coverUrl = payload.coverUrl ?? payload.gambarProduk[0] ?? "";
  } else if (payload.coverUrl !== undefined) {
    updates.coverUrl = payload.coverUrl;
  }

  if (payload.daftarPenulis !== undefined) {
    updates.penulis = payload.daftarPenulis[0];
  }
  if (payload.previewDokumen !== undefined) {
    updates.previewUrl = payload.previewDokumen?.url ?? null;
    updates.previewNama = payload.previewDokumen?.nama ?? null;
    updates.previewTipe = payload.previewDokumen?.tipe ?? null;
    updates.previewUkuran = payload.previewDokumen?.ukuran ?? null;
  }

  if (
    (payload.originalPrice !== undefined && payload.discountLabel === undefined) ||
    (payload.originalPrice === undefined && payload.discountLabel !== undefined)
  ) {
    throw new HttpError(
      422,
      "originalPrice dan discountLabel harus dikirim bersamaan.",
    );
  }

  const updated = await db.transaction(async (tx) => {
    const [book] = await tx
      .update(books)
      .set(updates)
      .where(eq(books.id, current.id))
      .returning();

    if (payload.daftarPenulis !== undefined) {
      await tx.delete(bookAuthors).where(eq(bookAuthors.bookId, book.id));
      if (payload.daftarPenulis.length > 0) {
        await tx.insert(bookAuthors).values(
          payload.daftarPenulis.map((nama, index) => ({
            bookId: book.id,
            nama,
            urutan: index,
          })),
        );
      }
    }

    if (payload.kataKunci !== undefined) {
      await tx.delete(bookKeywords).where(eq(bookKeywords.bookId, book.id));
      if (payload.kataKunci.length > 0) {
        await tx.insert(bookKeywords).values(
          payload.kataKunci.map((kataKunci) => ({
            bookId: book.id,
            kataKunci,
          })),
        );
      }
    }

    if (payload.gambarProduk !== undefined) {
      await tx.delete(bookImages).where(eq(bookImages.bookId, book.id));
      if (payload.gambarProduk.length > 0) {
        await tx.insert(bookImages).values(
          payload.gambarProduk.map((url, index) => ({
            bookId: book.id,
            url,
            urutan: index,
            isPrimary: index === 0,
          })),
        );
      }
    }

    if (payload.originalPrice !== undefined && payload.discountLabel !== undefined) {
      await tx
        .insert(bookDiscounts)
        .values({
          bookId: book.id,
          originalPrice: payload.originalPrice,
          discountLabel: payload.discountLabel,
        })
        .onConflictDoUpdate({
          target: bookDiscounts.bookId,
          set: {
            originalPrice: payload.originalPrice,
            discountLabel: payload.discountLabel,
            updatedAt: new Date(),
          },
        });
    }

    return book;
  });

  const [serialized] = await serializeBooks([updated]);

  res.json({
    success: true,
    message: "Produk berhasil diperbarui.",
    data: serialized,
  });
}

export async function updateBookStatus(req: Request<{ id: string }>, res: Response) {
  const book = await requireBookByIdentifier(req.params.id);
  const { status } = req.body as UpdateBookStatusInput;

  const [updated] = await db
    .update(books)
    .set({ status, updatedAt: new Date() })
    .where(eq(books.id, book.id))
    .returning();

  const [serialized] = await serializeBooks([updated]);

  res.json({
    success: true,
    message: `Status produk diubah menjadi ${status}.`,
    data: serialized,
  });
}

export async function deleteBook(req: Request<{ id: string }>, res: Response) {
  const book = await requireBookByIdentifier(req.params.id);

  await db.delete(books).where(eq(books.id, book.id));

  res.json({ success: true, message: "Produk berhasil dihapus." });
}

export async function uploadAdminProductMedia(req: Request, res: Response) {
  const { files } = req.body as UploadAdminProductMediaInput;
  const urls = await storeAdminProductImages(files);

  res.status(201).json({
    success: true,
    message: "Gambar produk berhasil diunggah.",
    data: { urls },
  });
}

export async function uploadAdminProductPreview(req: Request, res: Response) {
  const { file } = req.body as UploadAdminProductPreviewInput;
  const uploaded = await storeAdminProductPreviewFile(file);

  res.status(201).json({
    success: true,
    message: "Dokumen preview berhasil diunggah.",
    data: uploaded,
  });
}
