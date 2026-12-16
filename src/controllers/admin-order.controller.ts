import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sum,
  type SQL,
} from "drizzle-orm";
import type { Request, Response } from "express";

import { db } from "../db";
import {
  books,
  orderStatusHistory,
  orders,
  payments,
  submissions,
  users,
} from "../db/schema";
import { endOfDay, startOfDay } from "../lib/helpers";
import { requireOrderByIdentifier } from "../lib/order-helpers";
import { getPagination, paginationMeta } from "../lib/pagination";
import { serializeOrders } from "../lib/serializers";
import type {
  AdminOrderListQuery,
  UpdateOrderStatusInput,
} from "../validators/schemas.js";

export async function listAdminOrders(req: Request, res: Response) {
  const query = res.locals.query as AdminOrderListQuery;
  const { page, limit, offset } = getPagination(query);
  const conditions: SQL[] = [];

  if (query.status) {
    conditions.push(eq(orders.status, query.status));
  }

  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(orders.orderNumber, pattern),
        ilike(orders.customerName, pattern),
        ilike(orders.customerEmail, pattern),
        ilike(orders.recipientName, pattern),
      )!,
    );
  }

  if (query.startDate) {
    conditions.push(gte(orders.createdAt, startOfDay(query.startDate)));
  }

  if (query.endDate) {
    conditions.push(lte(orders.createdAt, endOfDay(query.endDate)));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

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

export async function getAdminOrder(req: Request<{ id: string }>, res: Response) {
  const order = await requireOrderByIdentifier(req.params.id);
  const [serialized] = await serializeOrders([order]);

  res.json({
    success: true,
    message: "Detail pesanan berhasil diambil.",
    data: serialized,
  });
}

export async function updateOrderStatus(req: Request<{ id: string }>, res: Response) {
  const { status, note } = req.body as UpdateOrderStatusInput;
  const order = await requireOrderByIdentifier(req.params.id);
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(orders)
      .set({
        status,
        updatedAt: now,
        ...(status === "paid" && !order.paidAt ? { paidAt: now } : {}),
      })
      .where(eq(orders.id, order.id));

    if (status === "paid") {
      await tx
        .update(payments)
        .set({ status: "paid", paidAt: order.paidAt ?? now })
        .where(eq(payments.orderId, order.id));
    } else if (status === "gagal") {
      await tx
        .update(payments)
        .set({ status: "failed" })
        .where(eq(payments.orderId, order.id));
    }

    await tx.insert(orderStatusHistory).values({
      orderId: order.id,
      status,
      note: note ?? `Status pesanan diubah oleh admin menjadi ${status}.`,
      changedBy: req.user!.id,
    });
  });

  const [updated] = await db.select().from(orders).where(eq(orders.id, order.id)).limit(1);
  const [serialized] = await serializeOrders([updated]);

  res.json({
    success: true,
    message: "Status pesanan berhasil diperbarui.",
    data: serialized,
  });
}

export async function getAdminStats(_req: Request, res: Response) {
  const [orderStats, revenueStats, bookStats, userStats, submissionStats, lowStockStats] =
    await Promise.all([
      db.select({ value: count() }).from(orders),
      db
        .select({ value: sum(orders.total) })
        .from(orders)
        .where(
          inArray(orders.status, [
            "paid",
            "menunggu_pengiriman",
            "sedang_dikirim",
            "selesai",
          ]),
        ),
      db.select({ value: count() }).from(books),
      db.select({ value: count() }).from(users),
      db
        .select({ value: count() })
        .from(submissions)
        .where(eq(submissions.status, "menunggu")),
      db
        .select({ value: count() })
        .from(books)
        .where(and(eq(books.status, "published"), lte(books.stok, 5))),
    ]);

  const recentOrders = await db
    .select()
    .from(orders)
    .orderBy(desc(orders.createdAt))
    .limit(5);

  res.json({
    success: true,
    message: "Statistik admin berhasil diambil.",
    data: {
      totalOrders: Number(orderStats[0]?.value ?? 0),
      totalRevenue: Number(revenueStats[0]?.value ?? 0),
      totalBooks: Number(bookStats[0]?.value ?? 0),
      totalUsers: Number(userStats[0]?.value ?? 0),
      pendingSubmissions: Number(submissionStats[0]?.value ?? 0),
      lowStockBooks: Number(lowStockStats[0]?.value ?? 0),
      recentOrders: await serializeOrders(recentOrders),
    },
  });
}
