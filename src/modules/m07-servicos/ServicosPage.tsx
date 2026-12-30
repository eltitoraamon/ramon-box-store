import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  CreditCard,
  Edit3,
  FileText,
  Plus,
  Trash2,
  Wrench,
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
import type { ComprovanteData } from '../../lib/pdf-jpeg';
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
import {
  getFormaPagamentoLabel,
  getOSStatusMeta,
  OSFormModal,
  parseParcelasOS,
  type OrdemServicoExtended,
  type OSChecklist,
} from './OSFormModal';

type OSItem = Database['public']['Tables']['os_servicos_itens']['Row'];
type Cliente = Database['public']['Tables']['clientes']['Row'];
type Fornecedor = Database['public']['Tables']['fornecedores']['Row'];

export function ServicosPage() {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('mes');
  const [yearMonth, setYearMonth] = useState(currentYearMonth());
  const [granularity, setGranularity] = useState<ChartGranularity>('dia');

  const [formOpen, setFormOpen] = useState(false);
  const [editingOS, setEditingOS] = useState<OrdemServicoExtended | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OrdemServicoExtended | null>(null);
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
    data: ordens = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<OrdemServicoExtended[]>({
    queryKey: ['ordens_servico', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('ordens_servico')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('data_entrada', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw new Error('Erro ao carregar ordens de serviço');
      return (data ?? []) as OrdemServicoExtended[];
    },
  });

  const { data: osItens = [] } = useQuery<OSItem[]>({
    queryKey: ['os_servicos_itens', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('os_servicos_itens')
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

  const { data: fornecedores = [] } = useQuery<Fornecedor[]>({
    queryKey: ['fornecedores', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('fornecedores')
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

  const itensByOS = useMemo(() => {
    const map = new Map<string, OSItem[]>();
    for (const item of osItens) {
      const list = map.get(item.ordem_servico_id) ?? [];
      list.push(item);
      map.set(item.ordem_servico_id, list);
    }
    return map;
  }, [osItens]);

  const filteredOrdens = useMemo(
    () => ordens.filter((os) => isDateInPeriod(os.data_entrada, periodFilter, yearMonth)),
    [ordens, periodFilter, yearMonth]
  );

  const totalPeriodo = useMemo(
    () => filteredOrdens.reduce((acc, os) => acc + os.valor_total, 0),
    [filteredOrdens]
  );

  // Gráfico exibe Valor (R$) e Quantidade de OS
  const chartBuckets = useMemo(
    () =>
      buildChartBuckets(
        filteredOrdens,
        (os) => os.data_entrada,
        (os) => os.valor_total,
        granularity
      ),
    [filteredOrdens, granularity]
  );
  const maxChartVal = Math.max(1, ...chartBuckets.map((b) => b.value));
  const maxChartCount = Math.max(1, ...chartBuckets.map((b) => b.count));

  const deleteMutation = useMutation({
    mutationFn: async (osId: string) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      // Remove vínculos financeiros (lancamento_custo_id é ON DELETE RESTRICT)
      await supabase
        .from('os_servicos_itens')
        .update({ lancamento_custo_id: null })
        .eq('ordem_servico_id', osId)
        .eq('loja_id', lojaId);
      await supabase
        .from('lancamentos_financeiros')
        .delete()
        .eq('ordem_servico_id', osId)
        .eq('loja_id', lojaId);
      const { error } = await supabase
        .from('ordens_servico')
        .delete()
        .eq('id', osId)
        .eq('loja_id', lojaId);
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ordens_servico', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['os_servicos_itens', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['lancamentos_financeiros', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['tarefas', lojaId] }),
      ]);
      setDeleteTarget(null);
      setFeedback({
        variant: 'success',
        message: 'Ordem de serviço excluída com sucesso.',
      });
    },
    onError: () => {
      setFeedback({
        variant: 'danger',
        message: 'Não foi possível excluir a OS. Tente novamente.',
      });
    },
  });

  const openComprovante = (os: OrdemServicoExtended) => {
    const cli = clienteMap.get(os.cliente_id);
    const itens = itensByOS.get(os.id) ?? [];
    const ck = (os.checklist_entrada ?? {}) as OSChecklist;
    const statusMeta = getOSStatusMeta(os.status);

    // Nunca repassa anotacoes_internas
    setComprovanteData({
      tipo: 'os',
      codigo: os.codigo,
      dataEmissao: os.data_entrada,
      loja: {
        nome: loja?.nome || 'RAMON BOX STORE',
        telefone: loja?.telefone,
        instagram: loja?.instagram,
        endereco: loja?.endereco,
      },
      cliente: {
        nome: cli?.nome || 'Cliente',
        telefone: cli?.telefone,
        cpfCnpj: cli?.cpf_cnpj,
      },
      statusLabel: statusMeta.label,
      dataPrevisao: os.data_previsao,
      dataEntrega: os.data_entrega,
      aparelho: {
        modelo: os.equipamento,
        cor: os.cor_aparelho,
        estadoFisico: os.estado_fisico,
        numeroSerie: os.numero_serie,
        checklist: {
          chip: Boolean(ck.chip),
          cartaoMemoria: Boolean(ck.cartaoMemoria),
          capa: Boolean(ck.capa),
        },
        relatoCliente: os.defeito_relatado,
      },
      itens: itens.map((it) => ({
        descricao: it.descricao,
        tipoLabel: it.tipo === 'peca' ? 'Peça/Serviço' : 'Serviço',
        quantidade: it.quantidade,
        valorTotal: it.valor_total,
        possuiGarantia: it.possui_garantia,
        diasGarantia: it.dias_garantia,
      })),
      subtotal: os.valor_mao_obra + os.valor_pecas,
      desconto: os.desconto,
      valorTotal: os.valor_total,
      garantiaGlobalDias: os.dias_garantia,
      dataFimGarantiaGlobal: os.data_fim_garantia,
      observacaoCliente: os.observacoes_cliente,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
            Serviços / OS
          </h1>
          <p className="text-sm text-ink-secondary">
            Assistência técnica, checklist, garantia, pagamentos e lançamentos
          </p>
        </div>

        <BadgeStatus
          variant="brand"
          label={`${filteredOrdens.length} OS • ${formatCurrencyBRL(totalPeriodo)}`}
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

      {/* Filtros (Hoje, 7d, 15d, Ano/Mês) */}
      <Card density="compact">
        <div className="flex flex-wrap items-center gap-2">
          {PERIOD_FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPeriodFilter(opt.value)}
              className={`min-h-[40px] rounded-full border px-3.5 text-xs font-semibold motion-gpu transition-transform active:scale-95 ${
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
              className="tabular-value ml-auto min-h-[40px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-medium"
            />
          ) : null}
        </div>
      </Card>

      {/* Gráfico em barras: Valor (R$) e Quantidade de OS */}
      <Card density="compact">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
              <BarChart3 aria-hidden="true" className="h-4 w-4 text-brand-hover" />
              <span>Valor (R$) e Quantidade de OS</span>
            </h2>
            <div className="mt-1 flex items-center gap-3 text-[11px] text-ink-secondary">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-brand" aria-hidden="true" />
                Valor (R$)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-success" aria-hidden="true" />
                Qtd. OS
              </span>
            </div>
          </div>

          <select
            aria-label="Agrupar gráfico de OS"
            value={granularity}
            onChange={(e) => setGranularity(e.target.value as ChartGranularity)}
            className="min-h-[38px] rounded-inner-compact border border-rest bg-elevated px-2.5 text-xs font-medium"
          >
            {CHART_GRANULARITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 flex h-36 items-end gap-2 overflow-x-auto pb-1">
          {chartBuckets.map((bucket) => {
            const valPct =
              bucket.value > 0
                ? Math.max(10, Math.round((bucket.value / maxChartVal) * 100))
                : 3;
            const cntPct =
              bucket.count > 0
                ? Math.max(10, Math.round((bucket.count / maxChartCount) * 100))
                : 3;
            return (
              <div
                key={bucket.key}
                className="flex min-w-[2.6rem] flex-1 flex-col items-center gap-1"
                title={`${bucket.label}: ${formatCurrencyBRL(bucket.value)} • ${bucket.count} OS`}
              >
                <span className="tabular-value text-[9px] font-semibold text-ink-secondary">
                  {bucket.count} OS
                </span>
                <div className="flex h-20 w-full items-end justify-center gap-1">
                  <div
                    className={`w-1/2 rounded-t-sm motion-gpu ${
                      bucket.value > 0 ? 'bg-brand' : 'bg-ink-primary/10'
                    }`}
                    style={{ height: `${valPct}%` }}
                  />
                  <div
                    className={`w-1/2 rounded-t-sm motion-gpu ${
                      bucket.count > 0 ? 'bg-success' : 'bg-ink-primary/10'
                    }`}
                    style={{ height: `${cntPct}%` }}
                  />
                </div>
                <span className="text-[10px] text-ink-secondary">{bucket.label}</span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Lista de OS */}
      {isLoading ? (
        <SkeletonList count={3} compact />
      ) : isError ? (
        <ErrorState
          title="Não foi possível carregar as ordens de serviço"
          onRetry={() => {
            void refetch();
          }}
        />
      ) : filteredOrdens.length === 0 ? (
        <EmptyState
          title="Nenhuma OS neste período"
          description="Clique em Nova OS para abrir uma comanda com checklist e código único."
          icon={<Wrench aria-hidden="true" className="h-7 w-7" />}
          action={
            <button
              type="button"
              onClick={() => {
                setEditingOS(null);
                setFormOpen(true);
              }}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform active:scale-95 hover:bg-brand-hover"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              <span>Nova OS</span>
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredOrdens.map((os) => {
            const cli = clienteMap.get(os.cliente_id);
            const statusMeta = getOSStatusMeta(os.status);
            const formaLabel = getFormaPagamentoLabel(os.forma_pagamento);
            const parcelasOS = parseParcelasOS(os.parcelas);
            const isPrazo = os.forma_pagamento === 'dinheiro_prazo';

            return (
              <Card key={os.id} density="compact">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-value rounded-inner-compact border border-rest bg-elevated px-2 py-0.5 text-xs font-bold text-ink-primary">
                        {os.codigo}
                      </span>
                      <BadgeStatus variant={statusMeta.variant} label={statusMeta.label} />
                      {formaLabel ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rest bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand-hover">
                          <CreditCard aria-hidden="true" className="h-3 w-3" />
                          <span>{formaLabel}</span>
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-sm font-semibold text-ink-primary">
                      {os.equipamento}
                      {os.cor_aparelho ? ` (${os.cor_aparelho})` : ''}
                    </p>
                    <p className="tabular-value text-xs text-ink-secondary">
                      {cli?.nome || 'Cliente'} • Entrada: {formatDateBR(os.data_entrada)}
                      {os.data_previsao ? ` • Prev.: ${formatDateBR(os.data_previsao)}` : ''}
                      {os.data_entrega ? ` • Entrega: ${formatDateBR(os.data_entrega)}` : ''}
                    </p>

                    {/* Parcelas visíveis na OS quando pagamento for em dinheiro à prazo */}
                    {isPrazo && parcelasOS.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {parcelasOS.map((p, idx) => (
                          <span
                            key={`${os.id}-parc-${idx}`}
                            className={`tabular-value inline-flex items-center gap-1 rounded-inner-compact border px-2 py-1 text-[11px] font-medium ${
                              p.pago
                                ? 'border-rest bg-success-soft text-success'
                                : 'border-rest bg-elevated text-ink-secondary'
                            }`}
                          >
                            <strong>
                              {idx + 1}/{parcelasOS.length}
                            </strong>
                            <span>{formatCurrencyBRL(p.valor)}</span>
                            <span>• {formatDateBR(p.data_vencimento)}</span>
                            <span>{p.pago ? '• Pago' : '• Pendente'}</span>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    <p className="tabular-value text-lg font-bold text-ink-primary">
                      {formatCurrencyBRL(os.valor_total)}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openComprovante(os)}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-inner-compact border border-rest bg-brand-soft px-2.5 text-xs font-semibold text-brand-hover transition-transform active:scale-95 hover:bg-brand hover:text-white"
                      >
                        <FileText aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Comprovante</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingOS(os);
                          setFormOpen(true);
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-inner-compact border border-rest bg-elevated px-2.5 text-xs font-semibold text-ink-primary transition-transform active:scale-95 hover:bg-brand-soft"
                      >
                        <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(os)}
                        aria-label={`Excluir OS ${os.codigo}`}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-inner-compact border border-rest bg-surface px-2.5 text-xs font-semibold text-danger transition-transform active:scale-95 hover:bg-danger-soft"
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

      {/* Botão flutuante para Nova OS */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic(15);
          setEditingOS(null);
          setFormOpen(true);
        }}
        className="fixed right-4 z-20 inline-flex min-h-[52px] items-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white shadow-lg motion-gpu hover:bg-brand-hover active:scale-95 sm:right-6"
        style={{ bottom: 'calc(5.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <Plus aria-hidden="true" className="h-5 w-5" />
        <span>Nova OS</span>
      </button>

      <OSFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingOS={editingOS}
        editingItens={editingOS ? (itensByOS.get(editingOS.id) ?? []) : []}
        clientes={clientes}
        fornecedores={fornecedores}
        onSaved={(message) => setFeedback({ variant: 'success', message })}
      />

      {/* Modal Excluir OS com trava de segurança */}
      <ModalContainer
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Excluir Ordem de Serviço"
        subtitle={deleteTarget?.codigo}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary"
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
          A exclusão remove esta OS, seus itens e os lançamentos financeiros vinculados.
          O código único permanece reservado para auditoria.
        </p>
      </ModalContainer>

      <ComprovantePreviewModal
        data={comprovanteData}
        onClose={() => setComprovanteData(null)}
      />
    </div>
  );
}