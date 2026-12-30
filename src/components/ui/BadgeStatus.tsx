import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';

export type BadgeStatusVariant = 'success' | 'warning' | 'danger' | 'brand' | 'neutral';

export interface BadgeStatusProps {
  variant: BadgeStatusVariant;
  /** Rótulo textual obrigatório (RI-001 / WCAG AA). */
  label: string;
  /** Ícone SVG opcional para sobrescrever o ícone padrão da variante. */
  icon?: ReactNode;
  className?: string;
}

const VARIANT_STYLES: Record<BadgeStatusVariant, string> = {
  success: 'bg-success-soft text-success border-rest',
  warning: 'bg-warning-soft text-warning border-rest',
  danger: 'bg-danger-soft text-danger border-rest',
  brand: 'bg-brand-soft text-brand-hover border-rest',
  neutral: 'bg-elevated text-ink-secondary border-rest',
};

function DefaultIcon({ variant }: { variant: BadgeStatusVariant }) {
  const iconClass = 'h-3.5 w-3.5 shrink-0';
  switch (variant) {
    case 'success':
      return <CheckCircle2 aria-hidden="true" className={iconClass} />;
    case 'warning':
      return <AlertTriangle aria-hidden="true" className={iconClass} />;
    case 'danger':
      return <XCircle aria-hidden="true" className={iconClass} />;
    case 'brand':
    case 'neutral':
      return <Info aria-hidden="true" className={iconClass} />;
  }
}

/**
 * Selo de status com dupla codificação obrigatória (RI-001 / WCAG AA):
 * sempre combina cor + ícone SVG + rótulo textual.
 */
export function BadgeStatus({ variant, label, icon, className = '' }: BadgeStatusProps) {
  return (
    <span
      className={`inline-flex min-h-[26px] items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-tight ${VARIANT_STYLES[variant]} ${className}`.trim()}
    >
      {icon ?? <DefaultIcon variant={variant} />}
      <span>{label}</span>
    </span>
  );
}
