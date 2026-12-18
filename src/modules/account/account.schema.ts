import { z } from "zod";

const addressLineSchema = z
  .string()
  .trim()
  .min(10, "Alamat lengkap minimal 10 karakter.")
  .max(500);

export const updateProfileSchema = z.object({
  nama: z.string().trim().min(3, "Nama minimal 3 karakter.").max(160),
  email: z.string().trim().email("Format email tidak valid.").max(255),
});

export const updateEmailSchema = z.object({
  currentPassword: z.string().min(1, "Password saat ini wajib diisi."),
  newEmail: z.string().trim().email("Format email baru tidak valid.").max(255),
});

export const updatePasswordSchema = z
  .object({
    password: z.string().min(6, "Kata sandi minimal 6 karakter.").max(128).optional(),
    newPassword: z.string().min(6, "Kata sandi minimal 6 karakter.").max(128).optional(),
    currentPassword: z.string().min(1).optional(),
  })
  .refine((val) => Boolean(val.password ?? val.newPassword), {
    message: "Kata sandi baru wajib diisi.",
    path: ["password"],
  });

export const changeAdminPasswordSchema = z.object({
  currentPassword: z.string().min(1, "Password saat ini wajib diisi."),
  newPassword: z
    .string()
    .min(8, "Kata sandi baru minimal 8 karakter.")
    .max(128)
    .regex(/[a-z]/, "Kata sandi harus memuat huruf kecil.")
    .regex(/[A-Z]/, "Kata sandi harus memuat huruf besar.")
    .regex(/[0-9]/, "Kata sandi harus memuat angka."),
});

export const addressPayloadSchema = z.object({
  namaPenerima: z.string().trim().min(3, "Nama penerima minimal 3 karakter.").max(160),
  telepon: z
    .string()
    .trim()
    .regex(/^[0-9]{10,20}$/, "Nomor telepon harus 10-20 digit angka."),
  alamatLengkap: addressLineSchema,
  provinsi: z.string().trim().min(2, "Provinsi wajib diisi.").max(100),
  kota: z.string().trim().min(2, "Kota wajib diisi.").max(100),
  kodePos: z.string().trim().regex(/^[0-9]{5}$/, "Kode pos harus 5 digit angka."),
});

export const updateAddressSchema = addressPayloadSchema.partial();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateEmailInput = z.infer<typeof updateEmailSchema>;
export type UpdatePasswordInput = z.infer<typeof updatePasswordSchema>;
export type ChangeAdminPasswordInput = z.infer<typeof changeAdminPasswordSchema>;
export type AddressPayloadInput = z.infer<typeof addressPayloadSchema>;
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;
