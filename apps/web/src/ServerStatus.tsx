import { healthResponseSchema } from '@haichat/shared';
import { useQuery } from '@tanstack/react-query';

async function fetchHealth() {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return healthResponseSchema.parse(await res.json());
}

export function ServerStatus() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    refetchInterval: 30_000,
  });

  let text = 'Memeriksa server…';
  let color = 'bg-muted-foreground';
  if (isError) {
    text = 'Server tidak terhubung';
    color = 'bg-destructive';
  } else if (!isPending) {
    text = `Server aktif · v${data.version}`;
    color = 'bg-primary';
  }

  return (
    <output className="fixed right-3 bottom-3 flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-xs shadow-sm">
      <span className={`size-2 rounded-full ${color}`} />
      {text}
    </output>
  );
}
