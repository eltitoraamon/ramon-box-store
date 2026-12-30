import { Loader2, Lock, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { triggerHaptic } from '../../lib/formatters';

export interface ActionLockConfirmButtonProps {
  /** Rótulo exibido quando a ação é liberada após a contagem. */
  label: string;
  /** Rótulo opcional durante a trava. */
  lockedLabel?: string;
  /** Duração da trava em segundos (padrão: 5s). */
  lockSeconds?: number;
  /** Reinicia a contagem sempre que esta chave mudar (ex.: ID do item selecionado). */
  active?: boolean;
  /** Desabilita externamente durante envio da requisição. */
  submitting?: boolean;
  onConfirm: () => void;
  className?: string;
}

/**
 * Botão de confirmação destrutiva com trava de segurança de 5s:
 * - Permanece inativo com pointer-events: none durante a contagem regressiva
 * - Contagem regressiva sempre visível em destaque (5s -> 4s -> 3s -> 2s -> 1s)
 * - Barra de progresso GPU-only (transform: scaleX)
 * - Pulso #822339 ao liberar
 * - Feedback tátil navigator.vibrate(15) na confirmação positiva
 */
export function ActionLockConfirmButton({
  label,
  lockedLabel,
  lockSeconds = 5,
  active = true,
  submitting = false,
  onConfirm,
  className = '',
}: ActionLockConfirmButtonProps) {
  const [remainingMs, setRemainingMs] = useState(lockSeconds * 1000);

  useEffect(() => {
    if (!active) {
      setRemainingMs(lockSeconds * 1000);
      return;
    }

    const totalMs = lockSeconds * 1000;
    const startedAt = Date.now();
    setRemainingMs(totalMs);

    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const next = Math.max(totalMs - elapsed, 0);
      setRemainingMs(next);
      if (next === 0) {
        window.clearInterval(timer);
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [active, lockSeconds]);

  const isLocked = remainingMs > 0;
  const isDisabled = isLocked || submitting;
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const progress =
    lockSeconds > 0 ? Math.min(1, 1 - remainingMs / (lockSeconds * 1000)) : 1;

  const handleClick = () => {
    if (isDisabled) return;
    triggerHaptic(15);
    onConfirm();
  };

  return (
    <button
      type="button"
      disabled={isDisabled}
      aria-disabled={isDisabled}
      onClick={handleClick}
      style={isLocked ? { pointerEvents: 'none' } : undefined}
      className={[
        'relative flex min-h-[48px] w-full items-center justify-center gap-2 overflow-hidden rounded-inner px-4 py-3 text-sm font-semibold text-white motion-gpu sm:w-auto',
        isLocked
          ? 'cursor-not-allowed bg-ink-secondary/80'
          : 'bg-danger hover:opacity-95 active:scale-[0.98]',
        !isLocked && !submitting ? 'animate-lock-pulse' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Barra de progresso GPU-only */}
      {isLocked ? (
        <span
          aria-hidden="true"
          className="absolute inset-0 origin-left bg-danger/70"
          style={{ transform: `scaleX(${progress})` }}
        />
      ) : null}

      <span className="relative z-10 inline-flex items-center gap-2">
        {submitting ? (
          <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />
        ) : isLocked ? (
          <Lock aria-hidden="true" className="h-4 w-4 shrink-0" />
        ) : (
          <ShieldAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
        )}

        {submitting ? (
          <span>Processando...</span>
        ) : isLocked ? (
          <span className="inline-flex items-center gap-2">
            <span>{lockedLabel ?? 'Liberando em'}</span>
            <span
              aria-live="polite"
              className="tabular-value inline-flex min-w-[2rem] items-center justify-center rounded-full bg-white/25 px-2 py-0.5 text-xs font-bold text-white"
            >
              {remainingSeconds}s
            </span>
          </span>
        ) : (
          <span>{label}</span>
        )}
      </span>
    </button>
  );
}