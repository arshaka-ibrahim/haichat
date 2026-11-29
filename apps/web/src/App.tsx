import { Loader2 } from 'lucide-react';
import { Suspense } from 'react';
import { Toaster } from 'sonner';
import { Route, Switch, useLocation } from 'wouter';
import { AppShell } from '@/components/AppShell';
import { PageErrorBoundary } from '@/components/PageErrorBoundary';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { lazyPage } from '@/lib/lazy-page';
import { useMe, useSetupStatus } from '@/lib/queries';
import { HomePage } from './pages/HomePage';
import { InboxPage } from './pages/inbox/InboxPage';
import { LoginPage } from './pages/LoginPage';
import { ServerStatus } from './ServerStatus';

// Halaman yang jarang dibuka dimuat saat dibutuhkan, supaya pemuatan pertama di HP lebih cepat.
const AccountPage = lazyPage(() => import('./pages/AccountPage').then((m) => m.AccountPage));
const AnalyticsPage = lazyPage(() => import('./pages/AnalyticsPage').then((m) => m.AnalyticsPage));
const BackupPage = lazyPage(() => import('./pages/BackupPage').then((m) => m.BackupPage));
const CategoriesPage = lazyPage(() => import('./pages/products/CategoriesPage').then((m) => m.CategoriesPage));
const ContactDetailPage = lazyPage(() => import('./pages/ContactsPage').then((m) => m.ContactDetailPage));
const ContactsPage = lazyPage(() => import('./pages/ContactsPage').then((m) => m.ContactsPage));
const ImportPage = lazyPage(() => import('./pages/products/ImportPage').then((m) => m.ImportPage));
const ModelAiPage = lazyPage(() => import('./pages/ModelAiPage').then((m) => m.ModelAiPage));
const MorePage = lazyPage(() => import('./pages/MorePage').then((m) => m.MorePage));
const OrdersPage = lazyPage(() => import('./pages/orders/OrdersPage').then((m) => m.OrdersPage));
const OrderDetailPage = lazyPage(() => import('./pages/orders/OrdersPage').then((m) => m.OrderDetailPage));
const NotificationsPage = lazyPage(() => import('./pages/NotificationsPage').then((m) => m.NotificationsPage));
const PersonaPage = lazyPage(() => import('./pages/persona/PersonaPage').then((m) => m.PersonaPage));
const ProductEditorPage = lazyPage(() => import('./pages/products/ProductEditorPage').then((m) => m.ProductEditorPage));
const ProductsPage = lazyPage(() => import('./pages/products/ProductsPage').then((m) => m.ProductsPage));
const QuickRepliesPage = lazyPage(() => import('./pages/QuickRepliesPage').then((m) => m.QuickRepliesPage));
const StoreInfoPage = lazyPage(() => import('./pages/StoreInfoPage').then((m) => m.StoreInfoPage));
const WhatsappPage = lazyPage(() => import('./pages/WhatsappPage').then((m) => m.WhatsappPage));
const Wizard = lazyPage(() => import('./wizard/Wizard').then((m) => m.Wizard));

function PageLoading() {
  return (
    <div className="grid min-h-[50dvh] place-items-center" role="status" aria-label="Memuat halaman">
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    </div>
  );
}

function Screen() {
  const [location] = useLocation();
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
        <PageErrorBoundary>
          <Suspense fallback={<PageLoading />}>
            <Wizard status={status.data} user={user} />
          </Suspense>
        </PageErrorBoundary>
        <ServerStatus />
      </>
    );
  }
  if (!user) return <LoginPage businessName={status.data.business?.name} />;
  const canEdit = user.role !== 'agent';
  return (
    <AppShell user={user} status={status.data}>
      <PageErrorBoundary key={location}>
        <Suspense fallback={<PageLoading />}>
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
            <Route path="/pesanan">
              <OrdersPage canEdit={canEdit} />
            </Route>
            <Route path="/pesanan/:id">{(p) => <OrderDetailPage id={Number(p.id)} />}</Route>
            <Route path="/notifikasi">
              <NotificationsPage canEdit={canEdit} />
            </Route>
            <Route path="/lainnya">
              <MorePage user={user} />
            </Route>
            <Route path="/akun">
              <AccountPage user={user} />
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
              <Route path="/produk/kategori">
                <CategoriesPage />
              </Route>
            ) : null}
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
              <Route path="/backup">
                <BackupPage />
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
        </Suspense>
      </PageErrorBoundary>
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
