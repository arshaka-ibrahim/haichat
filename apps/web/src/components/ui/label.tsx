import type * as React from 'react';
import { cn } from '@/lib/utils';

function Label({ className, ...props }: React.ComponentProps<'label'>) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: kontrol dihubungkan lewat htmlFor oleh pemanggil.
    <label data-slot="label" className={cn('text-sm font-medium leading-none', className)} {...props} />
  );
}

export { Label };
