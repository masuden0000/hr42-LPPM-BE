import { z } from "zod";

import {
  CHECKOUT_PAYMENT_METHOD,
  MAX_ORDER_ITEM_QUANTITY,
  ORDER_STATUS_VALUES,
} from "../../core/constants";
import {
  optionalDateString,
  paginationQuerySchema,
} from "../../core/http/validation";
import { addressPayloadSchema } from "../account/account.schema";

export const createOrderSchema = z
  .object({
    paymentMethod: z.literal(CHECKOUT_PAYMENT_METHOD, {
      error: "Gunakan BNI Virtual Account untuk pesanan baru.",
    }),
    addressId: z.string().uuid("ID alamat tidak valid.").optional(),
    address: addressPayloadSchema.optional(),
    items: z
      .array(
        z.object({
          bookId: z.string().uuid("ID buku tidak valid."),
          qty: z.coerce.number().int().min(1).max(MAX_ORDER_ITEM_QUANTITY),
        }),
      )
      .min(1)
      .optional(),
  })
  .refine((value) => Boolean(value.addressId ?? value.address), {
    message: "Alamat pengiriman wajib diisi.",
    path: ["address"],
  });

export const orderListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(ORDER_STATUS_VALUES).optional(),
});

export const adminOrderListQuerySchema = orderListQuerySchema.extend({
  q: z.string().trim().optional(),
  startDate: optionalDateString,
  endDate: optionalDateString,
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;
export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;
