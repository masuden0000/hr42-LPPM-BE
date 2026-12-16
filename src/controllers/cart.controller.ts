import { and, asc, eq } from "drizzle-orm";
import type { Request, Response } from "express";

import { db } from "../db";
import { books, cartItems, carts, type CartRow } from "../db/schema";
import { HttpError } from "../lib/http-error";
import { serializeBooks } from "../lib/serializers";
import type { AddCartItemInput, UpdateCartItemInput } from "../validators/schemas.js";

async function getOrCreateCart(userId: string): Promise<CartRow> {
  const [existing] = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);

  if (existing) {
    return existing;
  }

  const [created] = await db
    .insert(carts)
    .values({ userId })
    .onConflictDoNothing()
    .returning();

  if (created) {
    return created;
  }

  const [row] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);

  if (!row) {
    throw new HttpError(500, "Gagal membuat keranjang belanja.");
  }

  return row;
}

async function findCartItem(cartId: string, bookId: string) {
  const [item] = await db
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cartId), eq(cartItems.bookId, bookId)))
    .limit(1);

  return item;
}

async function buildCartResponse(userId: string) {
  const cart = await getOrCreateCart(userId);

  const rows = await db
    .select({ item: cartItems, book: books })
    .from(cartItems)
    .innerJoin(books, eq(cartItems.bookId, books.id))
    .where(eq(cartItems.cartId, cart.id))
    .orderBy(asc(cartItems.createdAt));

  const serializedBooks = await serializeBooks(rows.map((row) => row.book));
  const bookMap = new Map(serializedBooks.map((book) => [book.id, book]));

  const items = rows.map((row) => ({
    bookId: row.item.bookId,
    qty: row.item.qty,
    hargaSnapshot: row.item.hargaSnapshot,
    book: bookMap.get(row.item.bookId),
  }));

  return {
    id: cart.id,
    items,
    totalItems: items.reduce((total, item) => total + item.qty, 0),
    subtotal: items.reduce(
      (total, item) => total + item.hargaSnapshot * item.qty,
      0,
    ),
  };
}

export async function getCart(req: Request, res: Response) {
  res.json({
    success: true,
    message: "Keranjang belanja berhasil diambil.",
    data: await buildCartResponse(req.user!.id),
  });
}

export async function addCartItem(req: Request, res: Response) {
  const { bookId, qty } = req.body as AddCartItemInput;
  const cart = await getOrCreateCart(req.user!.id);

  const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);

  if (!book || book.status !== "published") {
    throw new HttpError(404, "Buku tidak ditemukan.");
  }

  if (book.stok <= 0) {
    throw new HttpError(409, "Stok buku ini habis.");
  }

  const existing = await findCartItem(cart.id, bookId);

  if ((existing?.qty ?? 0) + qty > book.stok) {
    throw new HttpError(409, "Jumlah melebihi stok tersedia.");
  }

  if (existing) {
    await db
      .update(cartItems)
      .set({ qty: existing.qty + qty, updatedAt: new Date() })
      .where(eq(cartItems.id, existing.id));
  } else {
    await db.insert(cartItems).values({
      cartId: cart.id,
      bookId,
      qty,
      hargaSnapshot: book.harga,
    });
  }

  res.status(201).json({
    success: true,
    message: "Buku ditambahkan ke keranjang.",
    data: await buildCartResponse(req.user!.id),
  });
}

export async function updateCartItem(req: Request<{ bookId: string }>, res: Response) {
  const { bookId } = req.params;
  const { qty } = req.body as UpdateCartItemInput;
  const cart = await getOrCreateCart(req.user!.id);

  const existing = await findCartItem(cart.id, bookId);

  if (!existing) {
    throw new HttpError(404, "Item keranjang tidak ditemukan.");
  }

  if (qty === 0) {
    await db.delete(cartItems).where(eq(cartItems.id, existing.id));
    res.json({
      success: true,
      message: "Buku dihapus dari keranjang.",
      data: await buildCartResponse(req.user!.id),
    });
    return;
  }

  const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);

  if (!book) {
    throw new HttpError(404, "Buku tidak ditemukan.");
  }

  if (qty > book.stok) {
    throw new HttpError(409, "Jumlah melebihi stok tersedia.");
  }

  await db
    .update(cartItems)
    .set({ qty, updatedAt: new Date() })
    .where(eq(cartItems.id, existing.id));

  res.json({
    success: true,
    message: "Jumlah item berhasil diperbarui.",
    data: await buildCartResponse(req.user!.id),
  });
}

export async function removeCartItem(req: Request<{ bookId: string }>, res: Response) {
  const { bookId } = req.params;
  const cart = await getOrCreateCart(req.user!.id);

  const existing = await findCartItem(cart.id, bookId);

  if (!existing) {
    throw new HttpError(404, "Item keranjang tidak ditemukan.");
  }

  await db.delete(cartItems).where(eq(cartItems.id, existing.id));

  res.json({
    success: true,
    message: "Buku dihapus dari keranjang.",
    data: await buildCartResponse(req.user!.id),
  });
}

export async function clearCart(req: Request, res: Response) {
  const cart = await getOrCreateCart(req.user!.id);

  await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));

  res.json({
    success: true,
    message: "Keranjang belanja dikosongkan.",
    data: await buildCartResponse(req.user!.id),
  });
}
