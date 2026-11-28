import { z } from 'zod';

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  version: z.string(),
  db: z.enum(['ok', 'error']),
  uptimeSeconds: z.number().int().nonnegative(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const wizardSteps = [
  { id: 'welcome', title: 'Selamat datang' },
  { id: 'owner', title: 'Akun pemilik' },
  { id: 'business', title: 'Info bisnis' },
  { id: 'ai', title: 'Model AI' },
  { id: 'whatsapp', title: 'WhatsApp' },
  { id: 'done', title: 'Selesai' },
] as const;

export type WizardStepId = (typeof wizardSteps)[number]['id'];
