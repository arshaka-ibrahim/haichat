import { wizardSteps } from '@haichat/shared';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { stepContent } from './steps';

export function Wizard() {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const reduceMotion = useReducedMotion();
  const step = wizardSteps[index] ?? wizardSteps[0];
  const content = stepContent[step.id];
  const isFirst = index === 0;
  const isLast = index === wizardSteps.length - 1;

  function go(delta: number) {
    setDirection(delta);
    setIndex((i) => Math.min(Math.max(i + delta, 0), wizardSteps.length - 1));
  }

  const offset = reduceMotion ? 0 : 24 * direction;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-6 px-4 py-8">
      <header className="flex items-center gap-3">
        <img src="/icon.svg" alt="" className="size-10" />
        <div>
          <h1 className="text-lg font-semibold">HaiChat</h1>
          <p className="text-xs text-muted-foreground">Pengaturan awal</p>
        </div>
      </header>

      <ol aria-label="Langkah" className="flex gap-1.5">
        {wizardSteps.map((s, i) => (
          <li
            key={s.id}
            aria-current={i === index ? 'step' : undefined}
            title={s.title}
            className={cn('h-1.5 flex-1 rounded-full bg-muted transition-colors', i <= index && 'bg-primary')}
          />
        ))}
      </ol>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step.id}
          initial={{ opacity: 0, x: offset }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -offset }}
          transition={{ duration: 0.2 }}
        >
          <Card>
            <CardHeader>
              <div className="mb-2 grid size-11 place-items-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-5">
                {content.icon}
              </div>
              <p className="text-xs font-medium text-muted-foreground">
                Langkah {index + 1} dari {wizardSteps.length}
              </p>
              <CardTitle>{step.title}</CardTitle>
              <CardDescription>{content.description}</CardDescription>
            </CardHeader>
            <CardContent>{content.body}</CardContent>
            <CardFooter className="justify-between gap-3">
              <Button variant="ghost" onClick={() => go(-1)} disabled={isFirst}>
                <ArrowLeft /> Kembali
              </Button>
              <Button onClick={() => go(1)} disabled={isLast}>
                {isFirst ? 'Mulai' : 'Lanjut'} <ArrowRight />
              </Button>
            </CardFooter>
          </Card>
        </motion.div>
      </AnimatePresence>

      <p className="text-center text-xs text-muted-foreground">Pratinjau: data belum disimpan.</p>
    </div>
  );
}
