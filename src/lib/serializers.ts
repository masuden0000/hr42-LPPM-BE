import { desc, inArray } from "drizzle-orm";

import { db } from "../db";
import {
  bookAuthors,
  bookDiscounts,
  bookImages,
  bookKeywords,
  categories,
  orderItems,
  payments,
  shipments,
  shipmentTrackingEvents,
  submissionAssets,
  submissionAuthors,
  submissionKeywords,
  type AddressRow,
  type BookRow,
  type OrderRow,
  type SubmissionRow,
} from "../db/schema";
import { formatDateId } from "./helpers";

function uniqueStrings(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function roundDimension(value: number | null | undefined): number | undefined {
  if (value === null || value === undefined || Number.isNaN(value)) return undefined;
  return Math.round(value * 100) / 100;
}

export function serializeAddress(address: AddressRow) {
  return {
    id: address.id,
    namaPenerima: address.namaPenerima,
    telepon: address.telepon,
    alamatLengkap: address.alamatLengkap,
    provinsi: address.provinsi,
    kota: address.kota,
    kodePos: address.kodePos,
    isDefault: address.isDefault,
  };
}

export async function serializeBooks(rows: BookRow[]) {
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const categoryIds = uniqueStrings(rows.map((row) => row.categoryId));

  const [categoryRows, authorRows, keywordRows, imageRows, discountRows] = await Promise.all([
    categoryIds.length
      ? db.select().from(categories).where(inArray(categories.id, categoryIds))
      : Promise.resolve([]),
    db.select().from(bookAuthors).where(inArray(bookAuthors.bookId, ids)),
    db.select().from(bookKeywords).where(inArray(bookKeywords.bookId, ids)),
    db.select().from(bookImages).where(inArray(bookImages.bookId, ids)),
    db.select().from(bookDiscounts).where(inArray(bookDiscounts.bookId, ids)),
  ]);

  const categoryMap = new Map(categoryRows.map((row) => [row.id, row.nama]));
  const discountMap = new Map(discountRows.map((row) => [row.bookId, row]));

  const authorsMap = new Map<string, string[]>();
  for (const row of [...authorRows].sort((a, b) => a.urutan - b.urutan)) {
    const list = authorsMap.get(row.bookId) ?? [];
    list.push(row.nama);
    authorsMap.set(row.bookId, list);
  }

  const keywordsMap = new Map<string, string[]>();
  for (const row of keywordRows) {
    const list = keywordsMap.get(row.bookId) ?? [];
    list.push(row.kataKunci);
    keywordsMap.set(row.bookId, list);
  }

  const imagesMap = new Map<string, string[]>();
  for (const row of [...imageRows].sort((a, b) => a.urutan - b.urutan)) {
    const list = imagesMap.get(row.bookId) ?? [];
    list.push(row.url);
    imagesMap.set(row.bookId, list);
  }

  return rows.map((book) => {
    const discount = discountMap.get(book.id);
    const authors = authorsMap.get(book.id) ?? [book.penulis];
    // Use the same ordered gallery in Kelola Produk and on the storefront.
    const images = uniqueStrings([book.coverUrl, ...(imagesMap.get(book.id) ?? [])]);

    return {
      id: book.id,
      slug: book.slug,
      judul: book.judul,
      penulis: book.penulis,
      harga: book.harga,
      coverUrl: images[0] ?? "",
      kategori: book.categoryId ? (categoryMap.get(book.categoryId) ?? "") : "",
      categoryId: book.categoryId,
      status: book.status,
      terakhirDiubah: formatDateId(book.updatedAt),
      updatedAt: book.updatedAt,
      createdAt: book.createdAt,
      deskripsi: book.deskripsi ?? undefined,
      isbn: book.isbn ?? undefined,
      tahunTerbit: book.tahunTerbit ?? undefined,
      berat: roundDimension(book.berat),
      panjang: roundDimension(book.panjang),
      lebar: roundDimension(book.lebar),
      tinggi: roundDimension(book.tinggi),
      kataKunci: keywordsMap.get(book.id) ?? [],
      daftarPenulis: authors,
      gambarProduk: images,
      previewDokumen: book.previewUrl
        ? {
            nama: book.previewNama || "Dokumen Preview",
            tipe: book.previewTipe || "PDF",
            ukuran: book.previewUkuran || "—",
            url: book.previewUrl,
          }
        : null,
      submissionId: book.submissionId,
      discount: discount
        ? {
            originalPrice: discount.originalPrice,
            discountLabel: discount.discountLabel,
          }
        : undefined,
    };
  });
}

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

export async function serializeOrders(rows: OrderRow[]) {
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);

  const [itemRows, paymentRows, shipmentRows, events] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, ids)),
    db.select().from(payments).where(inArray(payments.orderId, ids)),
    db.select().from(shipments).where(inArray(shipments.orderId, ids)),
    db
      .select()
      .from(shipmentTrackingEvents)
      .where(
        inArray(
          shipmentTrackingEvents.shipmentId,
          db.select({ id: shipments.id }).from(shipments).where(inArray(shipments.orderId, ids)),
        ),
      )
      .orderBy(desc(shipmentTrackingEvents.occurredAt)),
  ]);

  const itemsMap = new Map<string, typeof itemRows>();
  for (const row of itemRows) {
    const list = itemsMap.get(row.orderId) ?? [];
    list.push(row);
    itemsMap.set(row.orderId, list);
  }

  const history = new Map<string, {time: Date; label: string; location?: string}[]>();
  for (const event of events) {
    const list = history.get(event.shipmentId) ?? [];
    list.push({time: event.occurredAt, label: event.description || event.status, location: event.location ?? undefined});
    history.set(event.shipmentId, list);
  }
  const shippingMap = new Map(shipmentRows.map(row => [row.orderId, {
    status: row.status, history: history.get(row.id) ?? [],
  }]));
  const paymentMap = new Map(paymentRows.map((row) => [row.orderId, row]));

  return rows.map((order) => {
    const items = itemsMap.get(order.id) ?? [];
    const payment = paymentMap.get(order.id);
    const firstItem = items[0];

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      items: items.map((item) => ({
        bookId: item.bookId ?? "",
        qty: item.qty,
        hargaSnapshot: item.harga,
        judul: item.judul,
        penulis: item.penulis ?? undefined,
        coverUrl: item.coverUrl ?? undefined,
        lineTotal: item.lineTotal,
      })),
      subtotal: order.subtotal,
      shipping: {
        courier: order.courierName ?? undefined,
        trackingNumber: order.trackingNumber ?? undefined,
        history: [],
        ...shippingMap.get(order.id),
      },
      shippingFee: order.shippingFee,
      adminFee: order.adminFee,
      biayaLayanan: order.adminFee,
      discountTotal: order.discountTotal,
      total: order.total,
      address: {
        id: order.addressId ?? "",
        namaPenerima: order.recipientName,
        telepon: order.recipientPhone,
        alamatLengkap: order.fullAddress,
        provinsi: order.province,
        kota: order.city,
        kodePos: order.postalCode,
      },
      paymentMethod: order.paymentMethod,
      vaNumber: order.vaNumber ?? undefined,
      status: order.status,
      createdAt: order.createdAt,
      paidAt: order.paidAt,
      customerName: order.customerName ?? undefined,
      customerEmail: order.customerEmail ?? undefined,
      firstProductTitle: firstItem?.judul,
      otherProductsCount: Math.max(0, items.length - 1),
      payment: payment
        ? {
            id: payment.id,
            method: payment.method,
            vaNumber: payment.vaNumber,
            amount: payment.amount,
            status: payment.status,
            paidAt: payment.paidAt,
            expiresAt: payment.expiresAt,
          }
        : undefined,
    };
  });
}
