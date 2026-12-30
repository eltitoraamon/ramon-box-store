import { AlertCircle, RefreshCw } from 'lucide-react';
import { Card } from './Card';

export interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
}

/**
 * Estado de erro padronizado (mensagem amigável + "Tentar novamente").
 * Nunca expõe stack traces, chaves ou mensagens técnicas cruas ao usuário.
 */
export function ErrorState({
  title = 'Não foi possível carregar os dados',
  message = 'Verifique sua conexão com a internet e tente novamente.',
  onRetry,
  retryLabel = 'Tentar novamente',
}: ErrorStateProps) {
  return (
    <Card className="text-center">
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-6" role="alert">
        <div className="flex h-14 w-14 items-center justify-center rounded-inner border border-rest bg-danger-soft text-danger">
          <AlertCircle aria-hidden="true" className="h-7 w-7" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-ink-primary">{title}</h3>
          <p className="text-sm text-ink-secondary">{message}</p>
        </div>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner border border-rest bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
          >
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
            <span>{retryLabel}</span>
          </button>
        ) : null}
      </div>
    </Card>
  );
}
