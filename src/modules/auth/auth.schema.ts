import { z } from "zod";

const addressLineSchema = z
  .string()
  .trim()
  .min(10, "Alamat lengkap minimal 10 karakter.")
  .max(500);

export const registerSchema = z.object({
  nama: z.string().trim().min(3, "Nama minimal 3 karakter.").max(160),
  alamat: addressLineSchema.optional(),
  email: z.string().trim().email("Format email tidak valid.").max(255),
  password: z.string().min(6, "Kata sandi minimal 6 karakter.").max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
  password: z.string().min(1, "Kata sandi wajib diisi."),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
});

export const verifyOtpSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
  otp: z.string().trim().regex(/^[0-9]{6}$/, "OTP harus 6 digit."),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
  password: z.string().min(6, "Kata sandi minimal 6 karakter.").max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
