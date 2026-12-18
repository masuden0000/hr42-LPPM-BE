import { inArray } from "drizzle-orm";

import { formatDateId } from "../../core/utils/format";
import { db } from "../../db";
import {
  submissionAssets,
  submissionAuthors,
  submissionKeywords,
  type SubmissionRow,
} from "../../db/schema";

export async function serializeSubmissions(rows: SubmissionRow[]) {
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);

  const [assetRows, authorRows, keywordRows] = await Promise.all([
    db.select().from(submissionAssets).where(inArray(submissionAssets.submissionId, ids)),
    db.select().from(submissionAuthors).where(inArray(submissionAuthors.submissionId, ids)),
    db.select().from(submissionKeywords).where(inArray(submissionKeywords.submissionId, ids)),
  ]);

  const assetsMap = new Map<
    string,
    Array<{ nama: string; tipe: string; ukuran: string; url?: string; isPreview: boolean }>
  >();
  for (const row of [...assetRows].sort((a, b) => a.urutan - b.urutan)) {
    const list = assetsMap.get(row.submissionId) ?? [];
    list.push({
      nama: row.nama,
      tipe: row.tipe,
      ukuran: row.ukuran,
      isPreview: row.isPreview,
      ...(row.url ? { url: row.url } : {}),
    });
    assetsMap.set(row.submissionId, list);
  }

  const authorsMap = new Map<string, string[]>();
  for (const row of [...authorRows].sort((a, b) => a.urutan - b.urutan)) {
    const list = authorsMap.get(row.submissionId) ?? [];
    list.push(row.nama);
    authorsMap.set(row.submissionId, list);
  }

  const keywordsMap = new Map<string, string[]>();
  for (const row of keywordRows) {
    const list = keywordsMap.get(row.submissionId) ?? [];
    list.push(row.kataKunci);
    keywordsMap.set(row.submissionId, list);
  }

  return rows.map((submission) => {
    const authors = authorsMap.get(submission.id) ?? [];
    return {
      id: submission.id,
      kode: submission.kode,
      judulKarya: submission.judulKarya,
      kategori: submission.kategori,
      tanggalPengajuan: formatDateId(submission.createdAt),
      createdAt: submission.createdAt,
      penulis: submission.penulis ?? authors[0],
      status: submission.status,
      isbn: submission.isbn ?? undefined,
      tahunTerbit: submission.tahunTerbit ?? undefined,
      harga: submission.harga ?? undefined,
      deskripsi: submission.deskripsi ?? undefined,
      kataKunci: keywordsMap.get(submission.id) ?? [],
      daftarPenulis: authors,
      aset: assetsMap.get(submission.id) ?? [],
      processedAt: submission.processedAt,
    };
  });
}
