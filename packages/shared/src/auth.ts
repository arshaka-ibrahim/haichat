import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 12;

export const userRoleSchema = z.enum(['owner', 'admin', 'agent']);
export type UserRole = z.infer<typeof userRoleSchema>;

const email = z.string().trim().toLowerCase().pipe(z.email('Format email tidak valid'));

export const loginRequestSchema = z.object({
  email,
  password: z.string().min(1, 'Kata sandi wajib diisi'),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Minimal ${PASSWORD_MIN_LENGTH} karakter`)
  .max(200, 'Maksimal 200 karakter');

export const userSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  email: z.string(),
  role: userRoleSchema,
});
export type User = z.infer<typeof userSchema>;

export const meResponseSchema = z.object({ user: userSchema.nullable() });
export type MeResponse = z.infer<typeof meResponseSchema>;

export const apiErrorSchema = z.object({ error: z.string() });
export type ApiError = z.infer<typeof apiErrorSchema>;

export { email as emailSchema };

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Kata sandi lama wajib diisi'),
  newPassword: newPasswordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
