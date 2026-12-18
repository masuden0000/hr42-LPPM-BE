import { randomInt } from "node:crypto";
import { eq } from "drizzle-orm";

import { VA_PREFIX, type PaymentMethod } from "../../core/constants";
import { HttpError } from "../../core/http/http-error";
import { isUuid } from "../../core/utils/format";
import { db } from "../../db";
import { orders } from "../../db/schema";

export function generateOrderNumber(): string {
  return `ORD-${new Date().getFullYear()}-${randomInt(100000, 1000000)}`;
}

export function generateVaNumber(method: PaymentMethod): string {
  return `${VA_PREFIX[method]}${randomInt(100000000, 1000000000)}`;
}

export async function findOrderByIdentifier(identifier: string) {
  const [order] = isUuid(identifier)
    ? await db.select().from(orders).where(eq(orders.id, identifier)).limit(1)
    : await db
        .select()
        .from(orders)
        .where(eq(orders.orderNumber, identifier))
        .limit(1);

  return order;
}

export async function requireOrderByIdentifier(identifier: string) {
  const order = await findOrderByIdentifier(identifier);

  if (!order) {
    throw new HttpError(404, "Pesanan tidak ditemukan.");
  }

  return order;
}
