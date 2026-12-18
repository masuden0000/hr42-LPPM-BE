import { eq, sql } from "drizzle-orm";

import { db } from "../db";
import { books, categories, submissions } from "../db/schema";
import { isUuid, slugify } from "./helpers";
import { HttpError } from "./http-error";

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

  // 100 attempts is far more than enough for realistic catalog sizes.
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
