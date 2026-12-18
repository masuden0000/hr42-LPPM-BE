import { and, eq, ne } from "drizzle-orm";
import type { Request, Response } from "express";

import { db } from "../../db";
import { users } from "../../db/schema";
import { invalidateAuthUserCache, primeAuthUserCache } from "../../core/middleware/auth";
import { HttpError } from "../../core/http/http-error";
import { hashPassword, verifyPassword } from "../../core/security/password";
import { toPublicUser } from "../auth/auth.controller";
import {
  changeAdminPasswordSchema,
  type UpdateEmailInput,
  type UpdatePasswordInput,
  type UpdateProfileInput,
} from "./account.schema";

export async function updateProfile(req: Request, res: Response) {
  const { nama, email } = req.body as UpdateProfileInput;
  const userId = req.user!.id;
  const cleanEmail = email.trim().toLowerCase();

  const [emailOwner] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, cleanEmail), ne(users.id, userId)))
    .limit(1);

  if (emailOwner) {
    throw new HttpError(409, "Email sudah digunakan akun lain.");
  }

  const [updated] = await db
    .update(users)
    .set({
      nama: nama.trim(),
      email: cleanEmail,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning();

  if (!updated) {
    throw new HttpError(404, "Pengguna tidak ditemukan.");
  }

  primeAuthUserCache(updated);

  res.json({
    success: true,
    message: "Profil berhasil diperbarui.",
    data: await toPublicUser(updated),
  });
}

export async function updatePassword(req: Request, res: Response) {
  const userId = req.user!.id;
  const body = req.body as UpdatePasswordInput & { newPassword?: string };
  let nextPassword = body.newPassword ?? body.password;
  const currentPassword = body.currentPassword;

  if (req.user!.role === "admin") {
    const parsed = changeAdminPasswordSchema.safeParse({
      currentPassword: currentPassword ?? "",
      newPassword: nextPassword ?? "",
    });
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? "Data password tidak valid.");
    }
    nextPassword = parsed.data.newPassword;
  }

  if (!nextPassword) {
    throw new HttpError(400, "Kata sandi baru wajib diisi.");
  }

  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);

  if (!user) {
    throw new HttpError(404, "Pengguna tidak ditemukan.");
  }

  // The mock profile page only asks for the new password. If the client does
  // send the current password we verify it for an extra layer of safety.
  if (currentPassword && !(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new HttpError(
      400,
      req.user!.role === "admin" ? "Password saat ini salah." : "Kata sandi saat ini salah.",
    );
  }

  const passwordHash = await hashPassword(nextPassword);

  await db
    .update(users)
    .set({ passwordHash, updatedAt: new Date() })
    .where(eq(users.id, userId));

  invalidateAuthUserCache(userId);

  res.json({ success: true, message: "Password berhasil diperbarui." });
}

export async function updateEmail(req: Request, res: Response) {
  const userId = req.user!.id;
  const { currentPassword, newEmail } = req.body as UpdateEmailInput;
  const cleanEmail = newEmail.trim().toLowerCase();

  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) {
    throw new HttpError(404, "Pengguna tidak ditemukan.");
  }

  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new HttpError(400, "Password saat ini salah.");
  }

  if (user.email.toLowerCase() === cleanEmail) {
    throw new HttpError(422, "Email baru tidak boleh sama dengan email saat ini.");
  }

  const [emailOwner] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, cleanEmail), ne(users.id, userId)))
    .limit(1);

  if (emailOwner) {
    throw new HttpError(409, "Email sudah digunakan akun lain.");
  }

  const [updated] = await db
    .update(users)
    .set({
      email: cleanEmail,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning();

  if (!updated) {
    throw new HttpError(404, "Pengguna tidak ditemukan.");
  }

  primeAuthUserCache(updated);

  res.json({
    success: true,
    message: "Email berhasil diperbarui.",
    data: await toPublicUser(updated),
  });
}
