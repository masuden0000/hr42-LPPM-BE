import { and, asc, count, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import type { Request, Response } from "express";

import { db } from "../db";
import { books, categories } from "../db/schema";
import { getPagination, paginationMeta } from "../lib/pagination";
import { serializeBooks } from "../lib/serializers";
import { requireBookByIdentifier } from "../lib/catalog-helpers";
import type { BookListQuery } from "../validators/schemas.js";

function sortExpression(sort: BookListQuery["sort"]) {
  switch (sort) {
    case "termurah":
      return asc(books.harga);
    case "termahal":
      return desc(books.harga);
    case "judul":
      return asc(books.judul);
    case "terbaru":
    default:
      return desc(books.createdAt);
  }
}

async function buildBookConditions(query: BookListQuery, onlyPublished: boolean) {
  const conditions: SQL[] = [];

  if (onlyPublished) {
    conditions.push(eq(books.status, "published"));
  } else if (query.status) {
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
    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(sql`lower(${categories.nama}) = ${query.kategori.toLowerCase()}`)
      .limit(1);

    // Unknown category simply yields no results.
    conditions.push(category ? eq(books.categoryId, category.id) : sql`false`);
  }

  return conditions.length > 0 ? and(...conditions)! : undefined;
}

export async function listBooks(req: Request, res: Response) {
  const query = res.locals.query as BookListQuery;
  const { page, limit, offset } = getPagination(query);
  const where = await buildBookConditions(query, true);

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(books)
    .where(where);

  const rows = await db
    .select()
    .from(books)
    .where(where)
    .orderBy(sortExpression(query.sort))
    .limit(limit)
    .offset(offset);

  res.json({
    success: true,
    message: "Daftar buku berhasil diambil.",
    data: await serializeBooks(rows),
    meta: paginationMeta(page, limit, Number(total)),
  });
}

export async function getBookDetail(req: Request<{ id: string }>, res: Response) {
  const book = await requireBookByIdentifier(req.params.id);

  if (book.status !== "published") {
    // Do not leak drafts/archives through the public catalog endpoint.
    res.status(404).json({ success: false, message: "Buku tidak ditemukan." });
    return;
  }

  const [serialized] = await serializeBooks([book]);

  res.json({
    success: true,
    message: "Detail buku berhasil diambil.",
    data: serialized,
  });
}

export async function listCategories(_req: Request, res: Response) {
  const rows = await db
    .select({
      id: categories.id,
      nama: categories.nama,
      deskripsi: categories.deskripsi,
      totalBuku: count(books.id),
    })
    .from(categories)
    .leftJoin(books, and(eq(books.categoryId, categories.id), eq(books.status, "published")))
    .groupBy(categories.id)
    .orderBy(asc(categories.nama));

  res.json({
    success: true,
    message: "Daftar kategori berhasil diambil.",
    data: rows.map((row) => ({
      ...row,
      totalBuku: Number(row.totalBuku),
    })),
  });
}
