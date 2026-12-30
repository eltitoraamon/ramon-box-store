import { Clock, LogOut, X } from 'lucide-react';
import { useEffect } from 'react';
import { triggerHaptic } from '../../lib/formatters';
import { APP_MODULES, type AppRoute } from '../../modules/routes';
import { BadgeStatus } from '../ui/BadgeStatus';

export interface ShortcutDrawerProps {
  open: boolean;
  onClose: () => void;
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  userName?: string;
  userEmail?: string | null;
  onSignOut: () => void;
}

export function ShortcutDrawer({
  open,
  onClose,
  activeRoute,
  onNavigate,
  userName,
  userEmail,
  onSignOut,
}: ShortcutDrawerProps) {
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  return (
    <div
      className={`fixed inset-0 z-40 motion-gpu ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
      aria-hidden={!open}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-ink-primary/40 backdrop-blur-[2px]"
        onClick={onClose}
      />

      {/* Drawer panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Menu de navegação"
        className={`relative flex h-[100dvh] w-[min(88vw,340px)] flex-col border-r border-rest bg-elevated/95 text-ink-primary backdrop-blur-md transition-transform duration-slow ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{
          transitionTimingFunction: 'var(--ease-spring)',
          boxShadow: 'var(--shadow-elevated)',
        }}
      >
        {/* Header */}
        <div
          className="flex shrink-0 items-center justify-between gap-3 border-b border-rest px-4 pb-3"
          style={{ paddingTop: 'calc(0.875rem + env(safe-area-inset-top, 0px))' }}
        >
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/icon.svg"
              alt="Logo RAMON BOX STORE"
              className="h-9 w-9 shrink-0 rounded-inner-compact"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink-primary">
                {userName || 'RAMON BOX STORE'}
              </p>
              <p className="truncate text-xs text-ink-secondary">
                {userEmail || 'Menu de navegação'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-inner-compact border border-rest bg-surface text-ink-secondary transition-transform active:scale-95 hover:bg-brand-soft hover:text-ink-primary"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        {/* Module list */}
        <nav
          aria-label="Seções do sistema"
          className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3"
        >
          {APP_MODULES.map((mod) => {
            const Icon = mod.icon;
            const isActive = activeRoute === mod.id;

            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onNavigate(mod.id);
                  onClose();
                }}
                aria-current={isActive ? 'page' : undefined}
                className={[
                  'flex min-h-[48px] w-full items-center justify-between gap-3 rounded-inner border px-3 py-2.5 text-left motion-gpu transition-transform active:scale-[0.98]',
                  isActive
                    ? 'border-focus bg-brand-soft text-brand-hover'
                    : mod.available
                      ? 'border-transparent bg-transparent text-ink-primary hover:border-rest hover:bg-surface'
                      : 'border-transparent bg-transparent text-ink-secondary/80 hover:bg-surface/60',
                ].join(' ')}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-inner-compact border border-rest ${
                      isActive ? 'bg-brand text-white' : 'bg-surface text-ink-secondary'
                    }`}
                  >
                    <Icon aria-hidden="true" className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold leading-tight">
                      {mod.label}
                    </span>
                    <span className="block truncate text-xs text-ink-secondary">
                      {mod.description}
                    </span>
                  </span>
                </span>

                {!mod.available && mod.phaseLabel ? (
                  <BadgeStatus
                    variant="neutral"
                    label={mod.phaseLabel}
                    icon={<Clock aria-hidden="true" className="h-3 w-3 shrink-0" />}
                    className="shrink-0 text-[10px]"
                  />
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Footer */}
        <div
          className="shrink-0 border-t border-rest px-3 pt-3"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-inner border border-rest bg-surface px-4 py-2.5 text-sm font-semibold text-danger transition-colors active:scale-[0.98] hover:bg-danger-soft"
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
            <span>Sair da conta</span>
          </button>
        </div>
      </aside>
    </div>
  );
}