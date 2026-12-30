import { Home, PackageSearch, ShoppingBag } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '../../lib/formatters';
import type { AppRoute } from '../../modules/routes';

export interface FloatingMenuProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

interface FloatingAction {
  route: AppRoute;
  label: string;
  icon: typeof Home;
  primary?: boolean;
}

const FLOATING_ACTIONS: readonly FloatingAction[] = [
  {
    route: 'm01',
    label: 'Início',
    icon: Home,
  },
  {
    route: 'm04',
    label: 'Realizar Venda',
    icon: ShoppingBag,
    primary: true,
  },
  {
    route: 'm02',
    label: 'Produtos',
    icon: PackageSearch,
  },
];

/**
 * Menu flutuante inferior — vidro em camadas, somente ícones e auto-hide ao rolar.
 * Mantém aria-label, title e indicador ativo para acessibilidade.
 */
export function FloatingMenu({ activeRoute, onNavigate }: FloatingMenuProps) {
  const [visible, setVisible] = useState(true);
  const lastScrollY = useRef(0);

  useEffect(() => {
    lastScrollY.current = window.scrollY;

    const handleScroll = () => {
      const currentY = window.scrollY;
      const delta = currentY - lastScrollY.current;

      // Sempre visível perto do topo da página
      if (currentY < 48) {
        setVisible(true);
        lastScrollY.current = currentY;
        return;
      }

      // Histerese de 8px para evitar piscar em micro-rolagens
      if (Math.abs(delta) < 8) return;

      if (delta > 0) {
        setVisible(false);
      } else {
        setVisible(true);
      }
      lastScrollY.current = currentY;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Garante que o menu reapareça ao trocar de tela
  useEffect(() => {
    setVisible(true);
  }, [activeRoute]);

  return (
    <nav
      aria-label="Ações rápidas"
      className={[
        'pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 transition-all duration-300 motion-gpu',
        visible ? 'translate-y-0 opacity-100' : 'translate-y-24 opacity-0',
      ].join(' ')}
      style={{
        paddingBottom: 'calc(0.875rem + env(safe-area-inset-bottom, 0px))',
        transitionTimingFunction: 'var(--ease-spring)',
      }}
    >
      <div
        className="pointer-events-auto flex items-center justify-center gap-3 rounded-full border border-white/55 px-3 py-2 backdrop-blur-xl motion-gpu"
        style={{
          background:
            'linear-gradient(180deg, rgba(255, 253, 251, 0.72) 0%, rgba(250, 247, 244, 0.56) 100%)',
          boxShadow:
            '0 12px 32px rgba(43, 33, 28, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.75)',
        }}
      >
        {FLOATING_ACTIONS.map((action) => {
          const Icon = action.icon;
          const isActive = activeRoute === action.route;

          return (
            <button
              key={action.route}
              type="button"
              onClick={() => {
                triggerHaptic(12);
                onNavigate(action.route);
              }}
              aria-label={action.label}
              aria-current={isActive ? 'page' : undefined}
              title={action.label}
              className={[
                'relative flex h-12 w-12 items-center justify-center rounded-full transition-transform duration-200 active:scale-90 motion-gpu',
                action.primary
                  ? 'bg-brand text-white shadow-md hover:bg-brand-hover'
                  : isActive
                    ? 'bg-brand-soft text-brand-hover ring-1 ring-inset ring-brand/20'
                    : 'text-ink-secondary hover:bg-white/60 hover:text-ink-primary',
              ].join(' ')}
              style={{ transitionTimingFunction: 'var(--ease-spring)' }}
            >
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
              {isActive && !action.primary ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1.5 h-1 w-1 rounded-full bg-brand"
                />
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
}