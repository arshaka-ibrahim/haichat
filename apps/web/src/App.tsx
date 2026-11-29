import { Loader2 } from 'lucide-react';
import { Toaster } from 'sonner';
import { Route, Switch } from 'wouter';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { useMe, useSetupStatus } from '@/lib/queries';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ContactDetailPage, ContactsPage } from './pages/ContactsPage';
import { HomePage } from './pages/HomePage';
import { InboxPage } from './pages/inbox/InboxPage';
import { LoginPage } from './pages/LoginPage';
import { ModelAiPage } from './pages/ModelAiPage';
import { MorePage } from './pages/MorePage';
import { NotificationsPage } from './pages/NotificationsPage';
import { PersonaPage } from './pages/persona/PersonaPage';
import { ImportPage } from './pages/products/ImportPage';
import { ProductEditorPage } from './pages/products/ProductEditorPage';
import { ProductsPage } from './pages/products/ProductsPage';
import { QuickRepliesPage } from './pages/QuickRepliesPage';
import { StoreInfoPage } from './pages/StoreInfoPage';
import { WhatsappPage } from './pages/WhatsappPage';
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
  if (!status.data.completed) {
    return (
      <>
        <Wizard status={status.data} user={user} />
        <ServerStatus />
      </>
    );
  }
  if (!user) return <LoginPage businessName={status.data.business?.name} />;
  const canEdit = user.role !== 'agent';
  return (
    <AppShell user={user} status={status.data}>
      <Switch>
        <Route path="/">
          <HomePage user={user} status={status.data} />
        </Route>
        <Route path="/inbox">
          <InboxPage user={user} conversationId={null} />
        </Route>
        <Route path="/inbox/:id">{(p) => <InboxPage user={user} conversationId={Number(p.id)} />}</Route>
        <Route path="/kontak">
          <ContactsPage />
        </Route>
        <Route path="/kontak/:id">{(p) => <ContactDetailPage id={Number(p.id)} />}</Route>
        <Route path="/notifikasi">
          <NotificationsPage canEdit={canEdit} />
        </Route>
        <Route path="/lainnya">
          <MorePage user={user} />
        </Route>
        <Route path="/produk">
          <ProductsPage canEdit={canEdit} />
        </Route>
        <Route path="/produk/baru">
          <ProductEditorPage id={null} />
        </Route>
        <Route path="/produk/impor">
          <ImportPage />
        </Route>
        {canEdit ? (
          <Route path="/persona">
            <PersonaPage />
          </Route>
        ) : null}
        {canEdit ? (
          <Route path="/info-toko">
            <StoreInfoPage />
          </Route>
        ) : null}
        {canEdit ? (
          <Route path="/analitik">
            <AnalyticsPage />
          </Route>
        ) : null}
        {canEdit ? (
          <Route path="/balasan-cepat">
            <QuickRepliesPage />
          </Route>
        ) : null}
        {user.role === 'owner' ? (
          <Route path="/model-ai">
            <ModelAiPage />
          </Route>
        ) : null}
        {user.role === 'owner' ? (
          <Route path="/whatsapp">
            <WhatsappPage />
          </Route>
        ) : null}
        <Route path="/produk/:id">{(p) => <ProductEditorPage id={Number(p.id)} />}</Route>
        <Route>
          <p className="px-4 py-6 text-sm text-muted-foreground">Halaman tidak ditemukan.</p>
        </Route>
      </Switch>
    </AppShell>
  );
}

export function App() {
  return (
    <main>
      <Screen />
      <Toaster position="top-center" richColors />
    </main>
  );
}
