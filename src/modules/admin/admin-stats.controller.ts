import { count, desc, eq, inArray, sum } from "drizzle-orm";
import type { Request, Response } from "express";

import { db } from "../../db";
import { books, orders, submissions, users } from "../../db/schema";
import { serializeOrders } from "../orders/order.serializer";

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
