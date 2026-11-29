import { Languages } from 'lucide-react';
import { getLang, type Lang, languages, setLang, t } from '@/i18n';
import { cn } from '@/lib/utils';

/** Pilihan bahasa tampilan untuk perangkat ini (disimpan di browser). */
export function LanguageSelect({ className }: { className?: string }) {
  return (
    <label className={cn('flex min-h-11 items-center gap-2 text-sm', className)}>
      <Languages className="size-4 shrink-0 text-muted-foreground" />
      <span className="sr-only">{t('Bahasa')}</span>
      <select
        className="min-h-11 flex-1 rounded-md border border-input bg-card px-2 text-sm"
        value={getLang()}
        onChange={(e) => setLang(e.target.value as Lang)}
      >
        {Object.entries(languages).map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
