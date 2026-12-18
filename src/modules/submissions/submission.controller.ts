import { randomInt } from "node:crypto";
import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Request, Response } from "express";

import { HttpError } from "../../core/http/http-error";
import { getPagination, paginationMeta } from "../../core/http/pagination";
import { createSignedUploadUrls } from "../../core/storage/supabase-storage";
import { endOfDay, formatDateId, isUuid, startOfDay } from "../../core/utils/format";
import { db } from "../../db";
import {
  categories,
  submissionAssets,
  submissionAuthors,
  submissionKeywords,
  submissions,
  type SubmissionRow,
} from "../../db/schema";
import { submissionEvents } from "./submission-events";
import type {
  CreateSubmissionInput,
  PublicSubmissionInput,
  SignPublicSubmissionUploadInput,
  SubmissionListQuery,
  UpdateSubmissionStatusInput,
} from "./submission.schema";
import { serializeSubmissions } from "./submission.serializer";

export async function generateSubmissionCode(): Promise<string> {
  const year = new Date().getFullYear();

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = `PUB-${year}-${randomInt(1000, 10000)}`;
    const [existing] = await db
      .select({ id: submissions.id })
      .from(submissions)
      .where(eq(submissions.kode, candidate))
      .limit(1);

    if (!existing) {
      return candidate;
    }
  }

  return `PUB-${year}-${Date.now()}`;
}

export interface InsertSubmissionRecordParams {
  kode?: string;
  userId?: string | null;
  judulKarya: string;
  kategori: string;
  penulis?: string;
  daftarPenulis: string[];
  isbn?: string | null;
  tahunTerbit?: string | null;
  harga?: number | null;
  deskripsi: string;
  kataKunci: string[];
  aset: Array<{ nama: string; tipe: string; ukuran: string; url?: string; isPreview?: boolean }>;
  createdAt?: Date;
}

export async function insertSubmissionRecord(params: InsertSubmissionRecordParams) {
  const authors =
    params.daftarPenulis.length > 0
      ? params.daftarPenulis
      : params.penulis
        ? [params.penulis]
        : [];
  const primaryAuthor = params.penulis ?? authors[0] ?? null;
  const kode = params.kode ?? (await generateSubmissionCode());

  const created = await db.transaction(async (tx) => {
    const [submission] = await tx
      .insert(submissions)
      .values({
        kode,
        userId: params.userId ?? null,
        judulKarya: params.judulKarya,
        kategori: params.kategori,
        penulis: primaryAuthor,
        status: "menunggu",
        isbn: params.isbn ?? null,
        tahunTerbit: params.tahunTerbit ?? null,
        harga: params.harga ?? null,
        deskripsi: params.deskripsi,
        ...(params.createdAt ? { createdAt: params.createdAt } : {}),
      })
      .returning();

    if (authors.length > 0) {
      await tx.insert(submissionAuthors).values(
        authors.map((nama, index) => ({
          submissionId: submission.id,
          nama,
          urutan: index,
        })),
      );
    }

    if (params.kataKunci.length > 0) {
      await tx.insert(submissionKeywords).values(
        params.kataKunci.map((kataKunci) => ({
          submissionId: submission.id,
          kataKunci,
        })),
      );
    }

    if (params.aset.length > 0) {
      await tx.insert(submissionAssets).values(
        params.aset.map((asset, index) => ({
          submissionId: submission.id,
          nama: asset.nama,
          tipe: asset.tipe,
          ukuran: asset.ukuran,
          url: asset.url ?? null,
          isPreview: Boolean(asset.isPreview),
          urutan: index,
        })),
      );
    }

    return submission;
  });

  const serialized = {
    id: created.id,
    kode: created.kode,
    judulKarya: created.judulKarya,
    kategori: created.kategori,
    tanggalPengajuan: formatDateId(created.createdAt),
    createdAt: created.createdAt,
    penulis: created.penulis ?? authors[0],
    status: created.status,
    isbn: created.isbn ?? undefined,
    tahunTerbit: created.tahunTerbit ?? undefined,
    harga: created.harga ?? undefined,
    deskripsi: created.deskripsi ?? undefined,
    kataKunci: params.kataKunci,
    daftarPenulis: authors,
    aset: params.aset,
    processedAt: created.processedAt,
  };

  submissionEvents.emitCreated({
    id: serialized.id,
    kode: serialized.kode,
    judulKarya: serialized.judulKarya,
    createdAt: serialized.createdAt,
  });
  return serialized;
}

async function requireSubmissionByIdentifier(identifier: string) {
  const [submission] = isUuid(identifier)
    ? await db.select().from(submissions).where(eq(submissions.id, identifier)).limit(1)
    : await db
        .select()
        .from(submissions)
        .where(eq(submissions.kode, identifier))
        .limit(1);

  if (!submission) {
    throw new HttpError(404, "Pengajuan tidak ditemukan.");
  }

  return submission;
}

export async function createSubmission(req: Request, res: Response) {
  const input = req.body as CreateSubmissionInput;
  const user = req.user!;

  const serialized = await insertSubmissionRecord({
    userId: user.id,
    judulKarya: input.judulKarya,
    kategori: input.kategori,
    penulis: input.penulis,
    daftarPenulis: input.daftarPenulis,
    isbn: input.isbn ?? null,
    tahunTerbit: input.tahunTerbit ?? null,
    harga: input.harga ?? null,
    deskripsi: input.deskripsi,
    kataKunci: input.kataKunci,
    aset: input.aset,
  });

  res.status(201).json({
    success: true,
    message: "Pengajuan publikasi berhasil dikirim.",
    data: serialized,
  });
}

export async function signPublicSubmissionUpload(req: Request, res: Response) {
  const { files } = req.body as SignPublicSubmissionUploadInput;
  const uploads = await createSignedUploadUrls(
    files.map((file) => ({
      purpose: file.isPreview ? "submission-preview" : "submission-image",
      file,
    })),
  );

  res.status(201).json({
    success: true,
    message: "Signed upload URL lampiran pengajuan berhasil dibuat.",
    data: { uploads },
  });
}

export async function createPublicSubmission(req: Request, res: Response) {
  const input = req.body as PublicSubmissionInput;

  const [[matchedCategory], kode] = await Promise.all([
    db
      .select({ nama: categories.nama })
      .from(categories)
      .where(sql`lower(${categories.nama}) = ${input.kategori.trim().toLowerCase()}`)
      .limit(1),
    generateSubmissionCode(),
  ]);

  if (!matchedCategory) {
    throw new HttpError(422, "Kategori tidak ditemukan di daftar kategori aktif.");
  }

  const serialized = await insertSubmissionRecord({
    kode,
    userId: null,
    judulKarya: input.judulKarya,
    kategori: matchedCategory.nama,
    penulis: input.penulis,
    daftarPenulis: input.daftarPenulis,
    isbn: input.isbn ?? null,
    tahunTerbit: input.tahunTerbit ?? null,
    harga: input.harga ?? null,
    deskripsi: input.deskripsi,
    kataKunci: input.kataKunci,
    aset: input.aset,
  });

  res.status(201).json({
    success: true,
    message: "Pengajuan publikasi berhasil dikirim.",
    data: serialized,
  });
}

export function streamAdminSubmissions(req: Request, res: Response) {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);

  const unsubscribe = submissionEvents.onCreated((payload) => {
    res.write(`event: submission-created\ndata: ${JSON.stringify(payload)}\n\n`);
  });

  const heartbeat = setInterval(() => {
    res.write(`: ping\n\n`);
  }, 25_000);

  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
}

async function listSubmissions(
  req: Request,
  res: Response,
  scope: "mine" | "admin",
) {
  const query = res.locals.query as SubmissionListQuery;
  const { page, limit, offset } = getPagination(query);
  const conditions: SQL[] = [];

  if (scope === "mine") {
    conditions.push(eq(submissions.userId, req.user!.id));
  }

  if (query.status) {
    conditions.push(eq(submissions.status, query.status));
  }

  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(submissions.judulKarya, pattern),
        ilike(submissions.kode, pattern),
        ilike(submissions.penulis, pattern),
        ilike(submissions.kategori, pattern),
      )!,
    );
  }

  if (query.startDate) {
    conditions.push(gte(submissions.createdAt, startOfDay(query.startDate)));
  }

  if (query.endDate) {
    conditions.push(lte(submissions.createdAt, endOfDay(query.endDate)));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [[{ value: total }], rows] = await Promise.all([
    db.select({ value: count() }).from(submissions).where(where),
    db
      .select()
      .from(submissions)
      .where(where)
      .orderBy(desc(submissions.createdAt))
      .limit(limit)
      .offset(offset),
  ]);

  res.json({
    success: true,
    message: "Daftar pengajuan berhasil diambil.",
    data: await serializeSubmissions(rows),
    meta: paginationMeta(page, limit, Number(total)),
  });
}

export async function listMySubmissions(req: Request, res: Response) {
  await listSubmissions(req, res, "mine");
}

export async function listAdminSubmissions(req: Request, res: Response) {
  await listSubmissions(req, res, "admin");
}

export async function getSubmissionDetail(req: Request<{ id: string }>, res: Response) {
  const submission = await requireSubmissionByIdentifier(req.params.id);

  if (req.user!.role !== "admin" && submission.userId !== req.user!.id) {
    throw new HttpError(404, "Pengajuan tidak ditemukan.");
  }

  const [serialized] = await serializeSubmissions([submission]);

  res.json({
    success: true,
    message: "Detail pengajuan berhasil diambil.",
    data: serialized,
  });
}

async function setSubmissionStatus(
  submission: SubmissionRow,
  status: UpdateSubmissionStatusInput["status"],
) {
  const now = new Date();

  const [updated] = await db
    .update(submissions)
    .set({
      status,
      updatedAt: now,
      ...(status !== "menunggu"
        ? { processedAt: submission.processedAt ?? now }
        : {}),
    })
    .where(eq(submissions.id, submission.id))
    .returning();

  return updated;
}

export async function updateSubmissionStatus(req: Request<{ id: string }>, res: Response) {
  const { status } = req.body as UpdateSubmissionStatusInput;
  const submission = await requireSubmissionByIdentifier(req.params.id);

  const updated = await setSubmissionStatus(submission, status);
  const [serialized] = await serializeSubmissions([updated]);

  res.json({
    success: true,
    message: "Status pengajuan berhasil diperbarui.",
    data: serialized,
  });
}
