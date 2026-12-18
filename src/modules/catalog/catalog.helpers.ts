import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";

import { HttpError } from "../../core/http/http-error";
import { isUuid, slugify } from "../../core/utils/format";
import { db } from "../../db";
import { books, categories, submissions } from "../../db/schema";
import type { BookListQuery } from "./catalog.schema";

export async function findBookByIdentifier(identifier: string) {
  const condition = isUuid(identifier)
    ? eq(books.id, identifier)
    : eq(books.slug, identifier);

  const [book] = await db.select().from(books).where(condition).limit(1);
  return book;
}

export async function requireBookByIdentifier(identifier: string) {
  const book = await findBookByIdentifier(identifier);

  if (!book) {
    throw new HttpError(404, "Buku tidak ditemukan.");
  }

  return book;
}

export async function resolveCategoryId(
  categoryId?: string | null,
  kategori?: string | null,
): Promise<string> {
  if (categoryId) {
    const [category] = await db
      .select()
      .from(categories)
      .where(eq(categories.id, categoryId))
      .limit(1);

    if (!category) {
      throw new HttpError(404, "Kategori tidak ditemukan.");
    }

    return category.id;
  }

  const nama = kategori?.trim();

  if (!nama) {
    throw new HttpError(422, "Kategori wajib diisi.");
  }

  const [existing] = await db
    .select()
    .from(categories)
    .where(sql`lower(${categories.nama}) = ${nama.toLowerCase()}`)
    .limit(1);

  if (existing) {
    return existing.id;
  }

  // Submissions may reference a category that does not exist in the catalog
  // yet. Creating it keeps the admin "Buat Produk" pre-fill flow working.
  const [created] = await db
    .insert(categories)
    .values({ nama, deskripsi: "" })
    .returning();

  return created.id;
}

export async function resolveSubmissionId(identifier: string): Promise<string> {
  const [submission] = isUuid(identifier)
    ? await db
        .select()
        .from(submissions)
        .where(eq(submissions.id, identifier))
        .limit(1)
    : await db
        .select()
        .from(submissions)
        .where(eq(submissions.kode, identifier))
        .limit(1);

  if (!submission) {
    throw new HttpError(404, "Pengajuan tidak ditemukan.");
  }

  return submission.id;
}

export async function uniqueSlug(judul: string): Promise<string> {
  const base = slugify(judul) || "buku";
  let candidate = base;
  let counter = 1;

  while (counter <= 100) {
    const [existing] = await db
      .select({ id: books.id })
      .from(books)
      .where(eq(books.slug, candidate))
      .limit(1);

    if (!existing) {
      return candidate;
    }

    counter += 1;
    candidate = `${base}-${counter}`;
  }

  return `${base}-${Date.now()}`;
}

export function sortExpression(sort: BookListQuery["sort"]) {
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

export function buildBookConditions(query: BookListQuery, onlyPublished: boolean) {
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
