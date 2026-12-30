import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  BarChart3,
  Bell,
  CheckCircle2,
  CreditCard,
  FileDown,
  MessageCircle,
  Plus,
  RotateCcw,
  Target,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  BadgeStatus,
  Card,
  EmptyState,
  ErrorState,
  ModalContainer,
  SkeletonList,
} from '../../components/ui';
import {
  formatCurrencyBRL,
  parseCurrencyInput,
  triggerHaptic,
} from '../../lib/formatters';
import {
  CHART_GRANULARITY_OPTIONS,
  currentYearMonth,
  parseLocalIsoDate,
  todayIsoDate,
  type ChartGranularity,
} from '../../lib/periodFilters';
import { getSupabaseClient } from '../../lib/supabase';
import {
  buildMensagemCobrancaIndividual,
  buildWhatsAppUrl,
  formatDateBR,
} from '../../lib/whatsapp';
import type { Database } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { CartoesTab } from './CartoesTab';
import { MetasTab } from './MetasTab';
import { gerarRelatorioFinanceiroPDF } from './RelatorioFinanceiroPDF';

type Lancamento = Database['public']['Tables']['lancamentos_financeiros']['Row'];
type Cliente = Database['public']['Tables']['clientes']['Row'];
type Fornecedor = Database['public']['Tables']['fornecedores']['Row'];

type FinanceiroTab = 'painel' | 'entrada' | 'receber' | 'pagar' | 'cartoes' | 'metas' | 'relatorios';
type ContaSort = 'vencidas' | 'a_vencer' | 'data_pagamento' | 'valor' | 'alfabetica';

const SORT_OPTIONS: Array<{ value: ContaSort; label: string }> = [
  { value: 'vencidas', label: 'Vencidas primeiro' },
  { value: 'a_vencer', label: 'A vencer' },
  { value: 'data_pagamento', label: 'Data de pagamento' },
  { value: 'valor', label: 'Maior valor' },
  { value: 'alfabetica', label: 'Alfabética (A–Z)' },
];

const CATEGORIAS_DESPESA = [
  'Aluguel',
  'Energia',
  'Internet',
  'Frete',
  'Embalagem',
  'Outros',
];

const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function FinanceiroPage() {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [tab, setTab] = useState<FinanceiroTab>('painel');
  const [selectedMonth, setSelectedMonth] = useState(currentYearMonth());
  const [granularity, setGranularity] = useState<ChartGranularity>('dia');
  const [sortReceber, setSortReceber] = useState<ContaSort>('vencidas');
  const [sortPagar, setSortPagar] = useState<ContaSort>('vencidas');
  const [pulsedId, setPulsedId] = useState<string | null>(null);

  // Modal despesa avulsa
  const [despesaOpen, setDespesaOpen] = useState(false);
  const [despDesc, setDespDesc] = useState('');
  const [despCat, setDespCat] = useState('Aluguel');
  const [despValor, setDespValor] = useState('');
  const [despVenc, setDespVenc] = useState(todayIsoDate());
  const [despError, setDespError] = useState<string | null>(null);

  // Relatório PDF
  const [pdfModo, setPdfModo] = useState<'dia' | 'intervalo' | 'mes'>('mes');
  const [pdfDia, setPdfDia] = useState(todayIsoDate());
  const [pdfInicio, setPdfInicio] = useState(todayIsoDate());
  const [pdfFim, setPdfFim] = useState(todayIsoDate());
  const [pdfMes, setPdfMes] = useState(currentYearMonth());
  const [pdfBusy, setPdfBusy] = useState(false);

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
        .select('nome')
        .eq('id', lojaId as string)
        .maybeSingle();
      return data;
    },
  });

  const {
    data: lancamentos = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<Lancamento[]>({
    queryKey: ['lancamentos_financeiros', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('lancamentos_financeiros')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('data_competencia', { ascending: false });
      if (error) throw new Error('Erro ao carregar lançamentos');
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
        .eq('loja_id', lojaId as string);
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
        .eq('loja_id', lojaId as string);
      return data ?? [];
    },
  });

  const clienteMap = useMemo(
    () => new Map(clientes.map((c) => [c.id, c])),
    [clientes]
  );
  const fornecedorMap = useMemo(
    () => new Map(fornecedores.map((f) => [f.id, f])),
    [fornecedores]
  );

  const today = todayIsoDate();

  // Regime de Caixa: somente status='pago' agrupado por data_pagamento
  const pagosNoMes = useMemo(
    () =>
      lancamentos.filter(
        (l) =>
          l.status === 'pago' &&
          l.data_pagamento &&
          l.data_pagamento.slice(0, 7) === selectedMonth
      ),
    [lancamentos, selectedMonth]
  );

  const entradasMes = useMemo(
    () => pagosNoMes.filter((l) => l.tipo === 'receita').reduce((a, b) => a + b.valor, 0),
    [pagosNoMes]
  );
  const saidasMes = useMemo(
    () => pagosNoMes.filter((l) => l.tipo === 'despesa').reduce((a, b) => a + b.valor, 0),
    [pagosNoMes]
  );

  const chartBuckets = useMemo(() => {
    if (granularity === 'dia') {
      const b = WEEKDAY_LABELS.map((label, idx) => ({
        key: String(idx),
        label,
        inVal: 0,
        outVal: 0,
      }));
      for (const l of pagosNoMes) {
        const d = parseLocalIsoDate(l.data_pagamento ?? l.data_competencia).getDay();
        if (l.tipo === 'receita') b[d].inVal += l.valor;
        else b[d].outVal += l.valor;
      }
      return b;
    }

    if (granularity === 'semana') {
      const b = [1, 2, 3, 4, 5].map((w) => ({
        key: String(w),
        label: `Sem ${w}`,
        inVal: 0,
        outVal: 0,
      }));
      for (const l of pagosNoMes) {
        const day = parseLocalIsoDate(l.data_pagamento ?? l.data_competencia).getDate();
        const idx = Math.min(4, Math.floor((day - 1) / 7));
        if (l.tipo === 'receita') b[idx].inVal += l.valor;
        else b[idx].outVal += l.valor;
      }
      return b;
    }

    const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const year = selectedMonth.slice(0, 4);
    const b = months.map((label, idx) => ({
      key: String(idx),
      label,
      inVal: 0,
      outVal: 0,
    }));
    for (const l of lancamentos) {
      if (l.status !== 'pago' || !l.data_pagamento || l.data_pagamento.slice(0, 4) !== year) continue;
      const m = parseLocalIsoDate(l.data_pagamento).getMonth();
      if (l.tipo === 'receita') b[m].inVal += l.valor;
      else b[m].outVal += l.valor;
    }
    return b;
  }, [granularity, pagosNoMes, lancamentos, selectedMonth]);

  const maxChart = Math.max(
    1,
    ...chartBuckets.map((b) => Math.max(b.inVal, b.outVal))
  );

  // Quadro de Lembretes (vencidas ou do dia)
  const lembretes = useMemo(
    () =>
      lancamentos
        .filter(
          (l) =>
            l.status === 'pendente' &&
            l.data_vencimento &&
            l.data_vencimento <= today
        )
        .sort((a, b) => (a.data_vencimento ?? '').localeCompare(b.data_vencimento ?? '')),
    [lancamentos, today]
  );

  const sortContas = (items: Lancamento[], mode: ContaSort): Lancamento[] => {
    const copy = [...items];
    copy.sort((a, b) => {
      switch (mode) {
        case 'vencidas': {
          const av = a.status === 'pendente' && Boolean(a.data_vencimento && a.data_vencimento < today);
          const bv = b.status === 'pendente' && Boolean(b.data_vencimento && b.data_vencimento < today);
          if (av !== bv) return av ? -1 : 1;
          return (a.data_vencimento ?? '9999').localeCompare(b.data_vencimento ?? '9999');
        }
        case 'a_vencer': {
          const ap = a.status === 'pendente' ? 0 : 1;
          const bp = b.status === 'pendente' ? 0 : 1;
          if (ap !== bp) return ap - bp;
          return (a.data_vencimento ?? '9999').localeCompare(b.data_vencimento ?? '9999');
        }
        case 'data_pagamento':
          return (b.data_pagamento ?? '').localeCompare(a.data_pagamento ?? '');
        case 'valor':
          return b.valor - a.valor;
        case 'alfabetica':
          return a.descricao.localeCompare(b.descricao, 'pt-BR');
      }
    });
    return copy;
  };

  const contasReceber = useMemo(
    () =>
      sortContas(
        lancamentos.filter((l) => l.tipo === 'receita' && l.status === 'pendente'),
        sortReceber
      ),
    [lancamentos, sortReceber, today]
  );

  const entradasRecebidas = useMemo(
    () =>
      [...lancamentos]
        .filter((l) => l.tipo === 'receita' && l.status === 'pago')
        .sort((a, b) =>
          (b.data_pagamento || b.data_competencia || '').localeCompare(
            a.data_pagamento || a.data_competencia || ''
          )
        ),
    [lancamentos]
  );

  const totalAReceber = useMemo(
    () => contasReceber.reduce((acc, item) => acc + item.valor, 0),
    [contasReceber]
  );

  const totalEntradas = useMemo(
    () => entradasRecebidas.reduce((acc, item) => acc + item.valor, 0),
    [entradasRecebidas]
  );
  const contasPagar = useMemo(
    () => sortContas(lancamentos.filter((l) => l.tipo === 'despesa'), sortPagar),
    [lancamentos, sortPagar, today]
  );

  const togglePagoMutation = useMutation({
    mutationFn: async (item: Lancamento) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const nextPago = item.status !== 'pago';
      const { error } = await supabase
        .from('lancamentos_financeiros')
        .update({
          status: nextPago ? 'pago' : 'pendente',
          data_pagamento: nextPago ? today : null,
        })
        .eq('id', item.id)
        .eq('loja_id', lojaId);
      if (error) throw new Error(error.message);

      if (nextPago && item.cliente_id) {
        await supabase
          .from('clientes')
          .update({ ultima_movimentacao_em: today })
          .eq('id', item.cliente_id)
          .eq('loja_id', lojaId);
      }

      return { id: item.id, nextPago };
    },
    onSuccess: async ({ id, nextPago }) => {
      triggerHaptic(15);
      if (nextPago) {
        setPulsedId(id);
        window.setTimeout(() => setPulsedId((prev) => (prev === id ? null : prev)), 700);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['lancamentos_financeiros', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['clientes_resumo', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['contas_receber_inicial', lojaId] }),
      ]);
      setFeedback({
        variant: 'success',
        message: nextPago
          ? 'Recebido! Movido para Entrada e somado ao fluxo de caixa.'
          : 'Pagamento desfeito e retornado para pendente.',
      });
    },
    onError: () => {
      setFeedback({
        variant: 'danger',
        message: 'Não foi possível atualizar o lançamento.',
      });
    },
  });

  const criarDespesaMutation = useMutation({
    mutationFn: async () => {
      if (!lojaId || !perfil) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const valor = parseCurrencyInput(despValor);
      if (Number.isNaN(valor) || valor <= 0) throw new Error('Valor inválido');
      const { error } = await supabase.from('lancamentos_financeiros').insert({
        loja_id: lojaId,
        tipo: 'despesa',
        origem: 'despesa_avulsa',
        descricao: despDesc.trim(),
        categoria_financeira: despCat,
        valor,
        status: 'pendente',
        data_competencia: today,
        data_vencimento: despVenc,
        criado_por: perfil.id,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey: ['lancamentos_financeiros', lojaId] });
      setDespesaOpen(false);
      setDespDesc('');
      setDespValor('');
      setDespError(null);
      setFeedback({ variant: 'success', message: 'Despesa avulsa cadastrada.' });
    },
    onError: () => {
      setDespError('Não foi possível cadastrar a despesa.');
    },
  });

  const handleGerarPDF = async () => {
    setPdfBusy(true);
    setFeedback(null);
    try {
      let dataInicio = pdfDia;
      let dataFim = pdfDia;
      let titulo = `Dia ${formatDateBR(pdfDia)}`;

      if (pdfModo === 'intervalo') {
        dataInicio = pdfInicio;
        dataFim = pdfFim;
        titulo = 'Intervalo personalizado';
      } else if (pdfModo === 'mes') {
        const [y, m] = pdfMes.split('-').map(Number);
        const lastDay = new Date(y, m, 0).getDate();
        dataInicio = `${pdfMes}-01`;
        dataFim = `${pdfMes}-${String(lastDay).padStart(2, '0')}`;
        titulo = `Mês ${pdfMes}`;
      }

      const pagos = lancamentos
        .filter(
          (l) =>
            l.status === 'pago' &&
            l.data_pagamento &&
            l.data_pagamento >= dataInicio &&
            l.data_pagamento <= dataFim
        )
        .sort((a, b) => (a.data_pagamento ?? '').localeCompare(b.data_pagamento ?? ''));

      await gerarRelatorioFinanceiroPDF({
        nomeLoja: loja?.nome || 'RAMON BOX STORE',
        tituloPeriodo: titulo,
        dataInicio,
        dataFim,
        lancamentosPagos: pagos,
      });

      triggerHaptic(15);
      setFeedback({ variant: 'success', message: 'Relatório PDF gerado com sucesso.' });
    } catch {
      setFeedback({ variant: 'danger', message: 'Erro ao gerar relatório PDF.' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleSubmitDespesa = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setDespError(null);
    if (despDesc.trim().length < 2) {
      setDespError('Informe a descrição da despesa.');
      return;
    }
    const val = parseCurrencyInput(despValor);
    if (Number.isNaN(val) || val <= 0) {
      setDespError('Informe um valor maior que zero.');
      return;
    }
    criarDespesaMutation.mutate();
  };

  const tabs: Array<{ id: FinanceiroTab; label: string; icon: typeof BarChart3 }> = [
    { id: 'painel', label: 'Painel', icon: BarChart3 },
    { id: 'entrada', label: 'Entrada', icon: CheckCircle2 },
    { id: 'receber', label: 'A Receber', icon: ArrowDownCircle },
    { id: 'pagar', label: 'A Pagar', icon: ArrowUpCircle },
    { id: 'cartoes', label: 'Cartões', icon: CreditCard },
    { id: 'metas', label: 'Metas', icon: Target },
    { id: 'relatorios', label: 'Relatórios', icon: FileDown },
  ];

  const renderLancamentoRow = (item: Lancamento, isReceber: boolean) => {
    const isPago = item.status === 'pago';
    const isVencido =
      item.status === 'pendente' &&
      Boolean(item.data_vencimento && item.data_vencimento < today);
    const cli = item.cliente_id ? clienteMap.get(item.cliente_id) : null;
    const forn = item.fornecedor_id ? fornecedorMap.get(item.fornecedor_id) : null;
    const who = isReceber
      ? cli?.nome || 'Consumidor'
      : forn?.nome || item.categoria_financeira || item.origem.replace('_', ' ');

    const waUrl =
      isReceber && cli && !isPago
        ? buildWhatsAppUrl(
            cli.telefone ?? '',
            buildMensagemCobrancaIndividual({
              nomeCliente: cli.nome,
              nomeLoja: loja?.nome || 'RAMON BOX STORE',
              item: {
                descricao: item.descricao,
                valor: item.valor,
                dataVencimento: item.data_vencimento,
              },
            })
          )
        : null;

    return (
      <Card key={item.id} density="compact">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold text-ink-primary">
                {item.descricao}
              </p>
              <BadgeStatus
                variant={isPago ? 'success' : isVencido ? 'danger' : 'brand'}
                label={isPago ? 'Pago' : isVencido ? 'Vencido' : 'A vencer'}
              />
            </div>
            <p className="tabular-value text-xs text-ink-secondary">
              {who} •{' '}
              {isPago
                ? `Pago em ${formatDateBR(item.data_pagamento)}`
                : `Vence em ${formatDateBR(item.data_vencimento)}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`tabular-value text-base font-bold ${
                isPago ? 'text-success' : isVencido ? 'text-danger' : 'text-ink-primary'
              }`}
            >
              {formatCurrencyBRL(item.valor)}
            </span>

            {waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Cobrar no WhatsApp"
                className="inline-flex min-h-[44px] items-center gap-1 rounded-inner-compact border border-rest bg-success-soft px-3 text-xs font-semibold text-success transition-transform active:scale-95"
              >
                <MessageCircle aria-hidden="true" className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </a>
            ) : null}

            <button
              type="button"
              disabled={togglePagoMutation.isPending}
              onClick={() => togglePagoMutation.mutate(item)}
              className={[
                'inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact px-3 text-xs font-semibold motion-gpu transition-transform active:scale-95',
                isPago
                  ? 'border border-rest bg-elevated text-ink-secondary hover:bg-canvas'
                  : 'bg-success text-white hover:opacity-90',
                pulsedId === item.id ? 'animate-success-pulse' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {isPago ? (
                <>
                  <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Desfazer</span>
                </>
              ) : (
                <>
                  <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Pago</span>
                </>
              )}
            </button>
          </div>
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">Financeiro</h1>
        <p className="text-sm text-ink-secondary">
          Fluxo de caixa, contas, cartões, metas mensais e relatórios em PDF
        </p>
      </div>

      {/* Abas */}
      <div
        role="tablist"
        aria-label="Seções financeiras"
        className="flex gap-1.5 overflow-x-auto rounded-outer-compact border border-rest bg-elevated/85 p-1.5 backdrop-blur-md"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                triggerHaptic(8);
                setTab(t.id);
              }}
              className={`flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-inner-compact px-3.5 text-xs font-semibold motion-gpu transition-transform active:scale-95 sm:flex-1 sm:justify-center ${
                active ? 'bg-brand text-white' : 'text-ink-secondary hover:bg-brand-soft'
              }`}
            >
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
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

      {tab === 'cartoes' ? (
        <CartoesTab />
      ) : tab === 'metas' ? (
        <MetasTab lancamentos={lancamentos} />
      ) : tab === 'relatorios' ? (
        <Card elevated>
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-ink-primary">
                Relatórios Financeiros em PDF
              </h2>
              <p className="text-xs text-ink-secondary">
                Entradas e saídas considerando apenas lançamentos pagos por data de pagamento.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { id: 'dia' as const, label: 'Do dia' },
                { id: 'intervalo' as const, label: 'Intervalo específico' },
                { id: 'mes' as const, label: 'Por mês' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPdfModo(m.id)}
                  className={`min-h-[44px] rounded-full border px-4 text-xs font-semibold transition-transform active:scale-95 ${
                    pdfModo === m.id
                      ? 'border-focus bg-brand text-white'
                      : 'border-rest bg-elevated text-ink-secondary'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {pdfModo === 'dia' ? (
              <input
                type="date"
                aria-label="Dia do relatório"
                value={pdfDia}
                onChange={(e) => setPdfDia(e.target.value)}
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm sm:w-64"
              />
            ) : pdfModo === 'intervalo' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="date"
                  aria-label="Data inicial"
                  value={pdfInicio}
                  onChange={(e) => setPdfInicio(e.target.value)}
                  className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm"
                />
                <input
                  type="date"
                  aria-label="Data final"
                  value={pdfFim}
                  onChange={(e) => setPdfFim(e.target.value)}
                  className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm"
                />
              </div>
            ) : (
              <input
                type="month"
                aria-label="Mês do relatório"
                value={pdfMes}
                onChange={(e) => setPdfMes(e.target.value)}
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm sm:w-64"
              />
            )}

            <button
              type="button"
              disabled={pdfBusy}
              onClick={() => {
                void handleGerarPDF();
              }}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-inner bg-brand px-6 text-sm font-semibold text-white transition-transform active:scale-95 hover:bg-brand-hover disabled:opacity-60 sm:w-auto"
            >
              <FileDown aria-hidden="true" className="h-4 w-4" />
              <span>{pdfBusy ? 'Gerando PDF...' : 'Gerar e baixar PDF'}</span>
            </button>
          </div>
        </Card>
      ) : isLoading ? (
        <SkeletonList count={3} compact />
      ) : isError ? (
        <ErrorState
          title="Erro ao carregar dados financeiros"
          onRetry={() => {
            void refetch();
          }}
        />
      ) : tab === 'painel' ? (
        <div className="space-y-4">
          {/* Resumo Regime de Caixa */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Card density="compact">
              <p className="text-xs text-ink-secondary">Entradas pagas ({selectedMonth})</p>
              <p className="tabular-value mt-1 text-xl font-bold text-success">
                {formatCurrencyBRL(entradasMes)}
              </p>
            </Card>
            <Card density="compact">
              <p className="text-xs text-ink-secondary">Saídas pagas ({selectedMonth})</p>
              <p className="tabular-value mt-1 text-xl font-bold text-danger">
                {formatCurrencyBRL(saidasMes)}
              </p>
            </Card>
            <Card density="compact">
              <p className="text-xs text-ink-secondary">Saldo de caixa</p>
              <p
                className={`tabular-value mt-1 text-xl font-bold ${
                  entradasMes - saidasMes >= 0 ? 'text-success' : 'text-danger'
                }`}
              >
                {formatCurrencyBRL(entradasMes - saidasMes)}
              </p>
            </Card>
          </div>

          {/* Gráfico Entradas x Saídas */}
          <Card density="compact">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink-primary">
                  Entradas × Saídas (Regime de Caixa)
                </h2>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-ink-secondary">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-success" aria-hidden="true" />
                    Entradas
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-danger" aria-hidden="true" />
                    Saídas
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="month"
                  aria-label="Mês selecionado"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="tabular-value min-h-[38px] rounded-inner-compact border border-rest bg-elevated px-2.5 text-xs"
                />
                <select
                  aria-label="Agrupamento"
                  value={granularity}
                  onChange={(e) => setGranularity(e.target.value as ChartGranularity)}
                  className="min-h-[38px] rounded-inner-compact border border-rest bg-elevated px-2.5 text-xs"
                >
                  {CHART_GRANULARITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4 flex h-36 items-end gap-2 overflow-x-auto pb-1">
              {chartBuckets.map((b) => {
                const inPct = b.inVal > 0 ? Math.max(8, Math.round((b.inVal / maxChart) * 100)) : 3;
                const outPct = b.outVal > 0 ? Math.max(8, Math.round((b.outVal / maxChart) * 100)) : 3;
                return (
                  <div
                    key={b.key}
                    className="flex min-w-[2.4rem] flex-1 flex-col items-center gap-1"
                    title={`${b.label}: Entradas ${formatCurrencyBRL(b.inVal)} | Saídas ${formatCurrencyBRL(b.outVal)}`}
                  >
                    <div className="flex h-24 w-full items-end justify-center gap-1">
                      <div
                        className={`w-1/2 rounded-t-sm motion-gpu ${b.inVal > 0 ? 'bg-success' : 'bg-ink-primary/10'}`}
                        style={{ height: `${inPct}%` }}
                      />
                      <div
                        className={`w-1/2 rounded-t-sm motion-gpu ${b.outVal > 0 ? 'bg-danger' : 'bg-ink-primary/10'}`}
                        style={{ height: `${outPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-ink-secondary">{b.label}</span>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Quadro de Lembretes */}
          <Card density="compact">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
                <Bell aria-hidden="true" className="h-4 w-4 text-warning" />
                <span>Lembretes (vencidas e do dia)</span>
              </h2>
              <BadgeStatus
                variant={lembretes.length > 0 ? 'warning' : 'success'}
                label={`${lembretes.length} item(ns)`}
              />
            </div>

            {lembretes.length === 0 ? (
              <p className="text-xs text-ink-secondary">
                Nenhuma conta vencida ou vencendo hoje. Tudo em dia!
              </p>
            ) : (
              <div className="space-y-2">
                {lembretes.map((l) => {
                  const vencida = Boolean(l.data_vencimento && l.data_vencimento < today);
                  return (
                    <div
                      key={l.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-inner-compact border border-rest bg-elevated px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink-primary">
                          {l.descricao}
                        </p>
                        <p className="tabular-value text-ink-secondary">
                          {l.tipo === 'receita' ? 'A receber' : 'A pagar'} •{' '}
                          {formatDateBR(l.data_vencimento)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="tabular-value font-bold text-ink-primary">
                          {formatCurrencyBRL(l.valor)}
                        </span>
                        <BadgeStatus
                          variant={vencida ? 'danger' : 'warning'}
                          label={vencida ? 'Vencida' : 'Hoje'}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      ) : tab === 'entrada' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">Entrada</h2>
              <p className="text-xs text-ink-secondary">
                Valores já recebidos • Total:{' '}
                <strong className="tabular-value text-success">
                  {formatCurrencyBRL(totalEntradas)}
                </strong>
              </p>
            </div>
          </div>
          {entradasRecebidas.length === 0 ? (
            <EmptyState
              title="Nenhuma entrada registrada ainda"
              description="Quando você marcar uma conta como paga ou concluir uma venda/OS paga, ela aparece aqui."
            />
          ) : (
            entradasRecebidas.map((item) => renderLancamentoRow(item, true))
          )}
        </div>
      ) : tab === 'receber' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">Contas a Receber</h2>
              <p className="text-xs text-ink-secondary">
                Somente valores pendentes • Total a receber:{' '}
                <strong className="tabular-value text-warning">
                  {formatCurrencyBRL(totalAReceber)}
                </strong>
              </p>
            </div>
            <select
              aria-label="Ordenar contas a receber"
              value={sortReceber}
              onChange={(e) => setSortReceber(e.target.value as ContaSort)}
              className="min-h-[44px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          {contasReceber.length === 0 ? (
            <EmptyState
              title="Tudo quitado por aqui!"
              description="Não há nenhuma conta pendente de recebimento no momento."
            />
          ) : (
            contasReceber.map((item) => renderLancamentoRow(item, true))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">
              Contas a Pagar e Despesas Avulsas
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Ordenar contas a pagar"
                value={sortPagar}
                onChange={(e) => setSortPagar(e.target.value as ContaSort)}
                className="min-h-[44px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs"
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setDespesaOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact bg-brand px-3.5 text-xs font-semibold text-white transition-transform active:scale-95 hover:bg-brand-hover"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                <span>Despesa avulsa</span>
              </button>
            </div>
          </div>
          {contasPagar.length === 0 ? (
            <EmptyState
              title="Nenhuma conta a pagar"
              description="Cadastre uma despesa avulsa (aluguel, energia, internet, frete) ou registre compras no Estoque/OS."
            />
          ) : (
            contasPagar.map((item) => renderLancamentoRow(item, false))
          )}
        </div>
      )}

      {/* Modal Despesa Avulsa */}
      <ModalContainer
        open={despesaOpen}
        onClose={() => setDespesaOpen(false)}
        title="Nova despesa avulsa"
        subtitle="Aluguel, energia, internet, frete, embalagem..."
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setDespesaOpen(false)}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="despesa-form"
              disabled={criarDespesaMutation.isPending}
              className="min-h-[48px] rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform active:scale-95"
            >
              {criarDespesaMutation.isPending ? 'Salvando...' : 'Cadastrar despesa'}
            </button>
          </div>
        }
      >
        <form id="despesa-form" onSubmit={handleSubmitDespesa} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="desp-cat" className="mb-1 block text-xs font-semibold">
              Categoria
            </label>
            <select
              id="desp-cat"
              value={despCat}
              onChange={(e) => setDespCat(e.target.value)}
              className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm"
            >
              {CATEGORIAS_DESPESA.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="desp-desc" className="mb-1 block text-xs font-semibold">
              Descrição / a quem pagar *
            </label>
            <input
              id="desp-desc"
              type="text"
              value={despDesc}
              onChange={(e) => setDespDesc(e.target.value)}
              placeholder="Ex.: Aluguel da loja — dez/2026"
              className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="desp-val" className="mb-1 block text-xs font-semibold">
                Valor (R$) *
              </label>
              <input
                id="desp-val"
                type="text"
                inputMode="decimal"
                value={despValor}
                onChange={(e) => setDespValor(e.target.value)}
                placeholder="0,00"
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="desp-venc" className="mb-1 block text-xs font-semibold">
                Vencimento *
              </label>
              <input
                id="desp-venc"
                type="date"
                value={despVenc}
                onChange={(e) => setDespVenc(e.target.value)}
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm"
              />
            </div>
          </div>
          {despError ? <BadgeStatus variant="danger" label={despError} /> : null}
        </form>
      </ModalContainer>
    </div>
  );
}