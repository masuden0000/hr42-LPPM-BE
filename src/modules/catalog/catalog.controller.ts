import { and, asc, count, desc, eq, gt, inArray, sql, sum } from "drizzle-orm";
import type { Request, Response } from "express";

import { getPagination, paginationMeta } from "../../core/http/pagination";
import { db } from "../../db";
import { bookDiscounts, books, categories, orderItems, orders, payments } from "../../db/schema";
import { serializeBooks } from "./book.serializer";
import {
  buildBookConditions,
  requireBookByIdentifier,
  sortExpression,
} from "./catalog.helpers";
import type { BookListQuery } from "./catalog.schema";

export async function listBooks(req: Request, res: Response) {
  const query = res.locals.query as BookListQuery;
  const { page, limit, offset } = getPagination(query);
  const where = buildBookConditions(query, true);

  const [[{ value: total }], rows] = await Promise.all([
    db.select({ value: count() }).from(books).where(where),
    db
      .select()
      .from(books)
      .where(where)
      .orderBy(sortExpression(query.sort), asc(books.id))
      .limit(limit)
      .offset(offset),
  ]);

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

export async function getBookCollections(_req: Request, res: Response) {
  const published = eq(books.status, "published");
  const limit = 8;
  // A payment subquery counts each order item once even if several payment rows exist,
  // while excluding failed or unpaid orders.
  const paidOrderIds = db
    .select({ id: payments.orderId })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .where(
      and(
        eq(payments.status, "paid"),
        inArray(orders.status, [
          "paid",
          "menunggu_pengiriman",
          "sedang_dikirim",
          "selesai",
        ]),
      ),
    );
  const sales = db
    .select({ bookId: orderItems.bookId, units: sum(orderItems.qty).as("units") })
    .from(orderItems)
    .where(inArray(orderItems.orderId, paidOrderIds))
    .groupBy(orderItems.bookId)
    .as("book_sales");
  const discountShare = sql`(${bookDiscounts.originalPrice} - ${books.harga})::numeric / NULLIF(${bookDiscounts.originalPrice}, 0)`;

  const [latest, promotions, bestsellers] = await Promise.all([
    db.select().from(books).where(published).orderBy(desc(books.createdAt), asc(books.id)).limit(limit),
    db
      .select({ book: books }).from(books)
      .innerJoin(bookDiscounts, eq(bookDiscounts.bookId, books.id))
      .where(and(published, gt(bookDiscounts.originalPrice, books.harga)))
      .orderBy(desc(discountShare), asc(books.id)).limit(limit),
    db
      .select({ book: books }).from(books)
      .innerJoin(sales, eq(sales.bookId, books.id))
      .where(published)
      .orderBy(desc(sales.units), asc(books.id)).limit(limit),
  ]);

  const promotionsBooks = promotions.map(({ book }) => book);
  const bestsellerBooks = bestsellers.map(({ book }) => book);
  const uniqueBooks = new Map([...latest, ...promotionsBooks, ...bestsellerBooks].map((book) => [book.id, book]));
  const serialized = new Map((await serializeBooks([...uniqueBooks.values()])).map((book) => [book.id, book]));

  res.json({
    success: true,
    message: "Koleksi buku berhasil diambil.",
    data: {
      latest: latest.map((book) => serialized.get(book.id)),
      promotions: promotionsBooks.map((book) => serialized.get(book.id)),
      bestsellers: bestsellerBooks.map((book) => serialized.get(book.id)),
    },
  });
}

export async function listPublicCategories(_req: Request, res: Response) {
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
