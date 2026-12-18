import { z } from "zod";

import { SUBMISSION_STATUS_VALUES } from "../../core/constants";
import {
  optionalDateString,
  paginationQuerySchema,
} from "../../core/http/validation";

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

export const signPublicSubmissionUploadSchema = z.object({
  files: z
    .array(
      z.object({
        filename: z.string().trim().min(1).max(255),
        mimeType: z.string().trim().min(1).max(160).default("application/octet-stream"),
        sizeBytes: z.coerce.number().int().positive("Ukuran berkas tidak valid."),
        isPreview: z.boolean().optional().default(false),
      }),
    )
    .min(1, "Pilih minimal satu berkas untuk diunggah.")
    .max(15, "Maksimal 15 berkas per pengajuan."),
});

export const publicSubmissionAssetSchema = submissionAssetSchema.extend({
  url: z.string().trim().url("URL aset tidak valid."),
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
    aset: z.array(publicSubmissionAssetSchema).max(15).default([]),
  })
  .refine((value) => Boolean(value.penulis?.trim() || value.daftarPenulis[0]), {
    message: "Minimal satu penulis wajib diisi.",
    path: ["daftarPenulis"],
  });

export type CreateSubmissionInput = z.infer<typeof createSubmissionSchema>;
export type SubmissionListQuery = z.infer<typeof submissionListQuerySchema>;
export type UpdateSubmissionStatusInput = z.infer<typeof updateSubmissionStatusSchema>;
export type SignPublicSubmissionUploadInput = z.infer<typeof signPublicSubmissionUploadSchema>;
export type PublicSubmissionInput = z.infer<typeof publicSubmissionSchema>;
