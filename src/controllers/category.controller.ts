import { and, asc, count, eq, ne, sql } from "drizzle-orm";
import type { Request, Response } from "express";

import { db } from "../db";
import { books, categories } from "../db/schema";
import { HttpError } from "../lib/http-error";
import type { CategoryPayloadInput, UpdateCategoryInput } from "../validators/schemas.js";

export async function listAdminCategories(_req: Request, res: Response) {
  const rows = await db
    .select({
      id: categories.id,
      nama: categories.nama,
      deskripsi: categories.deskripsi,
      totalBuku: count(books.id),
      createdAt: categories.createdAt,
    })
    .from(categories)
    .leftJoin(books, eq(books.categoryId, categories.id))
    .groupBy(categories.id)
    .orderBy(asc(categories.nama));

  res.json({
    success: true,
    message: "Daftar kategori berhasil diambil.",
    data: rows.map((row) => ({ ...row, totalBuku: Number(row.totalBuku) })),
  });
}

export async function createCategory(req: Request, res: Response) {
  const payload = req.body as CategoryPayloadInput;
  const nama = payload.nama.trim();

  const [existing] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(sql`lower(${categories.nama}) = ${nama.toLowerCase()}`)
    .limit(1);

  if (existing) {
    throw new HttpError(409, "Kategori dengan nama tersebut sudah ada.");
  }

  const [created] = await db
    .insert(categories)
    .values({ nama, deskripsi: payload.deskripsi.trim() })
    .returning();

  res.status(201).json({
    success: true,
    message: "Kategori berhasil ditambahkan.",
    data: created,
  });
}

export async function updateCategory(req: Request<{ id: string }>, res: Response) {
  const { id } = req.params;
  const payload = req.body as UpdateCategoryInput;

  const [category] = await db
    .select()
    .from(categories)
    .where(eq(categories.id, id))
    .limit(1);

  if (!category) {
    throw new HttpError(404, "Kategori tidak ditemukan.");
  }

  if (payload.nama !== undefined) {
    const [duplicate] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          sql`lower(${categories.nama}) = ${payload.nama.toLowerCase()}`,
          ne(categories.id, id),
        ),
      )
      .limit(1);

    if (duplicate) {
      throw new HttpError(409, "Kategori dengan nama tersebut sudah ada.");
    }
  }

  const [updated] = await db
    .update(categories)
    .set({
      ...(payload.nama !== undefined ? { nama: payload.nama.trim() } : {}),
      ...(payload.deskripsi !== undefined
        ? { deskripsi: payload.deskripsi.trim() }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(categories.id, id))
    .returning();

  res.json({
    success: true,
    message: "Kategori berhasil diperbarui.",
    data: updated,
  });
}

export async function deleteCategory(req: Request<{ id: string }>, res: Response) {
  const { id } = req.params;

  const [category] = await db
    .select()
    .from(categories)
    .where(eq(categories.id, id))
    .limit(1);

  if (!category) {
    throw new HttpError(404, "Kategori tidak ditemukan.");
  }

  const [{ value: usedBy }] = await db
    .select({ value: count() })
    .from(books)
    .where(eq(books.categoryId, id));

  if (Number(usedBy) > 0) {
    throw new HttpError(
      400,
      `Kategori "${category.nama}" sedang digunakan oleh produk katalog.`,
    );
  }

  await db.delete(categories).where(eq(categories.id, id));

  res.json({ success: true, message: "Kategori berhasil dihapus." });
}
