import { z } from "zod";

import { PRODUCT_STATUS_VALUES } from "../../core/constants";
import { bookListQuerySchema } from "../catalog/catalog.schema";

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

export const adminBookListQuerySchema = bookListQuerySchema;
export const createBookSchema = z.object(bookCoreFields);

export const uploadAdminProductMediaSchema = z.object({
  files: z
    .array(
      z.object({
        filename: z.string().trim().min(1).max(255),
        mimeType: z.string().trim().min(1).max(120),
        sizeBytes: z.coerce.number().int().positive("Ukuran gambar tidak valid."),
      }),
    )
    .min(1, "Pilih minimal satu gambar untuk diunggah.")
    .max(10, "Maksimal 10 gambar per unggahan."),
});

export const uploadAdminProductPreviewSchema = z.object({
  file: z.object({
    filename: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(1).max(120),
    sizeBytes: z.coerce.number().int().positive("Ukuran dokumen tidak valid."),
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

export type AdminBookListQuery = z.infer<typeof adminBookListQuerySchema>;
export type CreateBookInput = z.infer<typeof createBookSchema>;
export type UpdateBookInput = z.infer<typeof updateBookSchema>;
export type UpdateBookStatusInput = z.infer<typeof updateBookStatusSchema>;
export type BulkDiscountBooksInput = z.infer<typeof bulkDiscountBooksSchema>;
export type UploadAdminProductMediaInput = z.infer<typeof uploadAdminProductMediaSchema>;
export type UploadAdminProductPreviewInput = z.infer<typeof uploadAdminProductPreviewSchema>;
export type CategoryPayloadInput = z.infer<typeof categoryPayloadSchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type BulkDeleteCategoriesInput = z.infer<typeof bulkDeleteCategoriesSchema>;
