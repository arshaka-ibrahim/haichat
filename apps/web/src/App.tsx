import { Loader2 } from 'lucide-react';
import { Toaster } from 'sonner';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { useMe, useSetupStatus } from '@/lib/queries';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { ServerStatus } from './ServerStatus';
import { Wizard } from './wizard/Wizard';

function Screen() {
  const status = useSetupStatus();
  const me = useMe();

  if (status.isPending || me.isPending) {
    return (
      <div className="grid min-h-dvh place-items-center" role="status" aria-label="Memuat">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (status.isError || me.isError) {
    return (
      <div className="grid min-h-dvh place-items-center px-4 text-center">
        <div className="grid gap-4">
          <p className="text-sm">{errorMessage(status.error ?? me.error)}</p>
          <Button
            variant="outline"
            onClick={() => {
              status.refetch();
              me.refetch();
            }}
          >
            Coba lagi
          </Button>
        </div>
      </div>
    );
  }

  const user = me.data.user;
  if (!status.data.completed) return <Wizard status={status.data} user={user} />;
  if (!user) return <LoginPage businessName={status.data.business?.name} />;
  return <HomePage user={user} status={status.data} />;
}

export function App() {
  return (
    <main>
      <Screen />
      <ServerStatus />
      <Toaster position="top-center" richColors />
    </main>
  );
}
