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
  orders,
  submissions,
  users,
} from "../db/schema";
import { endOfDay, startOfDay } from "../lib/helpers";
import { requireOrderByIdentifier } from "../lib/order-helpers";
import { getPagination, paginationMeta } from "../lib/pagination";
import { serializeOrders } from "../lib/serializers";
import type { AdminOrderListQuery } from "../validators/schemas.js";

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

  const [[{ value: total }], rows] = await Promise.all([
    db.select({ value: count() }).from(orders).where(where),
    db
      .select()
      .from(orders)
      .where(where)
      .orderBy(desc(orders.createdAt))
      .limit(limit)
      .offset(offset),
  ]);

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

export async function getAdminStats(_req: Request, res: Response) {
  const [
    orderStats,
    revenueStats,
    bookStats,
    userStats,
    submissionStats,
    recentOrders,
  ] = await Promise.all([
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
    db.select().from(orders).orderBy(desc(orders.createdAt)).limit(5),
  ]);

  res.json({
    success: true,
    message: "Statistik admin berhasil diambil.",
    data: {
      totalOrders: Number(orderStats[0]?.value ?? 0),
      totalRevenue: Number(revenueStats[0]?.value ?? 0),
      totalBooks: Number(bookStats[0]?.value ?? 0),
      totalUsers: Number(userStats[0]?.value ?? 0),
      pendingSubmissions: Number(submissionStats[0]?.value ?? 0),
      recentOrders: await serializeOrders(recentOrders),
    },
  });
}
