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
  type SQL,
} from "drizzle-orm";
import type { Request, Response } from "express";

import { db } from "../db";
import {
  submissionAssets,
  submissionAuthors,
  submissionKeywords,
  submissions,
  type SubmissionRow,
} from "../db/schema";
import { endOfDay, isUuid, startOfDay } from "../lib/helpers";
import { HttpError } from "../lib/http-error";
import { getPagination, paginationMeta } from "../lib/pagination";
import { serializeSubmissions } from "../lib/serializers";
import type {
  CreateSubmissionInput,
  SubmissionListQuery,
  UpdateSubmissionStatusInput,
} from "../validators/schemas.js";

async function generateSubmissionCode(): Promise<string> {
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
  const authors =
    input.daftarPenulis.length > 0
      ? input.daftarPenulis
      : input.penulis
        ? [input.penulis]
        : [];
  const primaryAuthor = input.penulis ?? authors[0] ?? null;
  const kode = await generateSubmissionCode();

  const created = await db.transaction(async (tx) => {
    const [submission] = await tx
      .insert(submissions)
      .values({
        kode,
        userId: user.id,
        judulKarya: input.judulKarya,
        kategori: input.kategori,
        penulis: primaryAuthor,
        status: "menunggu",
        isbn: input.isbn ?? null,
        tahunTerbit: input.tahunTerbit ?? null,
        harga: input.harga ?? null,
        deskripsi: input.deskripsi,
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

    if (input.kataKunci.length > 0) {
      await tx.insert(submissionKeywords).values(
        input.kataKunci.map((kataKunci) => ({
          submissionId: submission.id,
          kataKunci,
        })),
      );
    }

    if (input.aset.length > 0) {
      await tx.insert(submissionAssets).values(
        input.aset.map((asset, index) => ({
          submissionId: submission.id,
          nama: asset.nama,
          tipe: asset.tipe,
          ukuran: asset.ukuran,
          url: asset.url ?? null,
          urutan: index,
        })),
      );
    }

    return submission;
  });

  const [serialized] = await serializeSubmissions([created]);

  res.status(201).json({
    success: true,
    message: "Pengajuan publikasi berhasil dikirim.",
    data: serialized,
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

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(submissions)
    .where(where);

  const rows = await db
    .select()
    .from(submissions)
    .where(where)
    .orderBy(desc(submissions.createdAt))
    .limit(limit)
    .offset(offset);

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

export async function processSubmission(req: Request<{ id: string }>, res: Response) {
  const submission = await requireSubmissionByIdentifier(req.params.id);
  const updated = await setSubmissionStatus(submission, "diproses");
  const [serialized] = await serializeSubmissions([updated]);

  res.json({
    success: true,
    message: "Pengajuan berhasil diproses.",
    data: serialized,
  });
}
