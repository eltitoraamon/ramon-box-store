import { ArrowDownToLine, FolderTree, Package } from 'lucide-react';
import { useState } from 'react';
import { CategoriasTab } from './CategoriasTab';
import { EntradasTab } from './EntradasTab';
import { ProdutosTab } from './ProdutosTab';

type EstoqueTabId = 'produtos' | 'categorias' | 'entradas';

const TABS: Array<{ id: EstoqueTabId; label: string; icon: typeof Package }> = [
  { id: 'produtos', label: 'Produtos', icon: Package },
  { id: 'categorias', label: 'Categorias', icon: FolderTree },
  { id: 'entradas', label: 'Entradas', icon: ArrowDownToLine },
];

export function EstoquePage() {
  const [activeTab, setActiveTab] = useState<EstoqueTabId>('produtos');

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">Estoque</h1>
        <p className="text-sm text-ink-secondary">
          Categorias, produtos, entradas e alertas
        </p>
      </div>

      {/* Abas responsivas com vidro sutil e touch target >= 44px */}
      <div
        role="tablist"
        aria-label="Seções de Estoque"
        className="flex gap-2 overflow-x-auto rounded-outer-compact border border-white/50 bg-elevated/80 p-1.5 backdrop-blur-md"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={[
                'flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-inner-compact px-3 text-xs font-semibold transition-transform active:scale-95 motion-gpu sm:text-sm',
                active
                  ? 'bg-brand text-white shadow-sm'
                  : 'text-ink-secondary hover:bg-brand-soft hover:text-ink-primary',
              ].join(' ')}
            >
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'produtos' ? <ProdutosTab /> : null}
      {activeTab === 'categorias' ? <CategoriasTab /> : null}
      {activeTab === 'entradas' ? <EntradasTab /> : null}
    </div>
  );
}