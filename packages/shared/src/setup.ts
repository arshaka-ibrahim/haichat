import { z } from 'zod';
import { emailSchema, newPasswordSchema } from './auth';

export const wizardSteps = [
  { id: 'welcome', title: 'Selamat datang' },
  { id: 'owner', title: 'Akun pemilik' },
  { id: 'business', title: 'Info bisnis' },
  { id: 'ai', title: 'Model AI' },
  { id: 'whatsapp', title: 'WhatsApp' },
  { id: 'done', title: 'Selesai' },
] as const;

export type WizardStepId = (typeof wizardSteps)[number]['id'];

// Kode setup dicetak di log server saat belum ada akun pemilik. Mencegah orang lain yang lebih dulu
// membuka alamat server mengambil alih instalasi baru.
export const SETUP_CODE_PATTERN = /^[A-Z2-9]{4}-[A-Z2-9]{4}$/;

export const ownerSetupRequestSchema = z.object({
  setupCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(SETUP_CODE_PATTERN, 'Kode setup berformat XXXX-XXXX (lihat log server)'),
  name: z.string().trim().min(1, 'Nama wajib diisi').max(100),
  email: emailSchema,
  password: newPasswordSchema,
});
export type OwnerSetupRequest = z.infer<typeof ownerSetupRequestSchema>;

export const indonesianTimezones = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'] as const;

export const businessInfoSchema = z.object({
  name: z.string().trim().min(1, 'Nama usaha wajib diisi').max(100),
  type: z.string().trim().max(100),
  timezone: z.string().refine(isValidTimezone, 'Zona waktu tidak dikenal'),
});
export type BusinessInfo = z.infer<typeof businessInfoSchema>;

export const whatsappRiskRequestSchema = z.object({
  acknowledged: z.literal(true, 'Centang tanda paham risiko untuk melanjutkan'),
});

export const setupStatusSchema = z.object({
  hasOwner: z.boolean(),
  business: businessInfoSchema.nullable(),
  whatsappRiskAcknowledged: z.boolean(),
  completed: z.boolean(),
});
export type SetupStatus = z.infer<typeof setupStatusSchema>;

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('id-ID', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Langkah wizard yang harus dibuka saat halaman dimuat, supaya pengguna yang menutup browser
 * di tengah jalan melanjutkan dari tempat terakhir.
 */
export function resumeStep(status: SetupStatus, loggedIn: boolean): WizardStepId {
  if (!status.hasOwner) return 'welcome';
  if (!loggedIn) return 'owner';
  if (!status.business) return 'business';
  if (!status.whatsappRiskAcknowledged) return 'ai';
  return 'done';
}
