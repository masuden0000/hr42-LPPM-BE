import { desc, inArray } from "drizzle-orm";

import { db } from "../../db";
import {
  orderItems,
  payments,
  shipments,
  shipmentTrackingEvents,
  type OrderRow,
} from "../../db/schema";

export async function serializeOrders(rows: OrderRow[]) {
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);

  const [itemRows, paymentRows, shipmentRows, events] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, ids)),
    db.select().from(payments).where(inArray(payments.orderId, ids)),
    db.select().from(shipments).where(inArray(shipments.orderId, ids)),
    db
      .select()
      .from(shipmentTrackingEvents)
      .where(
        inArray(
          shipmentTrackingEvents.shipmentId,
          db.select({ id: shipments.id }).from(shipments).where(inArray(shipments.orderId, ids)),
        ),
      )
      .orderBy(desc(shipmentTrackingEvents.occurredAt)),
  ]);

  const itemsMap = new Map<string, typeof itemRows>();
  for (const row of itemRows) {
    const list = itemsMap.get(row.orderId) ?? [];
    list.push(row);
    itemsMap.set(row.orderId, list);
  }

  const history = new Map<string, { time: Date; label: string; location?: string }[]>();
  for (const event of events) {
    const list = history.get(event.shipmentId) ?? [];
    list.push({
      time: event.occurredAt,
      label: event.description || event.status,
      location: event.location ?? undefined,
    });
    history.set(event.shipmentId, list);
  }

  const shippingMap = new Map(
    shipmentRows.map((row) => [
      row.orderId,
      {
        status: row.status,
        history: history.get(row.id) ?? [],
      },
    ]),
  );
  const paymentMap = new Map(paymentRows.map((row) => [row.orderId, row]));

  return rows.map((order) => {
    const items = itemsMap.get(order.id) ?? [];
    const payment = paymentMap.get(order.id);
    const firstItem = items[0];

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      items: items.map((item) => ({
        bookId: item.bookId ?? "",
        qty: item.qty,
        hargaSnapshot: item.harga,
        judul: item.judul,
        penulis: item.penulis ?? undefined,
        coverUrl: item.coverUrl ?? undefined,
        lineTotal: item.lineTotal,
      })),
      subtotal: order.subtotal,
      shipping: {
        courier: order.courierName ?? undefined,
        trackingNumber: order.trackingNumber ?? undefined,
        history: [],
        ...shippingMap.get(order.id),
      },
      shippingFee: order.shippingFee,
      adminFee: order.adminFee,
      biayaLayanan: order.adminFee,
      discountTotal: order.discountTotal,
      total: order.total,
      address: {
        id: order.addressId ?? "",
        namaPenerima: order.recipientName,
        telepon: order.recipientPhone,
        alamatLengkap: order.fullAddress,
        provinsi: order.province,
        kota: order.city,
        kodePos: order.postalCode,
      },
      paymentMethod: order.paymentMethod,
      vaNumber: order.vaNumber ?? undefined,
      status: order.status,
      createdAt: order.createdAt,
      paidAt: order.paidAt,
      customerName: order.customerName ?? undefined,
      customerEmail: order.customerEmail ?? undefined,
      firstProductTitle: firstItem?.judul,
      otherProductsCount: Math.max(0, items.length - 1),
      payment: payment
        ? {
            id: payment.id,
            method: payment.method,
            vaNumber: payment.vaNumber,
            amount: payment.amount,
            status: payment.status,
            paidAt: payment.paidAt,
            expiresAt: payment.expiresAt,
          }
        : undefined,
    };
  });
}
