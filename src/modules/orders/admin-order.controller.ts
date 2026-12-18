import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  lte,
  or,
  type SQL,
} from "drizzle-orm";
import type { Request, Response } from "express";

import { getPagination, paginationMeta } from "../../core/http/pagination";
import { endOfDay, startOfDay } from "../../core/utils/format";
import { db } from "../../db";
import { orders } from "../../db/schema";
import { requireOrderByIdentifier } from "./order.helpers";
import type { AdminOrderListQuery } from "./order.schema";
import { serializeOrders } from "./order.serializer";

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
