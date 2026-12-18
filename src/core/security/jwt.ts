import jwt, { type SignOptions } from "jsonwebtoken";

import type { UserRole } from "../constants";
import { env } from "../env";

export interface AuthTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
}

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
  });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);

  if (typeof decoded === "string" || !decoded.sub) {
    throw new Error("Token tidak valid.");
  }

  return {
    sub: String(decoded.sub),
    email: String(decoded.email ?? ""),
    role: decoded.role as UserRole,
  };
}
