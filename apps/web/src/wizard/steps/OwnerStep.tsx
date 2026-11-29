import {
  type LoginRequest,
  loginRequestSchema,
  meResponseSchema,
  type OwnerSetupRequest,
  ownerSetupRequestSchema,
  type SetupStatus,
  type User,
} from '@haichat/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { FormField } from '@/components/FormField';
import { t } from '@/i18n';
import { api, errorMessage } from '@/lib/api';
import { queryKeys } from '@/lib/queries';
import { StepFooter } from '../StepFooter';

interface StepProps {
  status: SetupStatus;
  user: User | null;
  onBack: () => void;
  onNext: () => void;
}

export function OwnerStep({ status, user, onBack, onNext }: StepProps) {
  if (user) {
    return (
      <>
        <p className="text-sm">{t('Anda masuk sebagai {nama} ({email}).', { nama: user.name, email: user.email })}</p>
        <StepFooter onBack={onBack} onNext={onNext} />
      </>
    );
  }
  return status.hasOwner ? (
    <LoginForm onBack={onBack} onDone={onNext} />
  ) : (
    <CreateOwnerForm onBack={onBack} onDone={onNext} />
  );
}

function useAfterAuth() {
  const queryClient = useQueryClient();
  return async (data: unknown) => {
    queryClient.setQueryData(queryKeys.me, meResponseSchema.parse(data));
    await queryClient.invalidateQueries({ queryKey: queryKeys.setupStatus });
  };
}

function CreateOwnerForm({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const afterAuth = useAfterAuth();
  const form = useForm<OwnerSetupRequest>({
    resolver: zodResolver(ownerSetupRequestSchema),
    defaultValues: { setupCode: '', name: '', email: '', password: '' },
  });
  const mutation = useMutation({
    mutationFn: (body: OwnerSetupRequest) => api('/api/setup/owner', meResponseSchema, { method: 'POST', body }),
    onSuccess: async (data) => {
      toast.success(t('Akun pemilik dibuat'));
      await afterAuth(data);
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const { errors } = form.formState;

  return (
    <form noValidate onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="grid gap-4">
      <FormField
        id="setup-code"
        label={t('Kode setup')}
        placeholder="XXXX-XXXX"
        autoComplete="off"
        autoCapitalize="characters"
        hint={t('Ada di log server, misalnya lewat perintah: docker logs haichat')}
        error={errors.setupCode?.message}
        {...form.register('setupCode')}
      />
      <FormField
        id="owner-name"
        label={t('Nama')}
        placeholder={t('Nama Anda')}
        autoComplete="name"
        error={errors.name?.message}
        {...form.register('name')}
      />
      <FormField
        id="owner-email"
        label="Email"
        type="email"
        placeholder="nama@contoh.id"
        autoComplete="email"
        error={errors.email?.message}
        {...form.register('email')}
      />
      <FormField
        id="owner-password"
        label={t('Kata sandi')}
        type="password"
        placeholder={t('Minimal 12 karakter')}
        autoComplete="new-password"
        error={errors.password?.message}
        {...form.register('password')}
      />
      <StepFooter onBack={onBack} nextLabel={t('Buat akun')} pending={mutation.isPending} />
    </form>
  );
}

function LoginForm({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const afterAuth = useAfterAuth();
  const form = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: '', password: '' },
  });
  const mutation = useMutation({
    mutationFn: (body: LoginRequest) => api('/api/auth/login', meResponseSchema, { method: 'POST', body }),
    onSuccess: async (data) => {
      await afterAuth(data);
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const { errors } = form.formState;

  return (
    <form noValidate onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        {t('Akun pemilik sudah dibuat. Masuk untuk melanjutkan pengaturan.')}
      </p>
      <FormField
        id="login-email"
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...form.register('email')}
      />
      <FormField
        id="login-password"
        label={t('Kata sandi')}
        type="password"
        autoComplete="current-password"
        error={errors.password?.message}
        {...form.register('password')}
      />
      <StepFooter onBack={onBack} nextLabel={t('Masuk')} pending={mutation.isPending} />
    </form>
  );
}
