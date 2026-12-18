import { config as loadDotenv } from "dotenv";
import { z } from "zod";

loadDotenv({ path: ".env" });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().positive().default(8000),
  BASE_URL: z.string().trim().optional(),
  CORS_ORIGINS: z.string().trim().optional(),
  DATABASE_URL: z.string().trim().min(1, "DATABASE_URL wajib diset."),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().optional(),
  DATABASE_SSL: z.string().optional(),
  JWT_SECRET: z.string().trim().min(1, "JWT_SECRET wajib diset."),
  JWT_EXPIRES_IN: z.string().trim().min(1, "JWT_EXPIRES_IN wajib diset."),
  OTP_TTL_MINUTES: z.coerce.number().int().positive(),
  SHIPPING_FEE: z.coerce.number().int().nonnegative(),
  ADMIN_FEE: z.coerce.number().int().nonnegative(),
  SUPABASE_URL: z.string().trim().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().trim().min(1).default("pengajuan-media"),
  SUPABASE_PRODUCT_BUCKET: z.string().trim().min(1).default("produk-media"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Konfigurasi environment tidak valid: ${details}`);
}

const raw = parsed.data;
const isProduction = raw.NODE_ENV === "production";
const defaultCors = isProduction ? "" : "http://localhost:3000,http://127.0.0.1:3000";

export const env = {
  ...raw,
  isProduction,
  databasePoolMax: raw.DATABASE_POOL_MAX ?? (isProduction ? 10 : 8),
  databaseSsl: Boolean(raw.DATABASE_SSL?.trim()),
  corsOrigins: (raw.CORS_ORIGINS || defaultCors)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  supabaseUrl: raw.SUPABASE_URL || undefined,
  supabaseServiceRoleKey: raw.SUPABASE_SERVICE_ROLE_KEY || undefined,
} as const;
