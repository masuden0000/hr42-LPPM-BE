import { z } from "zod";

import {
  CHECKOUT_PAYMENT_METHOD,
  ORDER_STATUS_VALUES,
  PRODUCT_STATUS_VALUES,
  SUBMISSION_STATUS_VALUES,
} from "../constants";

/* -------------------------------------------------------------------------- */
/* Shared                                                                     */
/* -------------------------------------------------------------------------- */

export const idParamSchema = z.object({
  id: z.string().trim().min(1, "ID wajib diisi."),
});

export const bookIdParamSchema = z.object({
  bookId: z.string().uuid("ID buku tidak valid."),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export const dateRangeSchema = z.object({
  startDate: z.string().trim().min(1).optional(),
  endDate: z.string().trim().min(1).optional(),
});

const optionalDateString = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(new Date(value).getTime()), "Format tanggal tidak valid.")
  .optional();

/* -------------------------------------------------------------------------- */
/* Auth                                                                       */
/* -------------------------------------------------------------------------- */

const addressLineSchema = z.string().trim().min(10, "Alamat lengkap minimal 10 karakter.").max(500);

export const registerSchema = z.object({
  nama: z.string().trim().min(3, "Nama minimal 3 karakter.").max(160),
  alamat: addressLineSchema.optional(),
  email: z.string().trim().email("Format email tidak valid.").max(255),
  password: z.string().min(6, "Kata sandi minimal 6 karakter.").max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
  password: z.string().min(1, "Kata sandi wajib diisi."),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
});

export const verifyOtpSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
  otp: z.string().trim().regex(/^[0-9]{6}$/, "OTP harus 6 digit."),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
  password: z.string().min(6, "Kata sandi minimal 6 karakter.").max(128),
});

export const updateProfileSchema = z.object({
  nama: z.string().trim().min(3, "Nama minimal 3 karakter.").max(160),
  email: z.string().trim().email("Format email tidak valid.").max(255),
});

export const updateEmailSchema = z.object({
  currentPassword: z.string().min(1, "Password saat ini wajib diisi."),
  newEmail: z.string().trim().email("Format email baru tidak valid.").max(255),
});

export const updatePasswordSchema = z
  .object({
    password: z.string().min(6, "Kata sandi minimal 6 karakter.").max(128).optional(),
    newPassword: z.string().min(6, "Kata sandi minimal 6 karakter.").max(128).optional(),
    currentPassword: z.string().min(1).optional(),
  })
  .refine((val) => Boolean(val.password ?? val.newPassword), {
    message: "Kata sandi baru wajib diisi.",
    path: ["password"],
  });

export const changeAdminPasswordSchema = z.object({
  currentPassword: z.string().min(1, "Password saat ini wajib diisi."),
  newPassword: z
    .string()
    .min(8, "Kata sandi baru minimal 8 karakter.")
    .max(128)
    .regex(/[a-z]/, "Kata sandi harus memuat huruf kecil.")
    .regex(/[A-Z]/, "Kata sandi harus memuat huruf besar.")
    .regex(/[0-9]/, "Kata sandi harus memuat angka."),
});

/* -------------------------------------------------------------------------- */
/* Addresses                                                                  */
/* -------------------------------------------------------------------------- */

export const addressPayloadSchema = z.object({
  namaPenerima: z.string().trim().min(3, "Nama penerima minimal 3 karakter.").max(160),
  telepon: z
    .string()
    .trim()
    .regex(/^[0-9]{10,20}$/, "Nomor telepon harus 10-20 digit angka."),
  alamatLengkap: addressLineSchema,
  provinsi: z.string().trim().min(2, "Provinsi wajib diisi.").max(100),
  kota: z.string().trim().min(2, "Kota wajib diisi.").max(100),
  kodePos: z.string().trim().regex(/^[0-9]{5}$/, "Kode pos harus 5 digit angka."),
});

export const updateAddressSchema = addressPayloadSchema.partial();

/* -------------------------------------------------------------------------- */
/* Catalog                                                                    */
/* -------------------------------------------------------------------------- */

const bookListQueryBase = paginationQuerySchema.extend({
  q: z.string().trim().optional(),
  kategori: z.string().trim().optional(),
  status: z.enum(PRODUCT_STATUS_VALUES).optional(),
  sort: z
    .enum([
      "newest",
      "price_asc",
      "price_desc",
      "title_asc",
      "terbaru",
      "termurah",
      "termahal",
      "judul",
    ])
    .default("newest"),
});

export const bookListQuerySchema = bookListQueryBase;
export const adminBookListQuerySchema = bookListQueryBase;

export const bookSearchQuerySchema = z.object({
  q: z.string().trim().max(200).default(""),
  limit: z.coerce.number().int().min(1).max(50).default(24),
});

const previewDocumentSchema = z.object({
  nama: z.string().trim().min(1).max(255),
  tipe: z.string().trim().min(1).max(32),
  ukuran: z.string().trim().min(1).max(32),
  url: z.string().trim().min(1),
});

const bookCoreFields = {
  judul: z.string().trim().min(1, "Judul wajib diisi.").max(300),
  kategori: z.string().trim().min(1).max(120).optional(),
  categoryId: z.string().uuid("ID kategori tidak valid.").optional(),
  deskripsi: z.string().trim().min(1, "Deskripsi wajib diisi.").max(5000),
  isbn: z.string().trim().min(1, "ISBN wajib diisi.").max(32),
  tahunTerbit: z.string().trim().min(1, "Tahun terbit wajib diisi.").max(8),
  harga: z.coerce.number().int().nonnegative("Harga tidak boleh negatif."),
  coverUrl: z.string().trim().optional(),
  status: z.enum(PRODUCT_STATUS_VALUES).default("draft"),
  berat: z.coerce.number().nonnegative().default(0),
  panjang: z.coerce.number().nonnegative().default(0),
  lebar: z.coerce.number().nonnegative().default(0),
  tinggi: z.coerce.number().nonnegative().default(0),
  kataKunci: z.array(z.string().trim().min(1)).default([]),
  daftarPenulis: z.array(z.string().trim().min(1)).min(1, "Minimal satu penulis."),
  gambarProduk: z.array(z.string().trim().min(1)).default([]),
  previewDokumen: previewDocumentSchema.nullable().optional(),
  submissionId: z.string().trim().min(1).optional(),
  originalPrice: z.coerce.number().int().nonnegative().optional(),
  discountLabel: z.string().trim().min(1).max(80).optional(),
};

export const createBookSchema = z.object(bookCoreFields);

export const uploadAdminProductMediaSchema = z.object({
  files: z
    .array(
      z.object({
        filename: z.string().trim().min(1).max(255),
        mimeType: z.string().trim().min(1).max(120),
        contentBase64: z.string().trim().min(1),
      }),
    )
    .min(1, "Pilih minimal satu gambar untuk diunggah.")
    .max(10, "Maksimal 10 gambar per unggahan."),
});

export const uploadAdminProductPreviewSchema = z.object({
  file: z.object({
    filename: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(1).max(120),
    contentBase64: z.string().trim().min(1),
  }),
});

export const updateBookSchema = z.object({
  judul: bookCoreFields.judul.optional(),
  kategori: bookCoreFields.kategori,
  categoryId: bookCoreFields.categoryId,
  deskripsi: bookCoreFields.deskripsi.optional(),
  isbn: bookCoreFields.isbn.optional(),
  tahunTerbit: bookCoreFields.tahunTerbit.optional(),
  harga: z.coerce.number().int().nonnegative().optional(),
  coverUrl: z.string().trim().optional(),
  status: z.enum(PRODUCT_STATUS_VALUES).optional(),
  berat: z.coerce.number().nonnegative().optional(),
  panjang: z.coerce.number().nonnegative().optional(),
  lebar: z.coerce.number().nonnegative().optional(),
  tinggi: z.coerce.number().nonnegative().optional(),
  kataKunci: z.array(z.string().trim().min(1)).optional(),
  daftarPenulis: z.array(z.string().trim().min(1)).min(1).optional(),
  gambarProduk: z.array(z.string().trim().min(1)).optional(),
  previewDokumen: previewDocumentSchema.nullable().optional(),
  originalPrice: z.coerce.number().int().nonnegative().nullable().optional(),
  discountLabel: z.string().trim().min(1).max(80).nullable().optional(),
});

export const updateBookStatusSchema = z.object({
  status: z.enum(PRODUCT_STATUS_VALUES),
});

export const bulkDiscountBooksSchema = z
  .object({
    bookIds: z
      .array(z.string().uuid("ID buku tidak valid."))
      .min(1, "Pilih minimal satu produk.")
      .max(100),
    action: z.enum(["apply", "remove"]).default("apply"),
    discountPercent: z.coerce
      .number()
      .int()
      .min(1, "Persentase diskon minimal 1%.")
      .max(99, "Persentase diskon maksimal 99%.")
      .optional(),
  })
  .refine((val) => val.action === "remove" || val.discountPercent !== undefined, {
    message: "Persentase diskon wajib diisi.",
    path: ["discountPercent"],
  });

/* -------------------------------------------------------------------------- */
/* Categories                                                                 */
/* -------------------------------------------------------------------------- */

export const categoryPayloadSchema = z.object({
  nama: z.string().trim().min(2, "Nama kategori minimal 2 karakter.").max(120),
  deskripsi: z.string().trim().max(1000).default(""),
});

export const updateCategorySchema = categoryPayloadSchema.partial();

export const bulkDeleteCategoriesSchema = z.object({
  ids: z
    .array(z.string().uuid("ID kategori tidak valid."))
    .min(1, "Pilih minimal satu kategori.")
    .max(100),
});

/* -------------------------------------------------------------------------- */
/* Cart                                                                       */
/* -------------------------------------------------------------------------- */

export const MAX_ORDER_ITEM_QUANTITY = 99;

export const addCartItemSchema = z.object({
  bookId: z.string().uuid("ID buku tidak valid."),
  qty: z.coerce.number().int().min(1).max(MAX_ORDER_ITEM_QUANTITY).default(1),
});

export const updateCartItemSchema = z.object({
  qty: z.coerce.number().int().min(0).max(MAX_ORDER_ITEM_QUANTITY),
});

/* -------------------------------------------------------------------------- */
/* Orders                                                                     */
/* -------------------------------------------------------------------------- */

export const createOrderSchema = z
  .object({
    paymentMethod: z.literal(CHECKOUT_PAYMENT_METHOD, { error: "Gunakan BNI Virtual Account untuk pesanan baru." }),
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

/* -------------------------------------------------------------------------- */
/* Submissions                                                                */
/* -------------------------------------------------------------------------- */

export const submissionAssetSchema = z.object({
  nama: z.string().trim().min(1).max(255),
  tipe: z.string().trim().min(1).max(32),
  ukuran: z.string().trim().min(1).max(32),
  url: z.string().trim().url().optional(),
  isPreview: z.boolean().optional().default(false),
});

export const createSubmissionSchema = z
  .object({
    judulKarya: z.string().trim().min(3, "Judul karya minimal 3 karakter.").max(300),
    kategori: z.string().trim().min(1, "Kategori wajib diisi.").max(120),
    penulis: z.string().trim().min(1).max(200).optional(),
    isbn: z.string().trim().min(1).max(32).optional(),
    tahunTerbit: z.string().trim().min(1).max(8).optional(),
    harga: z.coerce.number().int().nonnegative().optional(),
    deskripsi: z.string().trim().min(1, "Deskripsi wajib diisi.").max(5000),
    kataKunci: z.array(z.string().trim().min(1)).max(30).default([]),
    daftarPenulis: z.array(z.string().trim().min(1)).max(30).default([]),
    aset: z.array(submissionAssetSchema).max(30).default([]),
  })
  .refine((value) => Boolean(value.penulis ?? value.daftarPenulis[0]), {
    message: "Nama penulis wajib diisi.",
    path: ["penulis"],
  });

export const submissionListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(SUBMISSION_STATUS_VALUES).optional(),
  q: z.string().trim().optional(),
  startDate: optionalDateString,
  endDate: optionalDateString,
});

export const updateSubmissionStatusSchema = z.object({
  status: z.enum(SUBMISSION_STATUS_VALUES),
});

function splitCommaList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item ?? "").trim())
      .filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/[,;\n]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function parseOptionalCurrencyInt(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? Math.round(value) : undefined;
  }
  const digits = String(value).replace(/[^\d]/g, "");
  if (!digits) return undefined;
  const parsed = Number.parseInt(digits, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

export const publicSubmissionFileSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(160).default("application/octet-stream"),
  sizeBytes: z.coerce.number().int().nonnegative().optional(),
  contentBase64: z.string().trim().min(1),
  isPreview: z.boolean().optional().default(false),
});

export const publicSubmissionSchema = z
  .object({
    judulKarya: z.string().trim().min(3, "Judul karya minimal 3 karakter.").max(300),
    kategori: z.string().trim().min(1, "Kategori wajib dipilih.").max(120),
    penulis: z.string().trim().max(200).optional(),
    daftarPenulis: z.preprocess(splitCommaList, z.array(z.string().min(1)).max(30)).default([]),
    isbn: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().trim().max(32).optional(),
    ),
    tahunTerbit: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().trim().max(8).optional(),
    ),
    harga: z.preprocess(parseOptionalCurrencyInt, z.number().int().nonnegative().optional()),
    deskripsi: z.string().trim().min(1, "Deskripsi karya wajib diisi.").max(5000),
    kataKunci: z.preprocess(splitCommaList, z.array(z.string().min(1)).max(30)).default([]),
    files: z.array(publicSubmissionFileSchema).max(15).default([]),
  })
  .refine((value) => Boolean(value.penulis?.trim() || value.daftarPenulis[0]), {
    message: "Minimal satu penulis wajib diisi.",
    path: ["daftarPenulis"],
  });

/* -------------------------------------------------------------------------- */
/* Inferred input types                                                       */
/* -------------------------------------------------------------------------- */

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateEmailInput = z.infer<typeof updateEmailSchema>;
export type UpdatePasswordInput = z.infer<typeof updatePasswordSchema>;
export type ChangeAdminPasswordInput = z.infer<typeof changeAdminPasswordSchema>;
export type AddressPayloadInput = z.infer<typeof addressPayloadSchema>;
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;
export type BookListQuery = z.infer<typeof bookListQuerySchema>;
export type BookSearchQuery = z.infer<typeof bookSearchQuerySchema>;
export type CreateBookInput = z.infer<typeof createBookSchema>;
export type UpdateBookInput = z.infer<typeof updateBookSchema>;
export type UpdateBookStatusInput = z.infer<typeof updateBookStatusSchema>;
export type BulkDiscountBooksInput = z.infer<typeof bulkDiscountBooksSchema>;
export type CategoryPayloadInput = z.infer<typeof categoryPayloadSchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type BulkDeleteCategoriesInput = z.infer<typeof bulkDeleteCategoriesSchema>;
export type AddCartItemInput = z.infer<typeof addCartItemSchema>;
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;
export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;
export type CreateSubmissionInput = z.infer<typeof createSubmissionSchema>;
export type SubmissionListQuery = z.infer<typeof submissionListQuerySchema>;
export type UpdateSubmissionStatusInput = z.infer<typeof updateSubmissionStatusSchema>;
export type PublicSubmissionInput = z.infer<typeof publicSubmissionSchema>;
export type UploadAdminProductMediaInput = z.infer<typeof uploadAdminProductMediaSchema>;
export type UploadAdminProductPreviewInput = z.infer<typeof uploadAdminProductPreviewSchema>;
