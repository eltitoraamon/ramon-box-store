import type { ReactNode } from 'react';

export interface AppShellProps {
  /** Área de cabeçalho opcional (ex.: barra superior ou título da tela). */
  header?: ReactNode;
  /** Conteúdo principal da tela. */
  children: ReactNode;
  /** Área inferior opcional (ex.: FloatingMenu na Fase 2). */
  footer?: ReactNode;
  /** Classes adicionais no contêiner raiz. */
  className?: string;
}

/**
 * Shell base da aplicação (DS-006).
 * Garante altura dinâmica 100dvh e respeito às áreas seguras do dispositivo
 * via env(safe-area-inset-bottom) e variáveis de tokens.css.
 */
export function AppShell({ header, children, footer, className = '' }: AppShellProps) {
  return (
    <div
      className={`app-shell-root flex min-h-[100dvh] w-full flex-col bg-canvas text-ink-primary ${className}`.trim()}
    >
      {header ? (
        <header className="sticky top-0 z-20 border-b border-rest bg-elevated/95 backdrop-blur-sm">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            {header}
          </div>
        </header>
      ) : null}

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
        {children}
      </main>

      {footer ? (
        <footer
          className="mt-auto w-full border-t border-rest bg-elevated/95"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="mx-auto w-full max-w-6xl px-4 pt-3 sm:px-6">{footer}</div>
        </footer>
      ) : (
        <div
          aria-hidden="true"
          style={{ height: 'env(safe-area-inset-bottom, 0px)' }}
        />
      )}
    </div>
  );
}
