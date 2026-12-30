import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

export interface CardProps {
  children: ReactNode;
  /** Padrão: 12+16=28px; compacto: 8+12=20px (DS-002). */
  density?: 'default' | 'compact';
  elevated?: boolean;
  className?: string;
  /** Variante expansível (DS-008): exibe cabeçalho clicável e expande detalhes. */
  expandable?: boolean;
  /** Conteúdo exibido dentro da área expansível quando expandable=true. */
  expandedContent?: ReactNode;
  /** Estado inicial quando expandable=true. */
  defaultExpanded?: boolean;
  /** Rótulo acessível do botão de expandir/recolher. */
  expandLabel?: string;
}

export function Card({
  children,
  density = 'default',
  elevated = false,
  className = '',
  expandable = false,
  expandedContent,
  defaultExpanded = false,
  expandLabel = 'Ver detalhes',
}: CardProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const outerRadius = density === 'compact' ? 'rounded-outer-compact' : 'rounded-outer';
  const paddingClass = density === 'compact' ? 'p-card-compact' : 'p-card';
  const innerRadius = density === 'compact' ? 'rounded-inner-compact' : 'rounded-inner';
  const bgClass = elevated ? 'bg-elevated' : 'bg-surface';
  const shadowVar = elevated ? 'var(--shadow-elevated)' : 'var(--shadow-surface)';

  return (
    <div
      className={`border border-rest ${outerRadius} ${paddingClass} ${bgClass} motion-gpu ${className}`.trim()}
      style={{ boxShadow: shadowVar }}
    >
      {children}

      {expandable && expandedContent ? (
        <div className="mt-3 border-t border-rest pt-3">
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-expanded={isExpanded}
            className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-inner-compact px-3 py-2 text-left text-xs font-semibold text-brand-hover transition-colors hover:bg-brand-soft focus-visible:ring-0"
          >
            <span>{isExpanded ? 'Ocultar detalhes' : expandLabel}</span>
            <ChevronDown
              aria-hidden="true"
              className={`h-4 w-4 shrink-0 motion-gpu ${isExpanded ? 'rotate-180' : 'rotate-0'}`}
            />
          </button>

          {isExpanded ? (
            <div
              className={`mt-2 ${innerRadius} border border-rest bg-elevated p-3 text-sm text-ink-primary motion-gpu`}
            >
              {expandedContent}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
