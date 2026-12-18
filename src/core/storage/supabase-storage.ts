import { randomUUID } from "node:crypto";
import path from "node:path";

import { env } from "../env";
import { HttpError } from "../http/http-error";

export type SignedUploadPurpose =
  | "product-image"
  | "product-preview"
  | "submission-image"
  | "submission-preview";

export interface SignedUploadRequestFile {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  isPreview?: boolean;
}

export interface SignedUploadEntry {
  nama: string;
  tipe: string;
  ukuran: string;
  mimeType: string;
  isPreview: boolean;
  signedUrl: string;
  publicUrl: string;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB per product image

const ALLOWED_PRODUCT_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const ALLOWED_PREVIEW_MIME_TYPES = new Set(["application/pdf"]);

interface UploadPolicy {
  bucket: string;
  allowedMimeTypes: Set<string>;
  maxBytes: number;
  mimeError: (filename: string, mimeType: string) => string;
  sizeError: (filename: string) => string;
  buildObjectPath: (storedFilename: string) => string;
}

function getDateFolder(): string {
  return new Date().toISOString().slice(0, 10);
}

function getUploadPolicy(purpose: SignedUploadPurpose): UploadPolicy {
  const dateFolder = getDateFolder();

  switch (purpose) {
    case "product-image":
      return {
        bucket: env.SUPABASE_PRODUCT_BUCKET,
        allowedMimeTypes: ALLOWED_PRODUCT_IMAGE_MIME_TYPES,
        maxBytes: MAX_PRODUCT_IMAGE_BYTES,
        mimeError: (filename) =>
          `Format gambar "${filename}" tidak didukung. Gunakan JPG, PNG, atau WEBP.`,
        sizeError: (filename) =>
          `Ukuran gambar "${filename}" melebihi batas 5 MB per gambar.`,
        buildObjectPath: (stored) => `${dateFolder}/${stored}`,
      };
    case "product-preview":
      return {
        bucket: env.SUPABASE_PRODUCT_BUCKET,
        allowedMimeTypes: ALLOWED_PREVIEW_MIME_TYPES,
        maxBytes: MAX_FILE_BYTES,
        mimeError: (filename, mimeType) =>
          `Format dokumen preview "${filename}" (${mimeType}) wajib PDF.`,
        sizeError: (filename) =>
          `Ukuran dokumen "${filename}" melebihi batas 25 MB.`,
        buildObjectPath: (stored) => `previews/${dateFolder}/${stored}`,
      };
    case "submission-image":
      return {
        bucket: env.SUPABASE_STORAGE_BUCKET,
        allowedMimeTypes: ALLOWED_PRODUCT_IMAGE_MIME_TYPES,
        maxBytes: MAX_FILE_BYTES,
        mimeError: (filename, mimeType) =>
          `Gambar produk "${filename}" (${mimeType}) harus berformat JPG, PNG, atau WEBP.`,
        sizeError: (filename) =>
          `Ukuran file "${filename}" melebihi batas 25 MB per file.`,
        buildObjectPath: (stored) => `submissions/${dateFolder}/${stored}`,
      };
    case "submission-preview":
      return {
        bucket: env.SUPABASE_STORAGE_BUCKET,
        allowedMimeTypes: ALLOWED_PREVIEW_MIME_TYPES,
        maxBytes: MAX_FILE_BYTES,
        mimeError: (filename, mimeType) =>
          `Dokumen preview "${filename}" (${mimeType}) wajib berformat PDF.`,
        sizeError: (filename) =>
          `Ukuran file "${filename}" melebihi batas 25 MB per file.`,
        buildObjectPath: (stored) => `submissions/previews/${dateFolder}/${stored}`,
      };
  }
}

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

function encodeStoragePath(objectPath: string): string {
  return objectPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function requireSupabaseStorageConfig() {
  const supabaseUrl = env.supabaseUrl;
  const serviceRoleKey = env.supabaseServiceRoleKey;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new HttpError(
      503,
      "SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diset untuk membuat signed upload URL Supabase Storage.",
    );
  }

  return {
    cleanBase: supabaseUrl.replace(/\/+$/, ""),
    serviceRoleKey,
  };
}

function resolveSignedUploadUrl(cleanBase: string, rawPath: string): string {
  if (/^https?:\/\//i.test(rawPath)) {
    return rawPath;
  }
  if (rawPath.startsWith("/storage/v1/")) {
    return `${cleanBase}${rawPath}`;
  }
  const normalizedPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
  return `${cleanBase}/storage/v1${normalizedPath}`;
}

async function requestSignedUploadUrl(
  cleanBase: string,
  serviceRoleKey: string,
  bucket: string,
  objectPath: string,
): Promise<{ signedUrl: string; publicUrl: string }> {
  const encodedPath = encodeStoragePath(objectPath);
  const signEndpoint = `${cleanBase}/storage/v1/object/upload/sign/${encodeURIComponent(bucket)}/${encodedPath}`;

  const response = await fetch(signEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new HttpError(
      502,
      `Gagal membuat signed upload URL Supabase Storage (${response.status}): ${errText.slice(0, 200)}`,
    );
  }

  const payload = (await response.json()) as { url?: string };
  if (!payload?.url) {
    throw new HttpError(
      502,
      "Respons signed upload URL dari Supabase Storage tidak memuat field url.",
    );
  }

  return {
    signedUrl: resolveSignedUploadUrl(cleanBase, payload.url),
    publicUrl: `${cleanBase}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`,
  };
}

/**
 * Validates file metadata and generates Supabase Storage signed upload URLs so
 * clients can upload binary assets directly to Storage without proxying payloads through the API server.
 */
export async function createSignedUploadUrls(
  requests: Array<{ purpose: SignedUploadPurpose; file: SignedUploadRequestFile }>,
): Promise<SignedUploadEntry[]> {
  if (requests.length === 0) return [];

  const { cleanBase, serviceRoleKey } = requireSupabaseStorageConfig();

  const validated = requests.map(({ purpose, file }) => {
    const policy = getUploadPolicy(purpose);
    const safeName = sanitizeFilename(file.filename);
    const mimeType = file.mimeType.trim().toLowerCase() || "application/octet-stream";

    if (!policy.allowedMimeTypes.has(mimeType)) {
      throw new HttpError(422, policy.mimeError(file.filename, mimeType));
    }
    if (!Number.isFinite(file.sizeBytes) || file.sizeBytes <= 0) {
      throw new HttpError(422, `Konten file "${file.filename}" kosong atau tidak valid.`);
    }
    if (file.sizeBytes > policy.maxBytes) {
      throw new HttpError(413, policy.sizeError(file.filename));
    }

    const storedFilename = `${randomUUID()}-${safeName}`;
    return {
      policy,
      safeName,
      mimeType,
      sizeBytes: file.sizeBytes,
      isPreview: Boolean(file.isPreview) || purpose === "product-preview" || purpose === "submission-preview",
      objectPath: policy.buildObjectPath(storedFilename),
    };
  });

  return Promise.all(
    validated.map(async (item) => {
      const { signedUrl, publicUrl } = await requestSignedUploadUrl(
        cleanBase,
        serviceRoleKey,
        item.policy.bucket,
        item.objectPath,
      );

      return {
        nama: item.safeName,
        tipe: resolveFileTypeLabel(item.safeName, item.mimeType),
        ukuran: formatFileSize(item.sizeBytes),
        mimeType: item.mimeType,
        isPreview: item.isPreview,
        signedUrl,
        publicUrl,
      };
    }),
  );
}
