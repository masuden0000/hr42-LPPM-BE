import { z } from "zod";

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

export const optionalDateString = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(new Date(value).getTime()), "Format tanggal tidak valid.")
  .optional();
