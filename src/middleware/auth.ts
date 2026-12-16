import { eq } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";

import { db } from "../db/index.js";
import { users } from "../db/schema.js";
import { HttpError } from "../lib/http-error.js";
import { verifyAuthToken } from "../lib/jwt.js";

const AUTH_USER_CACHE_TTL_MS = 60_000;
const MAX_AUTH_CACHE_ENTRIES = 1000;

interface CachedAuthUser {
  user: NonNullable<Request["user"]>;
  expiresAt: number;
}

const authUserCache = new Map<string, CachedAuthUser>();

export function primeAuthUserCache(user: NonNullable<Request["user"]>) {
  if (authUserCache.size >= MAX_AUTH_CACHE_ENTRIES) {
    authUserCache.clear();
  }

  authUserCache.set(user.id, {
    user: {
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role,
    },
    expiresAt: Date.now() + AUTH_USER_CACHE_TTL_MS,
  });
}

export function invalidateAuthUserCache(userId?: string) {
  if (!userId) {
    authUserCache.clear();
    return;
  }

  authUserCache.delete(userId);
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;

    if (!header?.startsWith("Bearer ")) {
      throw new HttpError(401, "Token autentikasi tidak ditemukan.");
    }

    const token = header.slice("Bearer ".length).trim();

    if (!token) {
      throw new HttpError(401, "Token autentikasi tidak ditemukan.");
    }

    let payload;

    try {
      payload = verifyAuthToken(token);
    } catch {
      throw new HttpError(401, "Token autentikasi tidak valid atau sudah kedaluwarsa.");
    }

    const cached = authUserCache.get(payload.sub);
    if (cached && cached.expiresAt > Date.now()) {
      req.user = cached.user;
      next();
      return;
    }

    const [user] = await db
      .select({
        id: users.id,
        nama: users.nama,
        email: users.email,
        role: users.role,
      })
      .from(users)
      .where(eq(users.id, payload.sub))
      .limit(1);

    if (!user) {
      authUserCache.delete(payload.sub);
      throw new HttpError(401, "Akun tidak ditemukan.");
    }

    const authUser = {
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role,
    };
    primeAuthUserCache(authUser);
    req.user = authUser;

    next();
  } catch (error) {
    next(error);
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) {
    next(new HttpError(401, "Autentikasi diperlukan."));
    return;
  }

  if (req.user.role !== "admin") {
    next(new HttpError(403, "Akses ditolak: akun tidak memiliki hak akses admin."));
    return;
  }

  next();
}
