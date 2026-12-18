import { and, asc, count, desc, eq, gt, ilike, inArray, or, sql, sum, type SQL } from "drizzle-orm";
import type { Request, Response } from "express";

import { db } from "../db";
import { bookDiscounts, books, categories, orderItems, orders, payments } from "../db/schema";
import { getPagination, paginationMeta } from "../lib/pagination";
import { serializeBooks } from "../lib/serializers";
import { requireBookByIdentifier } from "../lib/catalog-helpers";
import type { BookListQuery, BookSearchQuery } from "../validators/schemas.js";

function sortExpression(sort: BookListQuery["sort"]) {
  switch (sort) {
    case "price_asc":
    case "termurah":
      return asc(books.harga);
    case "price_desc":
    case "termahal":
      return desc(books.harga);
    case "title_asc":
    case "judul":
      return asc(books.judul);
    case "newest":
    case "terbaru":
    default:
      return desc(books.createdAt);
  }
}

function buildBookConditions(query: BookListQuery, onlyPublished: boolean) {
  const conditions: SQL[] = [];

  if (onlyPublished) {
    conditions.push(eq(books.status, "published"));
  } else if (query.status) {
    conditions.push(eq(books.status, query.status));
  }

  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(books.judul, pattern),
        ilike(books.penulis, pattern),
        ilike(books.isbn, pattern),
      )!,
    );
  }

  if (query.kategori) {
    conditions.push(
      inArray(
        books.categoryId,
        db
          .select({ id: categories.id })
          .from(categories)
          .where(sql`lower(${categories.nama}) = ${query.kategori.toLowerCase()}`),
      ),
    );
  }

  return conditions.length > 0 ? and(...conditions)! : undefined;
}

const SEARCH_STOP_WORDS = new Set([
  "dan",
  "atau",
  "yang",
  "di",
  "ke",
  "dari",
  "untuk",
  "pada",
  "dengan",
  "dalam",
  "tentang",
  "atas",
  "bagi",
  "oleh",
  "the",
  "and",
  "for",
  "of",
  "in",
]);

// Bilingual / academic concept clusters so semantic queries match related Indonesian & English topics.
const SEMANTIC_CONCEPT_CLUSTERS: string[][] = [
  ["ai", "kecerdasan buatan", "artificial intelligence", "generatif", "pembelajaran mesin"],
  ["keamanan", "siber", "cyber", "privasi", "perlindungan data", "risiko", "audit"],
  ["data", "sains data", "analitik", "statistik", "python", "biostatistika", "numerik"],
  ["pendidikan", "pembelajaran", "kurikulum", "perguruan tinggi", "kampus", "mahasiswa", "kuliah", "buku ajar"],
  ["bisnis", "kewirausahaan", "umkm", "manajemen", "korporat", "perbankan", "akuntansi", "pemasaran"],
  ["ekonomi", "fiskal", "keuangan", "inklusif", "inklusi", "ekonometrika", "sirkular", "pasar"],
  ["hukum", "regulasi", "legislasi", "kontrak", "arbitrase", "sengketa", "advokasi", "ketenagakerjaan"],
  ["kesehatan", "kedokteran", "epidemiologi", "klinis", "medis", "penyakit", "sanitasi"],
  ["energi", "terbarukan", "surya", "daya", "listrik", "jaringan mikro"],
  ["lingkungan", "ekologi", "hijau", "berkelanjutan", "pertanian", "pangan", "konservasi"],
  ["psikologi", "mental", "mindset", "kesejahteraan", "resiliensi", "produktivitas", "perilaku"],
  ["pemerintahan", "publik", "kebijakan", "politik", "daerah", "tata kelola", "administrasi negara"],
  ["diplomasi", "maritim", "geopolitik", "asean", "internasional", "hubungan internasional"],
  ["bahasa", "linguistik", "korpus", "sastra", "wacana", "nusantara"],
  ["digital", "teknologi", "komputasi", "awan", "sistem informasi", "terdistribusi", "modern"],
];

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsTerm(text: string, term: string): boolean {
  if (!text || !term) return false;
  const escaped = escapeRegExp(term);
  if (term.includes(" ")) {
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i");
    return re.test(text);
  }
  const re =
    term.length <= 4
      ? new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i")
      : new RegExp(`(?:^|[^a-z0-9])${escaped}`, "i");
  return re.test(text);
}

function extractSearchTerms(rawQuery: string) {
  const normalized = rawQuery.trim().toLowerCase();
  const rawTokens = normalized
    .split(/[^a-z0-9]+/i)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !SEARCH_STOP_WORDS.has(token));

  const queryTerms = rawTokens.length > 0 ? [...new Set(rawTokens)] : normalized ? [normalized] : [];
  const relatedTerms = new Set<string>();

  for (const cluster of SEMANTIC_CONCEPT_CLUSTERS) {
    const hitsCluster = cluster.some((concept) => {
      if (containsTerm(normalized, concept)) return true;
      const conceptWords = concept.split(/\s+/);
      return queryTerms.some((term) =>
        term.length <= 4 ? conceptWords.includes(term) : conceptWords.some((w) => w.startsWith(term))
      );
    });
    if (hitsCluster) {
      for (const concept of cluster) {
        if (!queryTerms.includes(concept)) {
          relatedTerms.add(concept);
        }
      }
    }
  }

  return {
    normalized,
    queryTerms,
    relatedTerms: [...relatedTerms],
  };
}

export async function searchBooks(req: Request, res: Response) {
  const { q, limit } = res.locals.query as BookSearchQuery;
  const { normalized, queryTerms, relatedTerms } = extractSearchTerms(q);

  if (!normalized) {
    res.json({
      success: true,
      message: "Masukkan kata kunci untuk mencari buku.",
      data: [],
      meta: { query: "", total: 0, returned: 0, queryTerms: [], relatedTerms: [] },
    });
    return;
  }

  const allSearchTerms = [...new Set([...queryTerms, ...relatedTerms])];
  const likeFilters = allSearchTerms.flatMap((term) => {
    if (term.length <= 3) {
      const boundaryRegex = `\\m${escapeRegExp(term)}\\M`;
      return [sql`${books.judul} ~* ${boundaryRegex}`, sql`${books.deskripsi} ~* ${boundaryRegex}`];
    }
    const pattern = `%${term}%`;
    return [ilike(books.judul, pattern), ilike(books.deskripsi, pattern)];
  });

  const tsTokens = queryTerms
    .map((term) => term.replace(/[^a-z0-9]/gi, ""))
    .filter((term) => term.length >= 2);
  const orTsQueryString = tsTokens
    .map((term) => (term.length <= 3 ? term : `${term}:*`))
    .join(" | ");

  const weightedVector = sql`
    setweight(to_tsvector('indonesian', coalesce(${books.judul}, '')), 'A') ||
    setweight(to_tsvector('indonesian', coalesce(${books.deskripsi}, '')), 'B')
  `;

  const tsRankExpr = orTsQueryString
    ? sql<number>`coalesce(ts_rank_cd(${weightedVector}, to_tsquery('indonesian', ${orTsQueryString})), 0)`
    : sql<number>`0`;
  const webRankExpr = sql<number>`coalesce(ts_rank_cd(${weightedVector}, websearch_to_tsquery('indonesian', ${normalized})), 0)`;
  const trgmThreshold = normalized.length <= 4 ? 0.6 : 0.3;
  const trgmTitleExpr = sql<number>`coalesce(extensions.word_similarity(${normalized}, coalesce(${books.judul}, '')), 0)`;
  const trgmDescExpr = sql<number>`coalesce(extensions.word_similarity(${normalized}, coalesce(${books.deskripsi}, '')), 0)`;

  const matchPredicate = or(
    ...(likeFilters.length > 0 ? likeFilters : []),
    ...(orTsQueryString ? [sql`${weightedVector} @@ to_tsquery('indonesian', ${orTsQueryString})`] : []),
    sql`${weightedVector} @@ websearch_to_tsquery('indonesian', ${normalized})`,
    sql`extensions.word_similarity(${normalized}, coalesce(${books.judul}, '')) >= ${trgmThreshold}`,
    sql`extensions.word_similarity(${normalized}, coalesce(${books.deskripsi}, '')) >= ${trgmThreshold}`,
  )!;

  const candidateRows = await db
    .select({
      book: books,
      ftsRank: sql<number>`greatest(${tsRankExpr}, ${webRankExpr})`,
      trgmTitle: trgmTitleExpr,
      trgmDesc: trgmDescExpr,
    })
    .from(books)
    .where(and(eq(books.status, "published"), matchPredicate))
    .limit(60);

  const scored = candidateRows
    .map(({ book, ftsRank, trgmTitle, trgmDesc }) => {
      const lowerTitle = book.judul.toLowerCase();
      const lowerDesc = (book.deskripsi ?? "").toLowerCase();
      const matchedInSet = new Set<"judul" | "deskripsi">();
      const matchedDirectTerms: string[] = [];
      const matchedSemanticTerms: string[] = [];

      const effectiveTrgmTitle = Number(trgmTitle || 0) >= trgmThreshold ? Number(trgmTitle || 0) : 0;
      const effectiveTrgmDesc = Number(trgmDesc || 0) >= trgmThreshold ? Number(trgmDesc || 0) : 0;
      let score = Number(ftsRank || 0) * 16 + effectiveTrgmTitle * 20 + effectiveTrgmDesc * 12;

      if (containsTerm(lowerTitle, normalized)) {
        score += 45;
        matchedInSet.add("judul");
      }
      if (containsTerm(lowerDesc, normalized)) {
        score += 24;
        matchedInSet.add("deskripsi");
      }

      let coveredQueryTokens = 0;
      for (const term of queryTerms) {
        const inTitle = containsTerm(lowerTitle, term);
        const inDesc = containsTerm(lowerDesc, term);
        if (inTitle || inDesc) {
          coveredQueryTokens += 1;
          matchedDirectTerms.push(term);
        }
        if (inTitle) {
          score += 22;
          matchedInSet.add("judul");
        }
        if (inDesc) {
          score += 12;
          matchedInSet.add("deskripsi");
        }
      }

      if (queryTerms.length > 1 && coveredQueryTokens === queryTerms.length) {
        score += 20;
      }

      for (const concept of relatedTerms) {
        const inTitle = containsTerm(lowerTitle, concept);
        const inDesc = containsTerm(lowerDesc, concept);
        if (inTitle || inDesc) {
          matchedSemanticTerms.push(concept);
        }
        if (inTitle) {
          score += 9;
          matchedInSet.add("judul");
        }
        if (inDesc) {
          score += 5;
          matchedInSet.add("deskripsi");
        }
      }

      if (matchedInSet.size === 0) {
        if (effectiveTrgmTitle >= trgmThreshold) matchedInSet.add("judul");
        if (effectiveTrgmDesc >= trgmThreshold || Number(ftsRank || 0) > 0) matchedInSet.add("deskripsi");
      }

      return {
        book,
        score,
        matchedIn: [...matchedInSet],
        matchedTerms: [...new Set([...matchedDirectTerms, ...matchedSemanticTerms])],
        isSemanticOnly: matchedDirectTerms.length === 0 && matchedSemanticTerms.length > 0,
      };
    })
    .filter((item) => item.score > 0.5)
    .sort((a, b) => b.score - a.score || b.book.createdAt.getTime() - a.book.createdAt.getTime());

  const limited = scored.slice(0, limit);
  const serialized = await serializeBooks(limited.map((entry) => entry.book));
  const maxScore = limited[0]?.score ?? 1;

  const data = serialized.map((book, index) => {
    const entry = limited[index]!;
    const relevancePercent = Math.min(99, Math.max(35, Math.round((entry.score / Math.max(maxScore, 1)) * 99)));
    return {
      ...book,
      searchMatch: {
        matchedIn: entry.matchedIn,
        matchedTerms: entry.matchedTerms,
        isSemanticOnly: entry.isSemanticOnly,
        relevancePercent,
      },
    };
  });

  res.json({
    success: true,
    message: "Pencarian katalog selesai.",
    data,
    meta: {
      query: q,
      total: scored.length,
      returned: data.length,
      queryTerms,
      relatedTerms: relatedTerms.slice(0, 8),
    },
  });
}

export async function listBooks(req: Request, res: Response) {
  const query = res.locals.query as BookListQuery;
  const { page, limit, offset } = getPagination(query);
  const where = buildBookConditions(query, true);

  const [[{ value: total }], rows] = await Promise.all([
    db.select({ value: count() }).from(books).where(where),
    db
      .select()
      .from(books)
      .where(where)
      .orderBy(sortExpression(query.sort), asc(books.id))
      .limit(limit)
      .offset(offset),
  ]);

  res.json({
    success: true,
    message: "Daftar buku berhasil diambil.",
    data: await serializeBooks(rows),
    meta: paginationMeta(page, limit, Number(total)),
  });
}

export async function getBookDetail(req: Request<{ id: string }>, res: Response) {
  const book = await requireBookByIdentifier(req.params.id);

  if (book.status !== "published") {
    // Do not leak drafts/archives through the public catalog endpoint.
    res.status(404).json({ success: false, message: "Buku tidak ditemukan." });
    return;
  }

  const [serialized] = await serializeBooks([book]);

  res.json({
    success: true,
    message: "Detail buku berhasil diambil.",
    data: serialized,
  });
}

export async function getBookCollections(_req: Request, res: Response) {
  const published = eq(books.status, "published");
  const limit = 8;
  // A payment subquery counts each order item once even if several payment rows exist,
  // while excluding failed or unpaid orders.
  const paidOrderIds = db
    .select({ id: payments.orderId })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .where(
      and(
        eq(payments.status, "paid"),
        inArray(orders.status, [
          "paid",
          "menunggu_pengiriman",
          "sedang_dikirim",
          "selesai",
        ]),
      ),
    );
  const sales = db
    .select({ bookId: orderItems.bookId, units: sum(orderItems.qty).as("units") })
    .from(orderItems)
    .where(inArray(orderItems.orderId, paidOrderIds))
    .groupBy(orderItems.bookId)
    .as("book_sales");
  const discountShare = sql`(${bookDiscounts.originalPrice} - ${books.harga})::numeric / NULLIF(${bookDiscounts.originalPrice}, 0)`;

  const [latest, promotions, bestsellers] = await Promise.all([
    db.select().from(books).where(published).orderBy(desc(books.createdAt), asc(books.id)).limit(limit),
    db
      .select({ book: books }).from(books)
      .innerJoin(bookDiscounts, eq(bookDiscounts.bookId, books.id))
      .where(and(published, gt(bookDiscounts.originalPrice, books.harga)))
      .orderBy(desc(discountShare), asc(books.id)).limit(limit),
    db
      .select({ book: books }).from(books)
      .innerJoin(sales, eq(sales.bookId, books.id))
      .where(published)
      .orderBy(desc(sales.units), asc(books.id)).limit(limit),
  ]);

  const promotionsBooks = promotions.map(({ book }) => book);
  const bestsellerBooks = bestsellers.map(({ book }) => book);
  // Load shared category, cover and discount data once for books appearing in more than one collection.
  const uniqueBooks = new Map([...latest, ...promotionsBooks, ...bestsellerBooks].map((book) => [book.id, book]));
  const serialized = new Map((await serializeBooks([...uniqueBooks.values()])).map((book) => [book.id, book]));

  res.json({
    success: true,
    message: "Koleksi buku berhasil diambil.",
    data: {
      latest: latest.map((book) => serialized.get(book.id)),
      promotions: promotionsBooks.map((book) => serialized.get(book.id)),
      bestsellers: bestsellerBooks.map((book) => serialized.get(book.id)),
    },
  });
}

export async function listCategories(_req: Request, res: Response) {
  const rows = await db
    .select({
      id: categories.id,
      nama: categories.nama,
      deskripsi: categories.deskripsi,
      totalBuku: count(books.id),
    })
    .from(categories)
    .leftJoin(books, and(eq(books.categoryId, categories.id), eq(books.status, "published")))
    .groupBy(categories.id)
    .orderBy(asc(categories.nama));

  res.json({
    success: true,
    message: "Daftar kategori berhasil diambil.",
    data: rows.map((row) => ({
      ...row,
      totalBuku: Number(row.totalBuku),
    })),
  });
}
