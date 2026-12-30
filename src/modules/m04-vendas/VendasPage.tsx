import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Edit3,
  FileText,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ActionLockConfirmButton,
  BadgeStatus,
  Card,
  EmptyState,
  ErrorState,
  ModalContainer,
  SkeletonList,
} from '../../components/ui';
import { ComprovantePreviewModal } from '../../components/ui/ComprovantePreviewModal';
import { formatCurrencyBRL, triggerHaptic } from '../../lib/formatters';
import type { ComprovanteData, ComprovanteParcela } from '../../lib/pdf-jpeg';
import {
  buildChartBuckets,
  CHART_GRANULARITY_OPTIONS,
  currentYearMonth,
  isDateInPeriod,
  PERIOD_FILTER_OPTIONS,
  type ChartGranularity,
  type PeriodFilter,
} from '../../lib/periodFilters';
import { getSupabaseClient } from '../../lib/supabase';
import { formatDateBR } from '../../lib/whatsapp';
import type { Database } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { FORMA_PAGAMENTO_VENDA_LABELS, VendaFormModal } from './VendaFormModal';

type Venda = Database['public']['Tables']['vendas']['Row'];
type VendaItem = Database['public']['Tables']['venda_itens']['Row'];
type Produto = Database['public']['Tables']['produtos']['Row'];
type Categoria = Database['public']['Tables']['categorias']['Row'];
type Cliente = Database['public']['Tables']['clientes']['Row'];

export function VendasPage() {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('mes');
  const [yearMonth, setYearMonth] = useState(currentYearMonth());
  const [granularity, setGranularity] = useState<ChartGranularity>('dia');

  const [formOpen, setFormOpen] = useState(false);
  const [editingVenda, setEditingVenda] = useState<Venda | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Venda | null>(null);
  const [comprovanteData, setComprovanteData] = useState<ComprovanteData | null>(null);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'danger';
    message: string;
  } | null>(null);

  const { data: loja } = useQuery({
    queryKey: ['loja', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('lojas')
        .select('*')
        .eq('id', lojaId as string)
        .maybeSingle();
      return data;
    },
  });

  const {
    data: vendas = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<Venda[]>({
    queryKey: ['vendas', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('vendas')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('data_venda', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw new Error('Erro ao carregar vendas');
      return data ?? [];
    },
  });

  const { data: vendaItens = [] } = useQuery<VendaItem[]>({
    queryKey: ['venda_itens', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('venda_itens')
        .select('*')
        .eq('loja_id', lojaId as string);
      return data ?? [];
    },
  });

  const { data: produtos = [] } = useQuery<Produto[]>({
    queryKey: ['produtos', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('produtos')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('nome', { ascending: true });
      return data ?? [];
    },
  });

  const { data: categorias = [] } = useQuery<Categoria[]>({
    queryKey: ['categorias', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('categorias')
        .select('*')
        .eq('loja_id', lojaId as string);
      return data ?? [];
    },
  });

  const { data: clientes = [] } = useQuery<Cliente[]>({
    queryKey: ['clientes', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('clientes')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('nome', { ascending: true });
      return data ?? [];
    },
  });

  const clienteMap = useMemo(
    () => new Map(clientes.map((c) => [c.id, c])),
    [clientes]
  );

  const itensByVenda = useMemo(() => {
    const map = new Map<string, VendaItem[]>();
    for (const item of vendaItens) {
      const list = map.get(item.venda_id) ?? [];
      list.push(item);
      map.set(item.venda_id, list);
    }
    return map;
  }, [vendaItens]);

  const filteredVendas = useMemo(
    () => vendas.filter((v) => isDateInPeriod(v.data_venda, periodFilter, yearMonth)),
    [vendas, periodFilter, yearMonth]
  );

  const totalPeriodo = useMemo(
    () => filteredVendas.reduce((acc, v) => acc + v.valor_total, 0),
    [filteredVendas]
  );

  const chartBuckets = useMemo(
    () =>
      buildChartBuckets(
        filteredVendas,
        (v) => v.data_venda,
        (v) => v.valor_total,
        granularity
      ),
    [filteredVendas, granularity]
  );
  const maxChartVal = Math.max(1, ...chartBuckets.map((b) => b.value));

  const deleteMutation = useMutation({
    mutationFn: async (vendaId: string) => {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc('excluir_venda', { p_venda_id: vendaId });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['vendas', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['venda_itens', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['venda_itens_saidas', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['produtos', lojaId] }),
      ]);
      setDeleteTarget(null);
      setFeedback({
        variant: 'success',
        message: 'Venda excluída e estoque/financeiro estornados.',
      });
    },
    onError: () => {
      setFeedback({
        variant: 'danger',
        message: 'Não foi possível excluir a venda. Tente novamente.',
      });
    },
  });

  const openComprovante = (venda: Venda) => {
    const cli = venda.cliente_id ? clienteMap.get(venda.cliente_id) : null;
    const itens = itensByVenda.get(venda.id) ?? [];
    const valorPago =
      venda.valor_pago > 0
        ? venda.valor_pago
        : venda.status_pagamento === 'pago'
          ? venda.valor_total
          : 0;

    // Nunca repassa anotacoes_internas ao comprovante
    setComprovanteData({
      tipo: 'venda',
      codigo: venda.codigo,
      dataEmissao: venda.data_venda,
      loja: {
        nome: loja?.nome || 'RAMON BOX STORE',
        telefone: loja?.telefone,
        instagram: loja?.instagram,
        endereco: loja?.endereco,
      },
      cliente: cli
        ? { nome: cli.nome, telefone: cli.telefone, cpfCnpj: cli.cpf_cnpj }
        : null,
      itens: itens.map((it) => ({
        descricao: it.descricao_produto,
        quantidade: it.quantidade,
        precoUnitario: it.preco_unitario,
        valorTotal: it.valor_total,
        possuiGarantia: it.possui_garantia_congelada,
        diasGarantia: it.dias_garantia_congelados,
        dataFimGarantia: it.data_fim_garantia,
      })),
      subtotal: venda.subtotal,
      desconto: venda.desconto,
      acrescimo: venda.acrescimo ?? 0,
      valorTotal: venda.valor_total,
      formaPagamentoLabel: FORMA_PAGAMENTO_VENDA_LABELS[venda.forma_pagamento],
      valorPago,
      saldoRestante: Math.max(0, venda.valor_total - valorPago),
      parcelas: Array.isArray(venda.parcelas)
        ? (venda.parcelas as unknown as ComprovanteParcela[])
        : [],
      observacaoCliente: venda.observacoes_cliente,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">Vendas</h1>
          <p className="text-sm text-ink-secondary">
            Histórico, comprovantes PDF/JPEG e Nova Venda
          </p>
        </div>

        <BadgeStatus
          variant="brand"
          label={`${filteredVendas.length} venda(s) • ${formatCurrencyBRL(totalPeriodo)}`}
          className="tabular-value"
        />
      </div>

      {feedback ? (
        <div role="status">
          <BadgeStatus
            variant={feedback.variant}
            label={feedback.message}
            className="w-full justify-start rounded-inner py-2"
          />
        </div>
      ) : null}

      {/* Filtros de período */}
      <Card density="compact">
        <div className="flex flex-wrap items-center gap-2">
          {PERIOD_FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPeriodFilter(opt.value)}
              className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold transition-transform motion-gpu active:scale-[0.98] ${
                periodFilter === opt.value
                  ? 'border-focus bg-brand text-white'
                  : 'border-rest bg-elevated text-ink-secondary hover:bg-brand-soft'
              }`}
            >
              {opt.label}
            </button>
          ))}

          {periodFilter === 'mes' ? (
            <input
              type="month"
              aria-label="Filtrar por ano e mês"
              value={yearMonth}
              onChange={(e) => setYearMonth(e.target.value)}
              className="tabular-value ml-auto min-h-[44px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-medium"
            />
          ) : null}
        </div>
      </Card>

      {/* Gráfico em barras (dia da semana, semana do mês, mês do ano) */}
      <Card density="compact">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
            <BarChart3 aria-hidden="true" className="h-4 w-4 text-brand-hover" />
            <span>Valores vendidos</span>
          </h2>
          <select
            aria-label="Agrupar gráfico de vendas"
            value={granularity}
            onChange={(e) => setGranularity(e.target.value as ChartGranularity)}
            className="min-h-[40px] rounded-inner-compact border border-rest bg-elevated px-2.5 text-xs font-medium"
          >
            {CHART_GRANULARITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 flex h-32 items-end gap-1.5 overflow-x-auto pb-1">
          {chartBuckets.map((bucket) => {
            const pct =
              bucket.value > 0
                ? Math.max(10, Math.round((bucket.value / maxChartVal) * 100))
                : 3;
            return (
              <div
                key={bucket.key}
                className="flex min-w-[2.2rem] flex-1 flex-col items-center gap-1"
              >
                <span className="tabular-value text-[9px] font-semibold text-ink-secondary">
                  {bucket.value > 0 ? Math.round(bucket.value) : 0}
                </span>
                <div className="flex h-20 w-full items-end">
                  <div
                    className={`w-full rounded-t-md motion-gpu ${
                      bucket.value > 0 ? 'bg-brand' : 'bg-ink-primary/10'
                    }`}
                    style={{ height: `${pct}%` }}
                    title={`${bucket.label}: ${formatCurrencyBRL(bucket.value)}`}
                  />
                </div>
                <span className="text-[10px] text-ink-secondary">{bucket.label}</span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Lista de vendas */}
      {isLoading ? (
        <SkeletonList count={3} compact />
      ) : isError ? (
        <ErrorState
          title="Não foi possível carregar as vendas"
          onRetry={() => {
            void refetch();
          }}
        />
      ) : filteredVendas.length === 0 ? (
        <EmptyState
          title="Nenhuma venda neste período"
          description="Registre sua primeira venda para acompanhar faturamento e emitir comprovantes."
          icon={<ShoppingBag aria-hidden="true" className="h-7 w-7" />}
          action={
            <button
              type="button"
              onClick={() => {
                setEditingVenda(null);
                setFormOpen(true);
              }}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98]"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              <span>Registrar primeira venda</span>
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredVendas.map((venda) => {
            const cli = venda.cliente_id ? clienteMap.get(venda.cliente_id) : null;
            const itens = itensByVenda.get(venda.id) ?? [];
            return (
              <Card key={venda.id} density="compact">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-value rounded-inner-compact border border-rest bg-elevated px-2 py-0.5 text-xs font-bold text-ink-primary">
                        {venda.codigo}
                      </span>
                      <BadgeStatus
                        variant={venda.status_pagamento === 'pago' ? 'success' : 'warning'}
                        label={venda.status_pagamento === 'pago' ? 'Pago' : 'Pendente'}
                      />
                      {venda.possui_estoque_insuficiente ? (
                        <BadgeStatus variant="danger" label="Estoque insuf." />
                      ) : null}
                    </div>

                    <p className="truncate text-sm font-semibold text-ink-primary">
                      {cli?.nome || 'Consumidor não identificado'}
                    </p>
                    <p className="tabular-value text-xs text-ink-secondary">
                      {formatDateBR(venda.data_venda)} • {FORMA_PAGAMENTO_VENDA_LABELS[venda.forma_pagamento]} • {itens.length} item(ns)
                    </p>
                  </div>

                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    <p className="tabular-value text-lg font-bold text-ink-primary">
                      {formatCurrencyBRL(venda.valor_total)}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openComprovante(venda)}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-inner-compact border border-rest bg-brand-soft px-3 text-xs font-semibold text-brand-hover transition-transform hover:bg-brand hover:text-white active:scale-[0.98]"
                      >
                        <FileText aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Comprovante</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingVenda(venda);
                          setFormOpen(true);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold text-ink-primary transition-transform hover:bg-brand-soft active:scale-[0.98]"
                      >
                        <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(venda)}
                        aria-label={`Excluir venda ${venda.codigo}`}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-inner-compact border border-rest bg-surface px-3 text-xs font-semibold text-danger transition-transform hover:bg-danger-soft active:scale-[0.98]"
                      >
                        <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Excluir</span>
                      </button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Botão flutuante para Nova Venda (acima do FloatingMenu) */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic(15);
          setEditingVenda(null);
          setFormOpen(true);
        }}
        className="fixed right-4 z-20 inline-flex min-h-[52px] items-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white shadow-lg transition-transform motion-gpu hover:bg-brand-hover active:scale-95 sm:right-6"
        style={{ bottom: 'calc(5.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <Plus aria-hidden="true" className="h-5 w-5" />
        <span>Nova Venda</span>
      </button>

      <VendaFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingVenda={editingVenda}
        editingItens={editingVenda ? (itensByVenda.get(editingVenda.id) ?? []) : []}
        produtos={produtos}
        categorias={categorias}
        clientes={clientes}
        onSaved={(_vendaId, message) =>
          setFeedback({ variant: 'success', message })
        }
      />

      {/* Modal Excluir Venda com trava de segurança */}
      <ModalContainer
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Excluir venda"
        subtitle={deleteTarget?.codigo}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary transition-transform active:scale-[0.98]"
            >
              Cancelar
            </button>
            {deleteTarget ? (
              <ActionLockConfirmButton
                key={deleteTarget.id}
                label="Confirmar exclusão"
                lockedLabel="Liberando em"
                submitting={deleteMutation.isPending}
                onConfirm={() => deleteMutation.mutate(deleteTarget.id)}
              />
            ) : null}
          </div>
        }
      >
        <p className="text-sm text-ink-secondary">
          A exclusão estorna o estoque dos produtos vendidos e remove os lançamentos
          financeiros vinculados. O código da venda permanece reservado para auditoria.
        </p>
      </ModalContainer>

      <ComprovantePreviewModal
        data={comprovanteData}
        onClose={() => setComprovanteData(null)}
      />
    </div>
  );
}