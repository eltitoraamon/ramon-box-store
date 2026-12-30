import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckSquare,
  Target,
  Wallet,
} from 'lucide-react';
import {
  BadgeStatus,
  Card,
  ErrorState,
  SkeletonList,
} from '../../components/ui';
import { getCategoryIcon } from '../../lib/categoryIcons';
import { formatCurrencyBRL } from '../../lib/formatters';
import { currentYearMonth, todayIsoDate } from '../../lib/periodFilters';
import { getSupabaseClient } from '../../lib/supabase';
import { formatDateBR } from '../../lib/whatsapp';
import { useAuth } from '../auth/AuthContext';
import type { AppRoute } from '../routes';

export interface InicialPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function InicialPage({ onNavigate }: InicialPageProps) {
  const { perfil } = useAuth();
  const lojaId = perfil?.loja_id ?? null;
  const today = todayIsoDate();
  const ym = currentYearMonth();
  const monthStart = `${ym}-01`;

  const { data: loja, isLoading: loadingLoja, isError: errLoja, refetch: refetchLoja } = useQuery({
    queryKey: ['loja', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('lojas')
        .select('nome, meta_mensal')
        .eq('id', lojaId as string)
        .maybeSingle();
      if (error) throw new Error('Erro ao carregar loja');
      return data;
    },
  });

  // Busca a meta do mês atual em metas_mensais (Financeiro → Metas)
  const { data: metaMensalRegistro } = useQuery({
    queryKey: ['meta_mensal_atual', lojaId, ym],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const db = getSupabaseClient() as unknown as {
        from: (table: string) => {
          select: (cols: string) => {
            eq: (col: string, val: unknown) => {
              eq: (col2: string, val2: unknown) => {
                maybeSingle: () => Promise<{
                  data: { valor_meta?: number } | null;
                }>;
              };
            };
          };
        };
      };
      const { data } = await db
        .from('metas_mensais')
        .select('valor_meta')
        .eq('loja_id', lojaId as string)
        .eq('competencia', ym)
        .maybeSingle();
      return data;
    },
  });

  // Soma vendas concluídas no mês
  const { data: vendidoMes = 0, isLoading: loadingVendas } = useQuery({
    queryKey: ['vendas_meta_mes', lojaId, ym],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('vendas')
        .select('valor_total, data_venda, status')
        .eq('loja_id', lojaId as string)
        .eq('status', 'concluida')
        .gte('data_venda', monthStart);

      return (data ?? [])
        .filter((v) => v.data_venda.slice(0, 7) === ym)
        .reduce((acc, v) => acc + v.valor_total, 0);
    },
  });

  // Tarefas do dia + atrasadas
  const { data: tarefasDia = [] } = useQuery({
    queryKey: ['tarefas_inicial', lojaId, today],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('tarefas')
        .select('id, titulo, data_vencimento, prioridade, status')
        .eq('loja_id', lojaId as string)
        .neq('status', 'concluida')
        .lte('data_vencimento', today)
        .order('data_vencimento', { ascending: true });
      return data ?? [];
    },
  });

  // Contas a receber atrasadas e vencendo hoje
  const { data: contasReceber = [] } = useQuery({
    queryKey: ['contas_receber_inicial', lojaId, today],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const [lancRes, cliRes] = await Promise.all([
        supabase
          .from('lancamentos_financeiros')
          .select('id, descricao, valor, data_vencimento, cliente_id')
          .eq('loja_id', lojaId as string)
          .eq('tipo', 'receita')
          .eq('status', 'pendente')
          .lte('data_vencimento', today)
          .order('data_vencimento', { ascending: true }),
        supabase
          .from('clientes')
          .select('id, nome')
          .eq('loja_id', lojaId as string),
      ]);

      const cliMap = new Map((cliRes.data ?? []).map((c) => [c.id, c.nome]));
      return (lancRes.data ?? []).map((l) => ({
        ...l,
        clienteNome: l.cliente_id ? (cliMap.get(l.cliente_id) ?? 'Cliente') : 'Consumidor',
      }));
    },
  });

  // Atalhos de categorias na Inicial
  const { data: atalhosCategorias = [] } = useQuery({
    queryKey: ['categorias_atalho_inicial', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('categorias')
        .select('id, nome, icone')
        .eq('loja_id', lojaId as string)
        .eq('mostrar_atalho_inicial', true)
        .order('nome', { ascending: true });
      return data ?? [];
    },
  });

  if (loadingLoja || loadingVendas) {
    return <SkeletonList count={3} compact={false} />;
  }

  if (errLoja) {
    return (
      <ErrorState
        title="Não foi possível carregar o painel inicial"
        onRetry={() => {
          void refetchLoja();
        }}
      />
    );
  }

  const metaMensal =
    metaMensalRegistro?.valor_meta != null
      ? Number(metaMensalRegistro.valor_meta)
      : Number(loja?.meta_mensal ?? 0);
  const faltam = Math.max(0, metaMensal - vendidoMes);
  const pctReal = metaMensal > 0 ? Math.round((vendidoMes / metaMensal) * 100) : 0;
  const pctBar = Math.min(100, Math.max(0, pctReal));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
          Olá, {perfil?.nome?.split(' ')[0] || 'bem-vindo'}!
        </h1>
        <p className="text-sm text-ink-secondary">
          Resumo de hoje em {loja?.nome || 'RAMON BOX STORE'}
        </p>
      </div>

      {/* Meta Mensal de Vendas em % */}
      <Card elevated>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-hover">
              <Target aria-hidden="true" className="h-4 w-4" />
              <span>Meta Mensal de Vendas ({ym})</span>
            </p>
            <p className="tabular-value text-2xl font-bold text-ink-primary sm:text-3xl">
              {formatCurrencyBRL(vendidoMes)}
            </p>
            <p className="tabular-value text-xs text-ink-secondary">
              {metaMensal > 0 ? (
                faltam > 0 ? (
                  `Faltam ${formatCurrencyBRL(faltam)} para atingir a meta de ${formatCurrencyBRL(metaMensal)}`
                ) : (
                  `Meta de ${formatCurrencyBRL(metaMensal)} atingida!`
                )
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('m05')}
                  className="font-semibold text-brand-hover hover:underline"
                >
                  Defina sua meta mensal em Financeiro → Metas.
                </button>
              )}
            </p>
          </div>

          <BadgeStatus
            variant={metaMensal > 0 && pctReal >= 100 ? 'success' : 'brand'}
            label={`${pctReal}%`}
            className="tabular-value text-sm font-bold"
          />
        </div>

        <div
          className="mt-4 h-3 w-full overflow-hidden rounded-full bg-ink-primary/10"
          role="progressbar"
          aria-valuenow={pctBar}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progresso da meta mensal de vendas"
        >
          <div
            className={`h-full origin-left rounded-full motion-gpu ${
              pctReal >= 100 ? 'bg-success' : 'bg-brand'
            }`}
            style={{ width: `${pctBar}%` }}
          />
        </div>
      </Card>

      {/* Atalhos de categorias */}
      {atalhosCategorias.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-ink-secondary">
            Atalhos de categorias
          </h2>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {atalhosCategorias.map((cat) => {
              const Icon = getCategoryIcon(cat.icone);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onNavigate('m02')}
                  className="flex min-h-[48px] shrink-0 items-center gap-2 rounded-outer-compact border border-rest bg-surface px-4 py-2 text-xs font-semibold text-ink-primary motion-gpu transition-transform active:scale-95 hover:border-focus hover:bg-brand-soft"
                >
                  <Icon aria-hidden="true" className="h-4 w-4 text-brand-hover" />
                  <span>{cat.nome}</span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Tarefas do dia + atrasadas */}
        <Card density="compact">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
              <CheckSquare aria-hidden="true" className="h-4 w-4 text-brand-hover" />
              <span>Tarefas do dia ({tarefasDia.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('m06')}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-brand-hover hover:underline"
            >
              Ver todas
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>

          {tarefasDia.length === 0 ? (
            <BadgeStatus variant="success" label="Nenhuma tarefa pendente para hoje" />
          ) : (
            <div className="space-y-2">
              {tarefasDia.slice(0, 5).map((t) => {
                const atrasada = Boolean(t.data_vencimento && t.data_vencimento < today);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onNavigate('m06')}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-inner-compact border border-rest bg-elevated px-3 py-2 text-left text-xs transition-transform active:scale-[0.99] hover:bg-brand-soft"
                  >
                    <span className="truncate font-semibold text-ink-primary">
                      {t.titulo}
                    </span>
                    <BadgeStatus
                      variant={atrasada ? 'danger' : 'warning'}
                      label={atrasada ? 'Atrasada' : 'Hoje'}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* Contas a receber atrasadas e de hoje */}
        <Card density="compact">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
              <Wallet aria-hidden="true" className="h-4 w-4 text-brand-hover" />
              <span>Contas a receber ({contasReceber.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('m05')}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-brand-hover hover:underline"
            >
              Abrir financeiro
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>

          {contasReceber.length === 0 ? (
            <BadgeStatus variant="success" label="Nenhuma cobrança vencida ou de hoje" />
          ) : (
            <div className="space-y-2">
              {contasReceber.slice(0, 5).map((c) => {
                const atrasada = Boolean(c.data_vencimento && c.data_vencimento < today);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onNavigate('m05')}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-inner-compact border border-rest bg-elevated px-3 py-2 text-left text-xs transition-transform active:scale-[0.99] hover:bg-brand-soft"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink-primary">
                        {c.clienteNome}
                      </p>
                      <p className="tabular-value text-[11px] text-ink-secondary">
                        Venc.: {formatDateBR(c.data_vencimento)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tabular-value font-bold text-ink-primary">
                        {formatCurrencyBRL(c.valor)}
                      </span>
                      <BadgeStatus
                        variant={atrasada ? 'danger' : 'warning'}
                        label={atrasada ? 'Atrasada' : 'Hoje'}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}