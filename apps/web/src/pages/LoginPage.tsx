import { type LoginRequest, loginRequestSchema, meResponseSchema } from '@haichat/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { FormField } from '@/components/FormField';
import { LanguageSelect } from '@/components/LanguageSelect';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { t } from '@/i18n';
import { api, errorMessage } from '@/lib/api';
import { queryKeys } from '@/lib/queries';

export function LoginPage({ businessName }: { businessName?: string }) {
  const queryClient = useQueryClient();
  const form = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: '', password: '' },
  });
  const mutation = useMutation({
    mutationFn: (body: LoginRequest) => api('/api/auth/login', meResponseSchema, { method: 'POST', body }),
    onSuccess: (data) => queryClient.setQueryData(queryKeys.me, data),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const { errors } = form.formState;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-4 py-8">
      <div className="flex items-center gap-3">
        <img src="/icon.svg" alt="" className="size-10" />
        <h1 className="text-lg font-semibold">HaiChat</h1>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t('Masuk')}</CardTitle>
          {businessName ? <CardDescription>{t('Panel {nama}', { nama: businessName })}</CardDescription> : null}
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="grid gap-4">
            <FormField
              id="email"
              label="Email"
              type="email"
              autoComplete="email"
              error={errors.email?.message}
              {...form.register('email')}
            />
            <FormField
              id="password"
              label={t('Kata sandi')}
              type="password"
              autoComplete="current-password"
              error={errors.password?.message}
              {...form.register('password')}
            />
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
              {t('Masuk')}
            </Button>
          </form>
        </CardContent>
      </Card>
      <LanguageSelect />
    </div>
  );
}
