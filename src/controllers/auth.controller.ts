import { randomInt } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Request, Response } from "express";

import { db } from "../db";
import { addresses, passwordResetTokens, users, type AddressRow, type UserRow } from "../db/schema";
import { config } from 'dotenv';
config({ path: '.env' }); // or .env.local
import { HttpError } from "../lib/http-error";
import { signAuthToken } from "../lib/jwt";
import { hashPassword, verifyPassword } from "../lib/password";
import { serializeAddress } from "../lib/serializers";
import { invalidateAuthUserCache, primeAuthUserCache } from "../middleware/auth.js";
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  VerifyOtpInput,
} from "../validators/schemas.js";

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function generateOtp(): string {
  return String(randomInt(100000, 1000000));
}

function serializePublicUser(user: UserRow, addressRows: AddressRow[]) {
  return {
    id: user.id,
    nama: user.nama,
    email: user.email,
    role: user.role,
    alamatList: addressRows.map(serializeAddress),
    createdAt: user.createdAt,
  };
}

export async function toPublicUser(user: UserRow) {
  const addressRows = await db
    .select()
    .from(addresses)
    .where(eq(addresses.userId, user.id))
    .orderBy(addresses.createdAt);

  return serializePublicUser(user, addressRows);
}

function createSession(user: UserRow) {
  return signAuthToken({
    sub: user.id,
    email: user.email,
    role: user.role,
  });
}

export async function register(req: Request, res: Response) {
  const { nama, alamat, email, password } = req.body as RegisterInput;
  const cleanEmail = normalizeEmail(email);
  const passwordHash = await hashPassword(password);

  const { user, addressRows } = await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ nama, email: cleanEmail, passwordHash, role: "user" })
      .onConflictDoNothing({ target: users.email })
      .returning();

    if (!user) throw new HttpError(409, "Email sudah digunakan.");
    if (!alamat) return { user, addressRows: [] };

    // Save the supplied address with the account. The buyer completes shipping details later.
    const addressRows = await tx
      .insert(addresses)
      .values({
        userId: user.id,
        namaPenerima: user.nama,
        alamatLengkap: alamat,
        telepon: "",
        provinsi: "",
        kota: "",
        kodePos: "",
      })
      .returning();

    return { user, addressRows };
  });

  primeAuthUserCache(user);

  res.status(201).json({
    success: true,
    message: "Akun berhasil dibuat.",
    data: {
      user: serializePublicUser(user, addressRows),
      token: createSession(user),
    },
  });
}

export async function login(req: Request, res: Response) {
  const { email, password } = req.body as LoginInput;
  const cleanEmail = normalizeEmail(email);

  const [user] = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);

  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError(401, "Email atau kata sandi salah.");
  }

  primeAuthUserCache(user);

  res.json({
    success: true,
    message: "Login berhasil.",
    data: {
      user: await toPublicUser(user),
      token: createSession(user),
    },
  });
}

export async function loginAdmin(req: Request, res: Response) {
  const { email, password } = req.body as LoginInput;
  const cleanEmail = normalizeEmail(email);

  const [user] = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);

  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError(401, "Kredensial admin tidak valid.");
  }

  if (user.role !== "admin") {
    throw new HttpError(403, "Akses ditolak: akun tidak memiliki hak akses admin.");
  }

  primeAuthUserCache(user);

  res.json({
    success: true,
    message: "Login admin berhasil.",
    data: {
      user: await toPublicUser(user),
      token: createSession(user),
    },
  });
}

export async function logout(_req: Request, res: Response) {
  // JWTs are stateless; the client simply discards the token.
  res.json({ success: true, message: "Logout berhasil." });
}

export async function me(req: Request, res: Response) {
  const [[user], addressRows] = await Promise.all([
    db.select().from(users).where(eq(users.id, req.user!.id)).limit(1),
    db
      .select()
      .from(addresses)
      .where(eq(addresses.userId, req.user!.id))
      .orderBy(addresses.createdAt),
  ]);

  if (!user) {
    throw new HttpError(404, "Pengguna tidak ditemukan.");
  }

  primeAuthUserCache(user);

  res.json({
    success: true,
    message: "Profil pengguna berhasil diambil.",
    data: serializePublicUser(user, addressRows),
  });
}

export async function requestPasswordReset(req: Request, res: Response) {
  const { email } = req.body as ForgotPasswordInput;
  const cleanEmail = normalizeEmail(email);

  const [user] = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);

  if (!user) {
    throw new HttpError(404, "Email tidak ditemukan.");
  }

  const otp = generateOtp();
  const otpHash = await hashPassword(otp);

  const otpTtlMinutes = process.env.OTP_TTL_MINUTES;
  if (!otpTtlMinutes) {
    throw new Error("OTP_TTL_MINUTES is not set");
  }

  const expiresAt = new Date(Date.now() + parseInt(otpTtlMinutes) * 60 * 1000);

  // Invalidate any outstanding token for this account before issuing a new one.
  await db
    .delete(passwordResetTokens)
    .where(and(eq(passwordResetTokens.userId, user.id), isNull(passwordResetTokens.consumedAt)));

  await db.insert(passwordResetTokens).values({
    userId: user.id,
    email: cleanEmail,
    otpHash,
    expiresAt,
  });

  res.json({
    success: true,
    message: "OTP reset kata sandi berhasil dibuat.",
    data: {
      email: cleanEmail,
      expiresAt,
      // The mock frontend displays the OTP directly. In production the OTP
      // should be delivered by an email provider instead.
      ...(process.env.NODE_ENV !== "production" ? { otp } : {}),
    },
  });
}

export async function verifyOtp(req: Request, res: Response) {
  const { email, otp } = req.body as VerifyOtpInput;
  const cleanEmail = normalizeEmail(email);

  const [token] = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.email, cleanEmail),
        isNull(passwordResetTokens.consumedAt),
      ),
    )
    .orderBy(desc(passwordResetTokens.createdAt))
    .limit(1);

  if (!token) {
    throw new HttpError(400, "Token reset tidak ditemukan.");
  }

  if (token.expiresAt.getTime() < Date.now()) {
    throw new HttpError(400, "OTP sudah kedaluwarsa.");
  }

  if (!(await verifyPassword(otp, token.otpHash))) {
    throw new HttpError(400, "OTP tidak valid.");
  }

  await db
    .update(passwordResetTokens)
    .set({ verified: true })
    .where(eq(passwordResetTokens.id, token.id));

  res.json({ success: true, message: "OTP valid." });
}

export async function resetPassword(req: Request, res: Response) {
  const { email, password } = req.body as ResetPasswordInput;
  const cleanEmail = normalizeEmail(email);

  const [token] = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.email, cleanEmail),
        eq(passwordResetTokens.verified, true),
        isNull(passwordResetTokens.consumedAt),
      ),
    )
    .orderBy(desc(passwordResetTokens.createdAt))
    .limit(1);

  if (!token) {
    throw new HttpError(400, "Silakan verifikasi OTP terlebih dulu.");
  }

  if (token.expiresAt.getTime() < Date.now()) {
    throw new HttpError(400, "OTP sudah kedaluwarsa.");
  }

  const passwordHash = await hashPassword(password);

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, token.userId));

    await tx
      .update(passwordResetTokens)
      .set({ consumedAt: new Date() })
      .where(eq(passwordResetTokens.id, token.id));
  });

  invalidateAuthUserCache(token.userId);

  res.json({ success: true, message: "Kata sandi berhasil diperbarui." });
}
