import { desc, sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import {
  ORDER_STATUS_VALUES,
  PAYMENT_METHOD_VALUES,
  PAYMENT_STATUS_VALUES,
  PRODUCT_STATUS_VALUES,
  SUBMISSION_STATUS_VALUES,
  USER_ROLE_VALUES,
} from "../constants";

/* -------------------------------------------------------------------------- */
/* Enums                                                                      */
/* -------------------------------------------------------------------------- */

export const userRoleEnum = pgEnum("user_role", USER_ROLE_VALUES);
export const productStatusEnum = pgEnum("product_status", PRODUCT_STATUS_VALUES);
export const submissionStatusEnum = pgEnum("submission_status", SUBMISSION_STATUS_VALUES);
export const paymentMethodEnum = pgEnum("payment_method", PAYMENT_METHOD_VALUES);
export const paymentStatusEnum = pgEnum("payment_status", PAYMENT_STATUS_VALUES);
export const orderStatusEnum = pgEnum("order_status", ORDER_STATUS_VALUES);

/* -------------------------------------------------------------------------- */
/* Users & addresses                                                          */
/* -------------------------------------------------------------------------- */ 

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nama: varchar("nama", { length: 160 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    role: userRoleEnum("role").notNull().default("user"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)],
);

export const addresses = pgTable(
  "addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    namaPenerima: varchar("nama_penerima", { length: 160 }).notNull(),
    telepon: varchar("telepon", { length: 24 }).notNull(),
    alamatLengkap: text("alamat_lengkap").notNull(),
    provinsi: varchar("provinsi", { length: 100 }).notNull(),
    kota: varchar("kota", { length: 100 }).notNull(),
    kodePos: varchar("kode_pos", { length: 10 }).notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("addresses_user_id_idx").on(table.userId)],
);

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 255 }).notNull(),
    otpHash: text("otp_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    verified: boolean("verified").notNull().default(false),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("password_reset_tokens_email_idx").on(table.email),
    index("password_reset_tokens_user_id_idx").on(table.userId),
  ],
);

/* -------------------------------------------------------------------------- */
/* Catalog                                                                    */
/* -------------------------------------------------------------------------- */

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nama: varchar("nama", { length: 120 }).notNull(),
    deskripsi: text("deskripsi").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("categories_nama_unique").on(table.nama),
    index("categories_nama_lower_idx").on(sql`lower(${table.nama})`),
  ],
);

export const submissions = pgTable(
  "submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kode: varchar("kode", { length: 32 }).notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    judulKarya: varchar("judul_karya", { length: 300 }).notNull(),
    kategori: varchar("kategori", { length: 120 }).notNull(),
    penulis: varchar("penulis", { length: 200 }),
    status: submissionStatusEnum("status").notNull().default("menunggu"),
    isbn: varchar("isbn", { length: 32 }),
    tahunTerbit: varchar("tahun_terbit", { length: 8 }),
    harga: integer("harga"),
    deskripsi: text("deskripsi"),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("submissions_kode_unique").on(table.kode),
    index("submissions_user_id_idx").on(table.userId),
    index("submissions_status_idx").on(table.status),
    index("submissions_created_at_idx").on(table.createdAt),
    index("submissions_judul_karya_trgm_idx").using("gin", table.judulKarya.op("extensions.gin_trgm_ops")),
    index("submissions_kode_trgm_idx").using("gin", table.kode.op("extensions.gin_trgm_ops")),
    index("submissions_penulis_trgm_idx").using("gin", table.penulis.op("extensions.gin_trgm_ops")),
    index("submissions_kategori_trgm_idx").using("gin", table.kategori.op("extensions.gin_trgm_ops")),
  ],
);

export const submissionAssets = pgTable(
  "submission_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    nama: varchar("nama", { length: 255 }).notNull(),
    tipe: varchar("tipe", { length: 32 }).notNull(),
    ukuran: varchar("ukuran", { length: 32 }).notNull(),
    url: text("url"),
    isPreview: boolean("is_preview").notNull().default(false),
    urutan: integer("urutan").notNull().default(0),
  },
  (table) => [index("submission_assets_submission_id_idx").on(table.submissionId)],
);

export const submissionAuthors = pgTable(
  "submission_authors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    nama: varchar("nama", { length: 200 }).notNull(),
    urutan: integer("urutan").notNull().default(0),
  },
  (table) => [index("submission_authors_submission_id_idx").on(table.submissionId)],
);

export const submissionKeywords = pgTable(
  "submission_keywords",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    kataKunci: varchar("kata_kunci", { length: 120 }).notNull(),
  },
  (table) => [index("submission_keywords_submission_id_idx").on(table.submissionId)],
);

export const books = pgTable(
  "books",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 220 }).notNull(),
    judul: varchar("judul", { length: 300 }).notNull(),
    penulis: varchar("penulis", { length: 200 }).notNull(),
    harga: integer("harga").notNull().default(0),
    stok: integer("stok").notNull().default(0),
    coverUrl: text("cover_url").notNull(),
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    status: productStatusEnum("status").notNull().default("draft"),
    deskripsi: text("deskripsi"),
    isbn: varchar("isbn", { length: 32 }),
    tahunTerbit: varchar("tahun_terbit", { length: 8 }),
    berat: real("berat"),
    panjang: real("panjang"),
    lebar: real("lebar"),
    tinggi: real("tinggi"),
    submissionId: uuid("submission_id").references(() => submissions.id, {
      onDelete: "set null",
    }),
    previewUrl: text("preview_url"),
    previewNama: varchar("preview_nama", { length: 255 }),
    previewTipe: varchar("preview_tipe", { length: 32 }),
    previewUkuran: varchar("preview_ukuran", { length: 32 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("books_slug_unique").on(table.slug),
    index("books_status_idx").on(table.status),
    index("books_category_id_idx").on(table.categoryId),
    index("books_submission_id_idx").on(table.submissionId),
    index("books_created_at_idx").on(table.createdAt),
    index("books_judul_trgm_idx").using("gin", table.judul.op("extensions.gin_trgm_ops")),
    index("books_penulis_trgm_idx").using("gin", table.penulis.op("extensions.gin_trgm_ops")),
    index("books_isbn_trgm_idx").using("gin", table.isbn.op("extensions.gin_trgm_ops")),
  ],
);

export const bookAuthors = pgTable(
  "book_authors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    nama: varchar("nama", { length: 200 }).notNull(),
    urutan: integer("urutan").notNull().default(0),
  },
  (table) => [index("book_authors_book_id_idx").on(table.bookId)],
);

export const bookKeywords = pgTable(
  "book_keywords",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    kataKunci: varchar("kata_kunci", { length: 120 }).notNull(),
  },
  (table) => [index("book_keywords_book_id_idx").on(table.bookId)],
);

export const bookImages = pgTable(
  "book_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    urutan: integer("urutan").notNull().default(0),
    isPrimary: boolean("is_primary").notNull().default(false),
  },
  (table) => [index("book_images_book_id_idx").on(table.bookId)],
);

export const bookDiscounts = pgTable("book_discounts", {
  bookId: uuid("book_id")
    .primaryKey()
    .references(() => books.id, { onDelete: "cascade" }),
  originalPrice: integer("original_price").notNull(),
  discountLabel: varchar("discount_label", { length: 80 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* -------------------------------------------------------------------------- */
/* Cart                                                                       */
/* -------------------------------------------------------------------------- */

export const carts = pgTable(
  "carts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("carts_user_id_unique").on(table.userId)],
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    qty: integer("qty").notNull().default(1),
    hargaSnapshot: integer("harga_snapshot").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("cart_items_cart_book_unique").on(table.cartId, table.bookId),
    index("cart_items_cart_id_idx").on(table.cartId),
    index("cart_items_book_id_idx").on(table.bookId),
  ],
);

/* -------------------------------------------------------------------------- */
/* Orders & payments                                                          */
/* -------------------------------------------------------------------------- */

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderNumber: varchar("order_number", { length: 40 }).notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    status: orderStatusEnum("status").notNull().default("pending_payment"),
    subtotal: integer("subtotal").notNull().default(0),
    shippingFee: integer("shipping_fee").notNull().default(0),
    adminFee: integer("admin_fee").notNull().default(0),
    discountTotal: integer("discount_total").notNull().default(0),
    total: integer("total").notNull().default(0),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    vaNumber: varchar("va_number", { length: 32 }),
    // Address snapshot: the order must stay readable even if the address is
    // edited or deleted later.
    addressId: uuid("address_id").references(() => addresses.id, {
      onDelete: "set null",
    }),
    recipientName: varchar("recipient_name", { length: 160 }).notNull(),
    recipientPhone: varchar("recipient_phone", { length: 24 }).notNull(),
    fullAddress: text("full_address").notNull(),
    province: varchar("province", { length: 100 }).notNull(),
    city: varchar("city", { length: 100 }).notNull(),
    postalCode: varchar("postal_code", { length: 10 }).notNull(),
    customerName: varchar("customer_name", { length: 160 }),
    customerEmail: varchar("customer_email", { length: 255 }),
    courierName: varchar("courier_name", { length: 100 }),
    trackingNumber: varchar("tracking_number", { length: 100 }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("orders_order_number_unique").on(table.orderNumber),
    index("orders_user_id_idx").on(table.userId),
    index("orders_address_id_idx").on(table.addressId),
    index("orders_status_idx").on(table.status),
    index("orders_created_at_idx").on(table.createdAt),
    index("orders_order_number_trgm_idx").using("gin", table.orderNumber.op("extensions.gin_trgm_ops")),
    index("orders_customer_name_trgm_idx").using("gin", table.customerName.op("extensions.gin_trgm_ops")),
    index("orders_customer_email_trgm_idx").using("gin", table.customerEmail.op("extensions.gin_trgm_ops")),
    index("orders_recipient_name_trgm_idx").using("gin", table.recipientName.op("extensions.gin_trgm_ops")),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    bookId: uuid("book_id").references(() => books.id, { onDelete: "set null" }),
    judul: varchar("judul", { length: 300 }).notNull(),
    penulis: varchar("penulis", { length: 200 }),
    harga: integer("harga").notNull(),
    qty: integer("qty").notNull(),
    coverUrl: text("cover_url"),
    lineTotal: integer("line_total").notNull(),
  },
  (table) => [
    index("order_items_order_id_idx").on(table.orderId),
    index("order_items_book_id_idx").on(table.bookId),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    method: paymentMethodEnum("method").notNull(),
    vaNumber: varchar("va_number", { length: 32 }),
    amount: integer("amount").notNull(),
    status: paymentStatusEnum("status").notNull().default("pending"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("payments_order_id_idx").on(table.orderId)],
);

export const orderStatusHistory = pgTable(
  "order_status_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: orderStatusEnum("status").notNull(),
    note: text("note"),
    changedBy: uuid("changed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("order_status_history_order_id_idx").on(table.orderId),
    index("order_status_history_changed_by_idx").on(table.changedBy),
  ],
);

export const shipments = pgTable(
  "shipments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 50 }).notNull().default("pending"),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("shipments_order_id_unique").on(table.orderId)],
);

export const shipmentTrackingEvents = pgTable(
  "shipment_tracking_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shipmentId: uuid("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 100 }).notNull(),
    description: text("description"),
    location: text("location"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("shipment_tracking_events_shipment_id_idx").on(table.shipmentId),
    index("shipment_tracking_events_shipment_occurred_idx").on(table.shipmentId, desc(table.occurredAt)),
  ],
);

/* -------------------------------------------------------------------------- */
/* Inferred row types                                                         */
/* -------------------------------------------------------------------------- */

export type UserRow = typeof users.$inferSelect;
export type AddressRow = typeof addresses.$inferSelect;
export type CategoryRow = typeof categories.$inferSelect;
export type SubmissionRow = typeof submissions.$inferSelect;
export type BookRow = typeof books.$inferSelect;
export type CartRow = typeof carts.$inferSelect;
export type CartItemRow = typeof cartItems.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type PaymentRow = typeof payments.$inferSelect;
export type ShipmentRow = typeof shipments.$inferSelect;
export type ShipmentTrackingEventRow = typeof shipmentTrackingEvents.$inferSelect;
