import { and, count, eq } from "drizzle-orm";
import type { Request, Response } from "express";

import { MAX_SAVED_ADDRESSES } from "../../core/constants";
import { db } from "../../db";
import { addresses } from "../../db/schema";
import { HttpError } from "../../core/http/http-error";
import { serializeAddress } from "./account.serializer";
import type { AddressPayloadInput, UpdateAddressInput } from "./account.schema";

async function getOwnedAddress(userId: string, addressId: string) {
  const [address] = await db
    .select()
    .from(addresses)
    .where(and(eq(addresses.id, addressId), eq(addresses.userId, userId)))
    .limit(1);

  if (!address) {
    throw new HttpError(404, "Alamat tidak ditemukan.");
  }

  return address;
}

export async function listAddresses(req: Request, res: Response) {
  const rows = await db
    .select()
    .from(addresses)
    .where(eq(addresses.userId, req.user!.id))
    .orderBy(addresses.createdAt);

  res.json({
    success: true,
    message: "Daftar alamat berhasil diambil.",
    data: rows.map(serializeAddress),
  });
}

export async function createAddress(req: Request, res: Response) {
  const payload = req.body as AddressPayloadInput;
  const userId = req.user!.id;

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(addresses)
    .where(eq(addresses.userId, userId));

  if (Number(total) >= MAX_SAVED_ADDRESSES) {
    throw new HttpError(400, "Maksimal 5 alamat tersimpan.");
  }

  const [created] = await db
    .insert(addresses)
    .values({
      userId,
      namaPenerima: payload.namaPenerima,
      telepon: payload.telepon,
      alamatLengkap: payload.alamatLengkap,
      provinsi: payload.provinsi,
      kota: payload.kota,
      kodePos: payload.kodePos,
    })
    .returning();

  res.status(201).json({
    success: true,
    message: "Alamat berhasil ditambahkan.",
    data: serializeAddress(created),
  });
}

export async function updateAddress(req: Request<{ id: string }>, res: Response) {
  const { id } = req.params;
  const payload = req.body as UpdateAddressInput;
  const userId = req.user!.id;

  await getOwnedAddress(userId, id);

  const [updated] = await db
    .update(addresses)
    .set({
      ...payload,
      updatedAt: new Date(),
    })
    .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
    .returning();

  res.json({
    success: true,
    message: "Alamat berhasil diperbarui.",
    data: serializeAddress(updated),
  });
}

export async function deleteAddress(req: Request<{ id: string }>, res: Response) {
  const { id } = req.params;
  const userId = req.user!.id;

  await getOwnedAddress(userId, id);

  await db
    .delete(addresses)
    .where(and(eq(addresses.id, id), eq(addresses.userId, userId)));

  res.json({ success: true, message: "Alamat berhasil dihapus." });
}
