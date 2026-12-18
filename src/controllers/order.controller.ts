import { and, count, desc, eq, inArray } from "drizzle-orm";
import type { Request, Response } from "express";

import { CHECKOUT_COURIER } from "../constants";
import { db } from "../db";
import {
  addresses,
  books,
  cartItems,
  carts,
  orderItems,
  orderStatusHistory,
  orders,
  payments,
  shipments,
  shipmentTrackingEvents,
  type BookRow,
} from "../db/schema";

import { config } from 'dotenv';
config({ path: '.env' }); // or .env.local
import { HttpError } from "../lib/http-error";
import {
  generateOrderNumber,
  generateVaNumber,
  requireOrderByIdentifier,
} from "../lib/order-helpers";
import { getPagination, paginationMeta } from "../lib/pagination";
import { serializeOrders } from "../lib/serializers";
import { addressPayloadSchema, type CreateOrderInput, type OrderListQuery } from "../validators/schemas.js";

interface OrderLine {
  bookId: string;
  judul: string;
  penulis: string;
  harga: number;
  qty: number;
  coverUrl: string;
  lineTotal: number;
}

interface AddressSnapshot {
  addressId: string | null;
  recipientName: string;
  recipientPhone: string;
  fullAddress: string;
  province: string;
  city: string;
  postalCode: string;
}

async function resolveAddress(userId: string, input: CreateOrderInput): Promise<AddressSnapshot> {
  if (input.addressId) {
    const [address] = await db
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, input.addressId), eq(addresses.userId, userId)))
      .limit(1);

    if (!address) {
      throw new HttpError(404, "Alamat pengiriman tidak ditemukan.");
    }
    if (!addressPayloadSchema.safeParse(address).success) {
      throw new HttpError(422, "Lengkapi alamat pengiriman sebelum melanjutkan.");
    }

    return {
      addressId: address.id,
      recipientName: address.namaPenerima,
      recipientPhone: address.telepon,
      fullAddress: address.alamatLengkap,
      province: address.provinsi,
      city: address.kota,
      postalCode: address.kodePos,
    };
  }

  if (input.address) {
    return {
      addressId: null,
      recipientName: input.address.namaPenerima,
      recipientPhone: input.address.telepon,
      fullAddress: input.address.alamatLengkap,
      province: input.address.provinsi,
      city: input.address.kota,
      postalCode: input.address.kodePos,
    };
  }

  throw new HttpError(422, "Alamat pengiriman wajib diisi.");
}

function assertPurchasable(book: BookRow | undefined) {
  if (!book || book.status !== "published") {
    throw new HttpError(404, "Salah satu buku pada pesanan tidak ditemukan.");
  }

  return book;
}

async function buildLinesFromPayload(
  items: NonNullable<CreateOrderInput["items"]>,
): Promise<OrderLine[]> {
  const bookRows = await db
    .select()
    .from(books)
    .where(inArray(books.id, items.map((item) => item.bookId)));

  const bookMap = new Map(bookRows.map((book) => [book.id, book]));

  return items.map((item) => {
    const book = assertPurchasable(bookMap.get(item.bookId));
    return {
      bookId: book.id,
      judul: book.judul,
      penulis: book.penulis,
      harga: book.harga,
      qty: item.qty,
      coverUrl: book.coverUrl,
      lineTotal: book.harga * item.qty,
    };
  });
}

async function buildLinesFromCart(userId: string) {
  const [cart] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);

  if (!cart) {
    throw new HttpError(400, "Keranjang belanja kosong.");
  }

  const rows = await db
    .select({ item: cartItems, book: books })
    .from(cartItems)
    .innerJoin(books, eq(cartItems.bookId, books.id))
    .where(eq(cartItems.cartId, cart.id));

  if (rows.length === 0) {
    throw new HttpError(400, "Keranjang belanja kosong.");
  }

  const lines = rows.map(({ item, book }) => {
    assertPurchasable(book);
    return {
      bookId: book.id,
      judul: book.judul,
      penulis: book.penulis,
      harga: book.harga,
      qty: item.qty,
      coverUrl: book.coverUrl,
      lineTotal: book.harga * item.qty,
    };
  });

  return { cartId: cart.id, lines };
}

async function generateUniqueOrderNumber(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = generateOrderNumber();
    const [existing] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.orderNumber, candidate))
      .limit(1);

    if (!existing) {
      return candidate;
    }
  }

  return `ORD-${Date.now()}`;
}

export async function createOrder(req: Request, res: Response) {
  const input = req.body as CreateOrderInput;
  const user = req.user!;

  const address = await resolveAddress(user.id, input);
  const fromCart = input.items ? null : await buildLinesFromCart(user.id);
  const lines = input.items
    ? await buildLinesFromPayload(input.items)
    : (fromCart?.lines ?? []);

  if (lines.length === 0) {
    throw new HttpError(400, "Tidak ada item yang dapat dipesan.");
  }

  const subtotal = lines.reduce((total, line) => total + line.lineTotal, 0);
  const shippingFee = Number(process.env.SHIPPING_FEE);
  const adminFee = Number(process.env.ADMIN_FEE);
  if (![shippingFee, adminFee].every(fee => Number.isSafeInteger(fee) && fee >= 0)) {
    throw new Error("Konfigurasi ongkir atau biaya admin tidak valid.");
  }
  const total = subtotal + shippingFee + adminFee;

  const orderNumber = await generateUniqueOrderNumber();
  const vaNumber = generateVaNumber(input.paymentMethod);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const created = await db.transaction(async (tx) => {
    const [order] = await tx
      .insert(orders)
      .values({
        orderNumber,
        userId: user.id,
        status: "pending_payment",
        subtotal,
        shippingFee,
        courierName: CHECKOUT_COURIER,
        adminFee,
        discountTotal: 0,
        total,
        paymentMethod: input.paymentMethod,
        vaNumber,
        addressId: address.addressId,
        recipientName: address.recipientName,
        recipientPhone: address.recipientPhone,
        fullAddress: address.fullAddress,
        province: address.province,
        city: address.city,
        postalCode: address.postalCode,
        customerName: user.nama,
        customerEmail: user.email,
      })
      .returning();

    await tx.insert(orderItems).values(
      lines.map((line) => ({
        orderId: order.id,
        bookId: line.bookId,
        judul: line.judul,
        penulis: line.penulis,
        harga: line.harga,
        qty: line.qty,
        coverUrl: line.coverUrl,
        lineTotal: line.lineTotal,
      })),
    );

    await tx.insert(payments).values({
      orderId: order.id,
      method: input.paymentMethod,
      vaNumber,
      amount: total,
      status: "pending",
      expiresAt,
    });

    await tx.insert(orderStatusHistory).values({
      orderId: order.id,
      status: "pending_payment",
      note: "Pesanan dibuat dan menunggu pembayaran.",
      changedBy: user.id,
    });

    // Mirrors the frontend: the cart is cleared as soon as the pending order
    // is created, before the payment page is shown.
    if (fromCart) {
      await tx.delete(cartItems).where(eq(cartItems.cartId, fromCart.cartId));
    }

    return order;
  });

  const [serialized] = await serializeOrders([created]);

  res.status(201).json({
    success: true,
    message: "Pesanan berhasil dibuat.",
    data: serialized,
  });
}

export async function listOrders(req: Request, res: Response) {
  const query = res.locals.query as OrderListQuery;
  const user = req.user!;
  const { page, limit, offset } = getPagination(query);

  const conditions = [eq(orders.userId, user.id)];
  if (query.status) {
    conditions.push(eq(orders.status, query.status));
  }

  const where = and(...conditions);

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(orders)
    .where(where);

  const rows = await db
    .select()
    .from(orders)
    .where(where)
    .orderBy(desc(orders.createdAt))
    .limit(limit)
    .offset(offset);

  res.json({
    success: true,
    message: "Daftar pesanan berhasil diambil.",
    data: await serializeOrders(rows),
    meta: paginationMeta(page, limit, Number(total)),
  });
}

export async function getOrderDetail(req: Request<{ id: string }>, res: Response) {
  const order = await requireOrderByIdentifier(req.params.id);

  if (req.user!.role !== "admin" && order.userId !== req.user!.id) {
    throw new HttpError(404, "Pesanan tidak ditemukan.");
  }

  const [serialized] = await serializeOrders([order]);

  res.json({
    success: true,
    message: "Detail pesanan berhasil diambil.",
    data: serialized,
  });
}

export async function payOrder(req: Request<{ id: string }>, res: Response) {
  const order = await requireOrderByIdentifier(req.params.id);

  if (order.userId !== req.user!.id) {
    throw new HttpError(404, "Pesanan tidak ditemukan.");
  }

  if (!["pending_payment", "menunggu_pembayaran"].includes(order.status)) {
    throw new HttpError(409, "Pesanan tidak dapat dibayar pada status saat ini.");
  }

  await db.transaction(async (tx) => {
    // Lock the order to prevent duplicate payment confirmations.
    const [locked] = await tx.select().from(orders).where(eq(orders.id, order.id)).for("update");
    if (!locked || !["pending_payment", "menunggu_pembayaran"].includes(locked.status)) {
      throw new HttpError(409, "Pesanan sudah diproses.");
    }
    const now = new Date();

    await tx
      .update(orders)
      .set({
        status: "paid",
        paidAt: now,
        updatedAt: now,
        courierName: locked.courierName ?? CHECKOUT_COURIER,
      })
      .where(eq(orders.id, order.id));

    await tx
      .update(payments)
      .set({ status: "paid", paidAt: now })
      .where(eq(payments.orderId, order.id));

    const [shipment] = await tx
      .insert(shipments)
      .values({ orderId: order.id, status: "awaiting_pickup" })
      .onConflictDoUpdate({
        target: shipments.orderId,
        set: { status: "awaiting_pickup", updatedAt: now },
      })
      .returning({ id: shipments.id });

    await tx.insert(shipmentTrackingEvents).values({
      shipmentId: shipment.id,
      status: "awaiting_pickup",
      description: "Pembayaran terverifikasi. Pesanan sedang disiapkan untuk pengiriman.",
      location: "LPPM UPNVJ Press",
      occurredAt: now,
    });

    await tx.insert(orderStatusHistory).values({
      orderId: order.id,
      status: "paid",
      note: "Pembayaran berhasil dikonfirmasi.",
      changedBy: req.user!.id,
    });
  });

  const [updated] = await db.select().from(orders).where(eq(orders.id, order.id)).limit(1);
  const [serialized] = await serializeOrders([updated]);

  res.json({
    success: true,
    message: "Pembayaran berhasil dikonfirmasi.",
    data: serialized,
  });
}
