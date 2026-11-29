import { resumeStep, type SetupStatus, type User, type WizardStepId, wizardSteps } from '@haichat/shared';
import { Bot, MessageCircle, PartyPopper, ShieldAlert, Store, UserRound } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { LanguageSelect } from '@/components/LanguageSelect';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { t } from '@/i18n';
import { cn } from '@/lib/utils';
import { StepFooter } from './StepFooter';
import { BusinessStep } from './steps/BusinessStep';
import { DoneStep } from './steps/DoneStep';
import { OwnerStep } from './steps/OwnerStep';
import { WhatsappStep } from './steps/WhatsappStep';

const stepMeta: Record<WizardStepId, { icon: ReactNode; description: string }> = {
  welcome: {
    icon: <MessageCircle />,
    description: t('Siapkan CS AI untuk WhatsApp usaha Anda dalam beberapa langkah.'),
  },
  owner: { icon: <UserRound />, description: t('Akun ini dipakai untuk masuk ke panel HaiChat.') },
  business: {
    icon: <Store />,
    description: t('AI hanya menjawab dari data yang Anda isi di sini dan di daftar produk.'),
  },
  ai: { icon: <Bot />, description: t('HaiChat memakai model AI pilihan Anda, cukup dengan URL API dan key.') },
  whatsapp: { icon: <ShieldAlert />, description: t('Pahami risiko koneksi WhatsApp sebelum melanjutkan.') },
  done: { icon: <PartyPopper />, description: t('Pengaturan awal selesai.') },
};

export function Wizard({ status, user }: { status: SetupStatus; user: User | null }) {
  const [index, setIndex] = useState(() => wizardSteps.findIndex((s) => s.id === resumeStep(status, !!user)));
  const [direction, setDirection] = useState(1);
  const reduceMotion = useReducedMotion();
  const step = wizardSteps[index] ?? wizardSteps[0];
  const meta = stepMeta[step.id];

  function go(delta: number) {
    setDirection(delta);
    setIndex((i) => Math.min(Math.max(i + delta, 0), wizardSteps.length - 1));
  }
  const back = () => go(-1);
  const next = () => go(1);

  // Langkah setelah "Akun pemilik" butuh login. Bila sesi hilang (keluar di tab lain), kembali ke langkah akun.
  const needsLogin = index > 1 && !user;
  const offset = reduceMotion ? 0 : 24 * direction;

  let body: ReactNode;
  if (needsLogin) {
    body = <OwnerStep status={status} user={user} onBack={() => setIndex(0)} onNext={() => setIndex(index)} />;
  } else {
    switch (step.id) {
      case 'welcome':
        body = (
          <>
            <ul className="grid gap-3 text-sm text-muted-foreground">
              <li>{t('1. Buat akun pemilik untuk masuk ke panel.')}</li>
              <li>{t('2. Isi info dasar usaha Anda.')}</li>
              <li>{t('3. Kenali cara kerja model AI dan risiko WhatsApp.')}</li>
            </ul>
            <StepFooter onNext={next} nextLabel={t('Mulai')} />
          </>
        );
        break;
      case 'owner':
        body = <OwnerStep status={status} user={user} onBack={back} onNext={next} />;
        break;
      case 'business':
        body = <BusinessStep initial={status.business} onBack={back} onNext={next} />;
        break;
      case 'ai':
        body = (
          <>
            <div className="grid gap-3 text-sm text-muted-foreground">
              <p>
                {t(
                  'Anda bisa memakai OpenAI, Gemini, OpenRouter, Groq, DeepSeek, model lokal (Ollama), dan penyedia lain yang kompatibel. Biaya pemakaian ditagih penyedia ke akun Anda.',
                )}
              </p>
              <p>{t('Koneksi model AI diatur di menu Model AI setelah pengaturan awal.')}</p>
            </div>
            <StepFooter onBack={back} onNext={next} />
          </>
        );
        break;
      case 'whatsapp':
        body = <WhatsappStep acknowledged={status.whatsappRiskAcknowledged} onBack={back} onNext={next} />;
        break;
      case 'done':
        body = <DoneStep onBack={back} />;
        break;
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-6 px-4 py-8">
      <header className="flex items-center gap-3">
        <img src="/icon.svg" alt="" className="size-10" />
        <div>
          <h1 className="text-lg font-semibold">HaiChat</h1>
          <p className="text-xs text-muted-foreground">{t('Pengaturan awal')}</p>
        </div>
        <LanguageSelect className="ml-auto w-40" />
      </header>

      <ol aria-label={t('Langkah')} className="flex gap-1.5">
        {wizardSteps.map((s, i) => (
          <li
            key={s.id}
            aria-current={i === index ? 'step' : undefined}
            title={t(s.title)}
            className={cn('h-1.5 flex-1 rounded-full bg-muted transition-colors', i <= index && 'bg-primary')}
          />
        ))}
      </ol>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={needsLogin ? 'login' : step.id}
          initial={{ opacity: 0, x: offset }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -offset }}
          transition={{ duration: 0.2 }}
        >
          <Card>
            <CardHeader>
              <div className="mb-2 grid size-11 place-items-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-5">
                {meta.icon}
              </div>
              <p className="text-xs font-medium text-muted-foreground">
                Langkah {index + 1} dari {wizardSteps.length}
              </p>
              <CardTitle>{needsLogin ? t('Masuk') : t(step.title)}</CardTitle>
              <CardDescription>
                {needsLogin ? t('Sesi Anda berakhir. Masuk lagi untuk melanjutkan.') : meta.description}
              </CardDescription>
            </CardHeader>
            <CardContent>{body}</CardContent>
          </Card>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
