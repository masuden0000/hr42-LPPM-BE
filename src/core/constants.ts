/**
 * Enum values are kept in a dependency-free module so both the Drizzle schema
 * and the Zod validators share the exact same source of truth.
 */

export const USER_ROLE_VALUES = ["user", "admin"] as const;

export const PRODUCT_STATUS_VALUES = ["draft", "published", "archived"] as const;

export const SUBMISSION_STATUS_VALUES = ["menunggu", "diproses", "selesai"] as const;

export const PAYMENT_METHOD_VALUES = ["BCA_VA", "BNI_VA", "BRI_VA"] as const;
export const CHECKOUT_PAYMENT_METHOD = "BNI_VA";
export const CHECKOUT_COURIER = "J&T Express Indonesia";

export const PAYMENT_STATUS_VALUES = ["pending", "paid", "expired", "failed"] as const;

/**
 * The frontend uses both "pending_payment" and "menunggu_pembayaran" in
 * different screens. Both are kept so the API can round-trip legacy data.
 */
export const ORDER_STATUS_VALUES = [
  "pending_payment",
  "paid",
  "menunggu_pembayaran",
  "menunggu_pengiriman",
  "sedang_dikirim",
  "selesai",
  "gagal",
] as const;

export type UserRole = (typeof USER_ROLE_VALUES)[number];
export type ProductStatus = (typeof PRODUCT_STATUS_VALUES)[number];
export type SubmissionStatus = (typeof SUBMISSION_STATUS_VALUES)[number];
export type PaymentMethod = (typeof PAYMENT_METHOD_VALUES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUS_VALUES)[number];
export type OrderStatus = (typeof ORDER_STATUS_VALUES)[number];

export const VA_PREFIX: Record<PaymentMethod, string> = {
  BCA_VA: "014",
  BNI_VA: "009",
  BRI_VA: "002",
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  BCA_VA: "BCA Virtual Account",
  BNI_VA: "BNI Virtual Account",
  BRI_VA: "BRI Virtual Account",
};

export const MAX_SAVED_ADDRESSES = 5;
export const MAX_ORDER_ITEM_QUANTITY = 99;
