import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Menu, User } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { FloatingMenu } from './components/layout/FloatingMenu';
import { ShortcutDrawer } from './components/layout/ShortcutDrawer';
import { ErrorState, SkeletonList } from './components/ui';
import { AuthProvider, useAuth } from './modules/auth/AuthContext';
import { LoginPage } from './modules/auth/LoginPage';
import { InicialPage } from './modules/m01-inicial/InicialPage';
import { getModuleById, type AppRoute } from './modules/routes';

// Code-splitting por rota para manter o chunk inicial abaixo de 500 kB (Fase 5)
const EstoquePage = lazy(() =>
  import('./modules/m02-estoque/EstoquePage').then((m) => ({ default: m.EstoquePage }))
);
const ClientesPage = lazy(() =>
  import('./modules/m03-clientes/ClientesPage').then((m) => ({ default: m.ClientesPage }))
);
const VendasPage = lazy(() =>
  import('./modules/m04-vendas/VendasPage').then((m) => ({ default: m.VendasPage }))
);
const FinanceiroPage = lazy(() =>
  import('./modules/m05-financeiro/FinanceiroPage').then((m) => ({
    default: m.FinanceiroPage,
  }))
);
const TarefasPage = lazy(() =>
  import('./modules/m06-tarefas/TarefasPage').then((m) => ({ default: m.TarefasPage }))
);
const ServicosPage = lazy(() =>
  import('./modules/m07-servicos/ServicosPage').then((m) => ({ default: m.ServicosPage }))
);
const FornecedoresPage = lazy(() =>
  import('./modules/m08-fornecedores/FornecedoresPage').then((m) => ({
    default: m.FornecedoresPage,
  }))
);
const PerfilPage = lazy(() =>
  import('./modules/m09-perfil/PerfilPage').then((m) => ({ default: m.PerfilPage }))
);
const ConfiguracoesLojaPage = lazy(() =>
  import('./modules/m10-configuracoes/ConfiguracoesLojaPage').then((m) => ({
    default: m.ConfiguracoesLojaPage,
  }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Modo online-first (D10 / RNF-004): cache de leitura via TanStack Query
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: true,
      networkMode: 'online',
    },
    mutations: {
      // Gravações exigem conexão ativa
      networkMode: 'online',
      retry: 0,
    },
  },
});

function AuthenticatedShell() {
  const { loading, session, perfil, perfilError, refreshPerfil, signOut } = useAuth();
  const [activeRoute, setActiveRoute] = useState<AppRoute>('m01');
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (loading) {
    return (
      <AppShell>
        <div className="mx-auto w-full max-w-2xl py-6">
          <SkeletonList count={3} compact={false} />
        </div>
      </AppShell>
    );
  }

  // Proteção de rotas: exige sessão autenticada
  if (!session) {
    return <LoginPage />;
  }

  if (perfilError) {
    return (
      <AppShell>
        <div className="mx-auto flex w-full max-w-lg flex-1 items-center">
          <div className="w-full space-y-3">
            <ErrorState
              title="Não foi possível acessar a loja"
              message={perfilError}
              onRetry={() => {
                void refreshPerfil();
              }}
            />
            <button
              type="button"
              onClick={() => {
                void signOut();
              }}
              className="min-h-[48px] w-full rounded-inner border border-rest bg-surface text-sm font-semibold text-ink-secondary hover:bg-canvas"
            >
              Sair da conta
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  const currentModule = getModuleById(activeRoute);

  const renderContent = () => {
    switch (activeRoute) {
      case 'm01':
        return <InicialPage onNavigate={setActiveRoute} />;
      case 'm02':
        return <EstoquePage />;
      case 'm03':
        return <ClientesPage />;
      case 'm04':
        return <VendasPage />;
      case 'm05':
        return <FinanceiroPage />;
      case 'm06':
        return <TarefasPage />;
      case 'm07':
        return <ServicosPage />;
      case 'm08':
        return <FornecedoresPage />;
      case 'm09':
        return <PerfilPage />;
      case 'm10':
        return <ConfiguracoesLojaPage />;
    }
  };

  return (
    <>
      <AppShell
        header={
          <div className="flex w-full items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Abrir menu de módulos"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-inner-compact border border-rest bg-surface text-ink-primary transition-colors hover:bg-brand-soft"
              >
                <Menu aria-hidden="true" className="h-5 w-5" />
              </button>
              <img
                src="/icon.svg"
                alt="Logo RAMON BOX STORE"
                className="hidden h-8 w-8 shrink-0 rounded-inner-compact sm:block"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold leading-tight text-ink-primary">
                  RAMON BOX STORE
                </p>
                <p className="truncate text-xs text-ink-secondary">
                  {currentModule.code} • {currentModule.label}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveRoute('m09')}
              className="flex min-h-[44px] items-center gap-2 rounded-full border border-rest bg-surface px-3 py-1.5 text-xs font-medium text-ink-primary hover:bg-brand-soft"
            >
              <User aria-hidden="true" className="h-4 w-4 text-brand-hover" />
              <span className="hidden max-w-[140px] truncate sm:inline">
                {perfil?.nome || 'Perfil'}
              </span>
            </button>
          </div>
        }
      >
        {/* Espaço inferior reservado para o FloatingMenu fixo na thumb zone */}
        <div className="pb-24">
          <Suspense fallback={<SkeletonList count={3} compact />}>
            {renderContent()}
          </Suspense>
        </div>
      </AppShell>

      <FloatingMenu activeRoute={activeRoute} onNavigate={setActiveRoute} />

      <ShortcutDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
        userName={perfil?.nome}
        userEmail={perfil?.email ?? session.user.email}
        onSignOut={() => {
          void signOut();
        }}
      />
    </>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AuthenticatedShell />
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
