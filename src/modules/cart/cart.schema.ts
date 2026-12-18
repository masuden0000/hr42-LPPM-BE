import { z } from "zod";

import { MAX_ORDER_ITEM_QUANTITY } from "../../core/constants";

export const addCartItemSchema = z.object({
  bookId: z.string().uuid("ID buku tidak valid."),
  qty: z.coerce.number().int().min(1).max(MAX_ORDER_ITEM_QUANTITY).default(1),
});

export const updateCartItemSchema = z.object({
  qty: z.coerce.number().int().min(0).max(MAX_ORDER_ITEM_QUANTITY),
});

export type AddCartItemInput = z.infer<typeof addCartItemSchema>;
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;
