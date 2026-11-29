import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { t } from '@/i18n';

interface StepFooterProps {
  onBack?: () => void;
  /** Tanpa onNext, tombol utama bertipe submit untuk form di sekitarnya. */
  onNext?: () => void;
  nextLabel?: string;
  pending?: boolean;
  disabled?: boolean;
}

export function StepFooter({ onBack, onNext, nextLabel = t('Lanjut'), pending, disabled }: StepFooterProps) {
  return (
    <div className="mt-6 flex items-center justify-between gap-3">
      <Button type="button" variant="ghost" onClick={onBack} disabled={!onBack || pending}>
        <ArrowLeft /> {t('Kembali')}
      </Button>
      <Button type={onNext ? 'button' : 'submit'} onClick={onNext} disabled={pending || disabled}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        {nextLabel}
        {pending ? null : <ArrowRight />}
      </Button>
    </div>
  );
}
