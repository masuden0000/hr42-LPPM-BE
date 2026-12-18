import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { env } from "../env";
import { HttpError } from "../http/http-error";

export interface IncomingSubmissionMedia {
  filename: string;
  mimeType: string;
  sizeBytes?: number;
  contentBase64?: string;
  externalUrl?: string;
  isPreview?: boolean;
}

export interface StoredSubmissionAsset {
  nama: string;
  tipe: string;
  ukuran: string;
  url?: string;
  isPreview?: boolean;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB per product image
const ALLOWED_PRODUCT_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const ALLOWED_PREVIEW_MIME_TYPES = new Set(["application/pdf"]);

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function resolveFileTypeLabel(filename: string, mimeType: string): string {
  const cleanMime = mimeType.toLowerCase();
  if (cleanMime === "application/pdf") return "PDF";
  if (cleanMime.includes("wordprocessingml")) return "DOCX";
  if (cleanMime === "application/msword") return "DOC";
  if (cleanMime === "image/jpeg") return "JPG";
  if (cleanMime === "image/png") return "PNG";
  if (cleanMime === "image/webp") return "WEBP";

  const ext = path.extname(filename).replace(".", "").toUpperCase();
  return ext.slice(0, 12) || "FILE";
}

function sanitizeFilename(filename: string): string {
  const base = path.basename(filename).trim();
  const normalized = base.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-");
  return normalized.slice(0, 140) || "lampiran.bin";
}

function decodeBase64Content(raw: string): Buffer {
  const commaIdx = raw.indexOf(",");
  const payload = raw.startsWith("data:") && commaIdx !== -1 ? raw.slice(commaIdx + 1) : raw;
  return Buffer.from(payload.trim(), "base64");
}

function encodeStoragePath(objectPath: string): string {
  return objectPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

async function uploadToSupabaseStorage(
  supabaseUrl: string,
  serviceRoleKey: string,
  bucket: string,
  objectPath: string,
  mimeType: string,
  buffer: Buffer,
): Promise<string> {
  const cleanBase = supabaseUrl.replace(/\/+$/, "");
  const encodedPath = encodeStoragePath(objectPath);
  const uploadUrl = `${cleanBase}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;

  const response = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
      "Content-Type": mimeType,
      "x-upsert": "true",
    },
    body: new Uint8Array(buffer),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new HttpError(
      502,
      `Gagal mengunggah lampiran ke Supabase Storage (${response.status}): ${errText.slice(0, 200)}`,
    );
  }

  return `${cleanBase}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`;
}

function resolveLocalUploadOrigin(): string {
  const rawBase = env.BASE_URL ?? `http://localhost:${env.PORT}`;
  try {
    return new URL(rawBase).origin;
  } catch {
    return rawBase.replace(/\/api\/?$/, "").replace(/\/+$/, "");
  }
}

function resolveStorageConfig(bucket: string, productionError: string) {
  const supabaseUrl = env.supabaseUrl;
  const serviceRoleKey = env.supabaseServiceRoleKey;
  const useSupabaseStorage = Boolean(supabaseUrl && serviceRoleKey);

  if (!useSupabaseStorage && env.isProduction) {
    throw new HttpError(503, productionError);
  }

  return { supabaseUrl, serviceRoleKey, bucket, useSupabaseStorage };
}

async function persistMediaBuffer(params: {
  storage: ReturnType<typeof resolveStorageConfig>;
  objectPath: string;
  localParts: string[];
  mimeType: string;
  buffer: Buffer;
}): Promise<string> {
  const { storage, objectPath, localParts, mimeType, buffer } = params;
  if (storage.useSupabaseStorage) {
    return uploadToSupabaseStorage(
      storage.supabaseUrl!,
      storage.serviceRoleKey!,
      storage.bucket,
      objectPath,
      mimeType,
      buffer,
    );
  }

  const uploadDir = path.resolve(process.cwd(), "uploads", ...localParts.slice(0, -1));
  await mkdir(uploadDir, { recursive: true });
  await writeFile(path.join(uploadDir, localParts[localParts.length - 1]!), buffer);

  const encodedLocal = localParts.map((part) => encodeURIComponent(part)).join("/");
  return `${resolveLocalUploadOrigin()}/uploads/${encodedLocal}`;
}

/**
 * Validates and persists media files uploaded with a public submission.
 */
export async function storeSubmissionMediaFiles(
  submissionCode: string,
  files: IncomingSubmissionMedia[],
): Promise<StoredSubmissionAsset[]> {
  if (files.length === 0) return [];

  const storage = resolveStorageConfig(
    env.SUPABASE_STORAGE_BUCKET,
    "SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diset untuk menyimpan media di production.",
  );

  if (!storage.useSupabaseStorage) {
    console.warn(
      "[public-submission] SUPABASE_SERVICE_ROLE_KEY belum diset; media disimpan sementara ke folder lokal uploads/submissions.",
    );
  }

  const assets: StoredSubmissionAsset[] = [];

  for (const file of files) {
    const safeName = sanitizeFilename(file.filename);
    const mimeType = file.mimeType.trim().toLowerCase() || "application/octet-stream";

    if (file.isPreview) {
      if (!ALLOWED_PREVIEW_MIME_TYPES.has(mimeType)) {
        throw new HttpError(
          422,
          `Dokumen preview "${file.filename}" (${mimeType}) wajib berformat PDF.`,
        );
      }
    } else if (!ALLOWED_PRODUCT_IMAGE_MIME_TYPES.has(mimeType)) {
      throw new HttpError(
        422,
        `Gambar produk "${file.filename}" (${mimeType}) harus berformat JPG, PNG, atau WEBP.`,
      );
    }

    if (!file.contentBase64) {
      assets.push({
        nama: safeName,
        tipe: resolveFileTypeLabel(safeName, mimeType),
        ukuran: formatFileSize(file.sizeBytes ?? 0),
        isPreview: Boolean(file.isPreview),
        ...(file.externalUrl ? { url: file.externalUrl } : {}),
      });
      continue;
    }

    const buffer = decodeBase64Content(file.contentBase64);
    if (buffer.byteLength === 0) {
      throw new HttpError(422, `Konten file "${file.filename}" kosong atau tidak valid.`);
    }
    if (buffer.byteLength > MAX_FILE_BYTES) {
      throw new HttpError(
        413,
        `Ukuran file "${file.filename}" melebihi batas 25 MB per file.`,
      );
    }

    const storedFilename = `${randomUUID()}-${safeName}`;
    const url = await persistMediaBuffer({
      storage,
      objectPath: `${submissionCode}/${storedFilename}`,
      localParts: ["submissions", submissionCode, storedFilename],
      mimeType,
      buffer,
    });

    assets.push({
      nama: safeName,
      tipe: resolveFileTypeLabel(safeName, mimeType),
      ukuran: formatFileSize(buffer.byteLength),
      isPreview: Boolean(file.isPreview),
      url,
    });
  }

  return assets;
}

/**
 * Persists uploaded admin product images to Supabase Storage (`produk-media`).
 */
export async function storeAdminProductImages(
  files: Array<{ filename: string; mimeType: string; contentBase64: string }>,
): Promise<string[]> {
  if (files.length === 0) return [];

  const storage = resolveStorageConfig(
    env.SUPABASE_PRODUCT_BUCKET,
    "SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diset untuk mengunggah gambar produk di production.",
  );

  if (!storage.useSupabaseStorage) {
    console.warn(
      "[admin-media] SUPABASE_SERVICE_ROLE_KEY belum diset; gambar produk disimpan sementara ke folder lokal uploads/products.",
    );
  }

  const urls: string[] = [];

  for (const file of files) {
    const safeName = sanitizeFilename(file.filename);
    const mimeType = file.mimeType.trim().toLowerCase();

    if (!ALLOWED_PRODUCT_IMAGE_MIME_TYPES.has(mimeType)) {
      throw new HttpError(
        422,
        `Format gambar "${file.filename}" tidak didukung. Gunakan JPG, PNG, atau WEBP.`,
      );
    }

    const buffer = decodeBase64Content(file.contentBase64);
    if (buffer.byteLength === 0) {
      throw new HttpError(422, `Konten gambar "${file.filename}" kosong atau tidak valid.`);
    }
    if (buffer.byteLength > MAX_PRODUCT_IMAGE_BYTES) {
      throw new HttpError(
        413,
        `Ukuran gambar "${file.filename}" melebihi batas 5 MB per gambar.`,
      );
    }

    const storedFilename = `${randomUUID()}-${safeName}`;
    const folder = new Date().toISOString().slice(0, 10);
    const url = await persistMediaBuffer({
      storage,
      objectPath: `${folder}/${storedFilename}`,
      localParts: ["products", folder, storedFilename],
      mimeType,
      buffer,
    });
    urls.push(url);
  }

  return urls;
}

/**
 * Persists a single uploaded admin product preview document to Supabase Storage (`produk-media`).
 */
export async function storeAdminProductPreviewFile(file: {
  filename: string;
  mimeType: string;
  contentBase64: string;
}): Promise<{ nama: string; tipe: string; ukuran: string; url: string }> {
  const storage = resolveStorageConfig(
    env.SUPABASE_PRODUCT_BUCKET,
    "SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diset untuk mengunggah dokumen preview di production.",
  );

  const safeName = sanitizeFilename(file.filename);
  const mimeType = file.mimeType.trim().toLowerCase() || "application/octet-stream";

  if (!ALLOWED_PREVIEW_MIME_TYPES.has(mimeType)) {
    throw new HttpError(
      422,
      `Format dokumen preview "${file.filename}" (${mimeType}) wajib PDF.`,
    );
  }

  const buffer = decodeBase64Content(file.contentBase64);
  if (buffer.byteLength === 0) {
    throw new HttpError(422, `Konten dokumen "${file.filename}" kosong atau tidak valid.`);
  }
  if (buffer.byteLength > MAX_FILE_BYTES) {
    throw new HttpError(
      413,
      `Ukuran dokumen "${file.filename}" melebihi batas 25 MB.`,
    );
  }

  const storedFilename = `${randomUUID()}-${safeName}`;
  const folder = `previews/${new Date().toISOString().slice(0, 10)}`;
  const url = await persistMediaBuffer({
    storage,
    objectPath: `${folder}/${storedFilename}`,
    localParts: ["products", "previews", new Date().toISOString().slice(0, 10), storedFilename],
    mimeType,
    buffer,
  });

  return {
    nama: safeName,
    tipe: resolveFileTypeLabel(safeName, mimeType),
    ukuran: formatFileSize(buffer.byteLength),
    url,
  };
}
