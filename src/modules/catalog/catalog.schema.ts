import { z } from "zod";

import { PRODUCT_STATUS_VALUES } from "../../core/constants";
import { paginationQuerySchema } from "../../core/http/validation";

export const bookListQuerySchema = paginationQuerySchema.extend({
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

export const bookSearchQuerySchema = z.object({
  q: z.string().trim().max(200).default(""),
  limit: z.coerce.number().int().min(1).max(50).default(24),
});

export type BookListQuery = z.infer<typeof bookListQuerySchema>;
export type BookSearchQuery = z.infer<typeof bookSearchQuerySchema>;
