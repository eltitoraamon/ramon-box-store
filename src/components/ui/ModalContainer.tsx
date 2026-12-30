import { X } from 'lucide-react';
import { useEffect, useId, type ReactNode } from 'react';

export interface ModalContainerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg';
}

/**
 * Contêiner de modal responsivo (DS-006):
 * - Mobile (< 640px): full-screen 100dvh com env(safe-area-inset-bottom)
 * - Desktop (>= 640px): modal centralizado com raio concêntrico (DS-002)
 */
export function ModalContainer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
}: ModalContainerProps) {
  const titleId = useId();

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

  if (!open) return null;

  const maxWidthClass = size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg';

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-ink-primary/40 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`flex h-[100dvh] w-full flex-col bg-surface text-ink-primary motion-gpu sm:h-auto sm:max-h-[90dvh] ${maxWidthClass} sm:rounded-outer sm:border sm:border-rest`}
        style={{ boxShadow: 'var(--shadow-elevated)' }}
      >
        {/* Header */}
        <div
          className="flex shrink-0 items-start justify-between gap-3 border-b border-rest bg-elevated px-4 py-3 sm:rounded-t-outer sm:px-6 sm:py-4"
          style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top, 0px))' }}
        >
          <div className="min-w-0">
            <h2 id={titleId} className="truncate text-lg font-semibold text-ink-primary">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-0.5 text-xs text-ink-secondary">{subtitle}</p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-inner-compact border border-rest bg-surface text-ink-secondary transition-colors hover:bg-brand-soft hover:text-ink-primary"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">{children}</div>

        {/* Footer */}
        {footer ? (
          <div
            className="shrink-0 border-t border-rest bg-elevated px-4 pt-3 sm:rounded-b-outer sm:px-6 sm:pb-4"
            style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
          >
            {footer}
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="shrink-0 sm:hidden"
            style={{ height: 'env(safe-area-inset-bottom, 0px)' }}
          />
        )}
      </div>
    </div>
  );
}
