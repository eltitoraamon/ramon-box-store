export interface SkeletonProps {
  className?: string;
}

/**
 * Skeleton concêntrico (DS-002 / estado loading obrigatório).
 * Nunca substituir por spinner genérico central.
 */
export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-skeleton rounded-inner-compact bg-ink-primary/10 ${className}`.trim()}
    />
  );
}

export function SkeletonCard({ compact = false }: { compact?: boolean }) {
  const outer = compact ? 'rounded-outer-compact p-card-compact' : 'rounded-outer p-card';
  const inner = compact ? 'rounded-inner-compact' : 'rounded-inner';

  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className={`border border-rest bg-surface ${outer}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex-1 space-y-2">
          <Skeleton className={`h-4 w-2/3 ${inner}`} />
          <Skeleton className="h-3 w-1/2" />
        </div>
        <Skeleton className="h-7 w-20 rounded-full" />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Skeleton className={`h-10 w-full ${inner}`} />
        <Skeleton className={`h-10 w-full ${inner}`} />
      </div>
    </div>
  );
}

export function SkeletonList({ count = 3, compact = true }: { count?: number; compact?: boolean }) {
  return (
    <div className="space-y-3" role="status" aria-label="Carregando conteúdo">
      <span className="sr-only">Carregando...</span>
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonCard key={index} compact={compact} />
      ))}
    </div>
  );
}
