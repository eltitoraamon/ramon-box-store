import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { Card } from './Card';

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <Card className="text-center">
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-6">
        <div className="flex h-14 w-14 items-center justify-center rounded-inner border border-rest bg-brand-soft text-brand-hover">
          {icon ?? <Inbox aria-hidden="true" className="h-7 w-7" />}
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-ink-primary">{title}</h3>
          <p className="text-sm text-ink-secondary">{description}</p>
        </div>
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    </Card>
  );
}
