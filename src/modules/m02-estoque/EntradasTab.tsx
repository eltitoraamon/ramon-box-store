import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowDownToLine,
  CheckCircle2,
  Edit3,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ActionLockConfirmButton,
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
import { getSupabaseClient } from '../../lib/supabase';
import { formatDateBR } from '../../lib/whatsapp';
import type {
  Database,
  FormaPagamentoEntrada,
  StatusPagamentoEntrada,
} from '../../types/database';
import { useAuth } from '../auth/AuthContext';

type Entrada = Database['public']['Tables']['entradas_estoque']['Row'];
type Produto = Database['public']['Tables']['produtos']['Row'];
type Fornecedor = Database['public']['Tables']['fornecedores']['Row'];

const PAYMENT_OPTIONS: Array<{ value: FormaPagamentoEntrada; label: string }> = [
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'pix', label: 'PIX' },
  { value: 'cartao_debito', label: 'Cartão de débito' },
  { value: 'cartao_credito', label: 'Cartão de crédito' },
  { value: 'boleto', label: 'Boleto' },
  { value: 'a_prazo', label: 'A prazo' },
  { value: 'transferencia', label: 'Transferência' },
];

const todayIso = () => new Date().toISOString().slice(0, 10);

interface EntradaFormState {
  produto_id: string;
  quantidade: string;
  custo_unitario: string;
  valor_revenda: string;
  fornecedor_id: string;
  fornecedor_busca: string;
  data_entrada: string;
  forma_pagamento: FormaPagamentoEntrada;
  status_pagamento: StatusPagamentoEntrada;
  data_vencimento: string;
  nota_fiscal: string;
  observacoes: string;
}

const EMPTY_FORM = (): EntradaFormState => ({
  produto_id: '',
  quantidade: '1',
  custo_unitario: '',
  valor_revenda: '',
  fornecedor_id: '',
  fornecedor_busca: '',
  data_entrada: todayIso(),
  forma_pagamento: 'pix',
  status_pagamento: 'pago',
  data_vencimento: todayIso(),
  nota_fiscal: '',
  observacoes: '',
});

/**
 * Item do histórico com gesto de pressionar 3s no mobile
 * e botão de lixeira explícito no desktop.
 */
function EntradaHistoryItem({
  entrada,
  produtoNome,
  fornecedorNome,
  onEdit,
  onDeleteRequest,
}: {
  entrada: Entrada;
  produtoNome: string;
  fornecedorNome: string | null;
  onEdit: () => void;
  onDeleteRequest: () => void;
}) {
  const [holdProgress, setHoldProgress] = useState(0);
  const timerRef = useRef<number | null>(null);
  const startedRef = useRef<number>(0);

  const clearHold = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setHoldProgress(0);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch') return;
    clearHold();
    startedRef.current = Date.now();
    timerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startedRef.current;
      const pct = Math.min(1, elapsed / 3000);
      setHoldProgress(pct);
      if (pct >= 1) {
        clearHold();
        triggerHaptic(25);
        onDeleteRequest();
      }
    }, 50);
  };

  const lucroEstimado =
    entrada.valor_revenda !== null
      ? (entrada.valor_revenda - entrada.custo_unitario) * entrada.quantidade
      : null;

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerUp={clearHold}
      onPointerLeave={clearHold}
      onPointerCancel={clearHold}
      onContextMenu={(event) => {
        if (holdProgress > 0) event.preventDefault();
      }}
      className="relative overflow-hidden rounded-outer-compact"
    >
      {holdProgress > 0 ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-1 origin-left bg-danger"
          style={{ transform: `scaleX(${holdProgress})` }}
        />
      ) : null}

      <Card density="compact">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-sm font-semibold text-ink-primary">
                {produtoNome}
              </h3>
              <BadgeStatus
                variant={entrada.status_pagamento === 'pago' ? 'success' : 'warning'}
                label={entrada.status_pagamento === 'pago' ? 'Pago' : 'Pendente'}
              />
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
              <span className="tabular-value">
                Qtd: <strong className="text-ink-primary">{entrada.quantidade}</strong>
              </span>
              <span className="tabular-value">
                Compra: <strong className="text-ink-primary">{formatCurrencyBRL(entrada.custo_unitario)}</strong>
              </span>
              <span className="tabular-value">
                Total: <strong className="text-ink-primary">{formatCurrencyBRL(entrada.valor_total)}</strong>
              </span>
              {lucroEstimado !== null ? (
                <span className="tabular-value text-success">
                  Lucro est.: <strong>{formatCurrencyBRL(lucroEstimado)}</strong>
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-secondary">
              <span className="tabular-value">Data: {formatDateBR(entrada.data_entrada)}</span>
              <span>Forma: {entrada.forma_pagamento.replace('_', ' ')}</span>
              {fornecedorNome ? <span>Fornecedor: {fornecedorNome}</span> : null}
            </div>

            <p className="text-[10px] text-ink-secondary sm:hidden">
              Dica: pressione e segure por 3s para excluir com segurança.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Editar entrada de ${produtoNome}`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold text-ink-primary transition-transform hover:bg-brand-soft active:scale-[0.98]"
            >
              <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Editar</span>
            </button>

            <button
              type="button"
              onClick={onDeleteRequest}
              aria-label={`Excluir entrada de ${produtoNome}`}
              className="hidden min-h-[44px] items-center gap-1.5 rounded-inner-compact border border-rest bg-surface px-3 text-xs font-semibold text-danger transition-transform hover:bg-danger-soft active:scale-[0.98] sm:inline-flex"
            >
              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Excluir</span>
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function EntradasTab() {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;
  const draftKey = lojaId ? `rbs_draft_entrada_${lojaId}` : null;

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Entrada | null>(null);
  const [form, setForm] = useState<EntradaFormState>(EMPTY_FORM);
  const [hasDraft, setHasDraft] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saveDone, setSaveDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Entrada | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'danger';
    message: string;
  } | null>(null);

  const entradasKey = ['entradas_estoque', lojaId];

  // Auto-save rascunho de nova entrada em localStorage
  useEffect(() => {
    if (!formOpen || editing || !draftKey) return;
    const isDirty = Boolean(
      form.produto_id ||
        form.custo_unitario.trim() ||
        form.valor_revenda.trim() ||
        form.fornecedor_busca.trim() ||
        form.nota_fiscal.trim() ||
        form.observacoes.trim()
    );
    if (!isDirty) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify(form));
      setHasDraft(true);
    } catch {
      // ignora erro de quota
    }
  }, [form, formOpen, editing, draftKey]);

  const clearDraft = () => {
    if (draftKey) {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // ignora
      }
    }
    setHasDraft(false);
  };

  const { data: produtos = [] } = useQuery<Produto[]>({
    queryKey: ['produtos', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('produtos')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('nome', { ascending: true });
      if (error) throw new Error('Erro ao carregar produtos');
      return data ?? [];
    },
  });

  const { data: fornecedores = [] } = useQuery<Fornecedor[]>({
    queryKey: ['fornecedores', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('fornecedores')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('nome', { ascending: true });
      if (error) throw new Error('Erro ao carregar fornecedores');
      return data ?? [];
    },
  });

  const {
    data: entradas = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<Entrada[]>({
    queryKey: entradasKey,
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('entradas_estoque')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('data_entrada', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw new Error('Erro ao carregar entradas');
      return data ?? [];
    },
  });

  const produtoMap = useMemo(() => {
    const map = new Map<string, Produto>();
    produtos.forEach((p) => map.set(p.id, p));
    return map;
  }, [produtos]);

  const fornecedorMap = useMemo(() => {
    const map = new Map<string, Fornecedor>();
    fornecedores.forEach((f) => map.set(f.id, f));
    return map;
  }, [fornecedores]);

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      quantidade: number;
      custoUnitario: number;
      valorRevenda: number | null;
    }) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();

      const matchedFornecedor = fornecedores.find(
        (f) =>
          f.id === form.fornecedor_id ||
          f.nome.toLowerCase() === form.fornecedor_busca.trim().toLowerCase()
      );
      const fornecedorId = matchedFornecedor?.id ?? null;

      if (editing) {
        const { error } = await supabase.rpc('editar_entrada_estoque', {
          p_entrada_id: editing.id,
          p_quantidade: payload.quantidade,
          p_custo_unitario: payload.custoUnitario,
          p_data_entrada: form.data_entrada,
          p_fornecedor_id: fornecedorId,
          p_forma_pagamento: form.forma_pagamento,
          p_status_pagamento: form.status_pagamento,
          p_data_vencimento: form.status_pagamento === 'pendente' ? form.data_vencimento : null,
          p_data_pagamento: form.status_pagamento === 'pago' ? form.data_entrada : null,
          p_nota_fiscal: form.nota_fiscal.trim() || null,
          p_observacoes: form.observacoes.trim() || null,
        });
        if (error) throw new Error(error.message);

        if (payload.valorRevenda !== null) {
          await supabase
            .from('entradas_estoque')
            .update({ valor_revenda: payload.valorRevenda })
            .eq('id', editing.id)
            .eq('loja_id', lojaId);
        }
        return 'updated';
      }

      const { data, error } = await supabase.rpc('registrar_entrada_estoque', {
        p_produto_id: form.produto_id,
        p_quantidade: payload.quantidade,
        p_custo_unitario: payload.custoUnitario,
        p_data_entrada: form.data_entrada,
        p_fornecedor_id: fornecedorId,
        p_forma_pagamento: form.forma_pagamento,
        p_status_pagamento: form.status_pagamento,
        p_data_vencimento: form.status_pagamento === 'pendente' ? form.data_vencimento : null,
        p_data_pagamento: form.status_pagamento === 'pago' ? form.data_entrada : null,
        p_nota_fiscal: form.nota_fiscal.trim() || null,
        p_observacoes: form.observacoes.trim() || null,
      });
      if (error) throw new Error(error.message);

      const entradaId =
        data && typeof data === 'object' && 'entrada_id' in data
          ? String((data as { entrada_id: unknown }).entrada_id)
          : null;

      if (entradaId && payload.valorRevenda !== null) {
        await supabase
          .from('entradas_estoque')
          .update({ valor_revenda: payload.valorRevenda })
          .eq('id', entradaId)
          .eq('loja_id', lojaId);
      }

      return 'created';
    },
    onSuccess: async (action) => {
      triggerHaptic(15);
      clearDraft();
      setSaveDone(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: entradasKey }),
        queryClient.invalidateQueries({ queryKey: ['produtos', lojaId] }),
      ]);
      window.setTimeout(() => {
        setSaveDone(false);
        setFormOpen(false);
        setEditing(null);
        setForm(EMPTY_FORM());
        setTouched({});
        setFormError(null);
      }, 350);
      setFeedback({
        variant: 'success',
        message:
          action === 'updated'
            ? 'Entrada atualizada e custo médio ponderado recalculado.'
            : 'Entrada registrada e custo médio ponderado atualizado.',
      });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('negativo')) {
        setFormError('Edição bloqueada: deixaria o estoque do produto negativo.');
      } else {
        setFormError('Não foi possível salvar a entrada. Verifique os dados e sua conexão.');
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (entradaId: string) => {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc('excluir_entrada_estoque', {
        p_entrada_id: entradaId,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: entradasKey }),
        queryClient.invalidateQueries({ queryKey: ['produtos', lojaId] }),
      ]);
      setDeleteTarget(null);
      setDeleteError(null);
      setFeedback({
        variant: 'success',
        message: 'Entrada excluída, financeiro estornado e custo médio recalculado.',
      });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('negativo')) {
        setDeleteError(
          'Exclusão bloqueada: remover esta entrada deixaria o estoque negativo.'
        );
      } else {
        setDeleteError('Não foi possível excluir a entrada. Tente novamente.');
      }
    },
  });

  const openCreateModal = () => {
    setEditing(null);
    setTouched({});
    setSaveDone(false);
    setFormError(null);
    let restored = false;
    if (draftKey) {
      try {
        const raw = localStorage.getItem(draftKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<EntradaFormState>;
          setForm({ ...EMPTY_FORM(), ...parsed });
          setHasDraft(true);
          restored = true;
        }
      } catch {
        // ignora rascunho corrompido
      }
    }
    if (!restored) {
      setForm(EMPTY_FORM());
      setHasDraft(false);
    }
    setFormOpen(true);
  };

  const openEditModal = (entrada: Entrada) => {
    const forn = entrada.fornecedor_id ? fornecedorMap.get(entrada.fornecedor_id) : null;
    setEditing(entrada);
    setHasDraft(false);
    setTouched({});
    setSaveDone(false);
    setForm({
      produto_id: entrada.produto_id,
      quantidade: String(entrada.quantidade),
      custo_unitario: Number(entrada.custo_unitario).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      valor_revenda:
        entrada.valor_revenda !== null
          ? Number(entrada.valor_revenda).toLocaleString('pt-BR', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })
          : '',
      fornecedor_id: entrada.fornecedor_id ?? '',
      fornecedor_busca: forn?.nome ?? '',
      data_entrada: entrada.data_entrada,
      forma_pagamento: entrada.forma_pagamento,
      status_pagamento: entrada.status_pagamento,
      data_vencimento: entrada.data_vencimento ?? entrada.data_entrada,
      nota_fiscal: entrada.nota_fiscal ?? '',
      observacoes: entrada.observacoes ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setTouched({ produto_id: true, quantidade: true, custo_unitario: true });

    if (!editing && !form.produto_id) {
      setFormError('Selecione o produto.');
      return;
    }

    const quantidade = Number.parseInt(form.quantidade, 10);
    if (!Number.isInteger(quantidade) || quantidade <= 0) {
      setFormError('Informe uma quantidade inteira maior que zero.');
      return;
    }

    const custoUnitario = parseCurrencyInput(form.custo_unitario);
    if (Number.isNaN(custoUnitario) || custoUnitario < 0) {
      setFormError('Informe um valor de compra válido.');
      return;
    }

    const valorRevenda = form.valor_revenda.trim()
      ? parseCurrencyInput(form.valor_revenda)
      : null;
    if (valorRevenda !== null && (Number.isNaN(valorRevenda) || valorRevenda < 0)) {
      setFormError('Informe um valor de revenda válido.');
      return;
    }

    saveMutation.mutate({ quantidade, custoUnitario, valorRevenda });
  };

  // Previsões e validação em tempo real
  const qtdPreview = Number.parseInt(form.quantidade, 10) || 0;
  const compraPreview = parseCurrencyInput(form.custo_unitario);
  const revendaPreview = form.valor_revenda.trim()
    ? parseCurrencyInput(form.valor_revenda)
    : NaN;
  const lucroUnitPreview =
    !Number.isNaN(compraPreview) && !Number.isNaN(revendaPreview)
      ? revendaPreview - compraPreview
      : null;
  const totalCompraPreview =
    !Number.isNaN(compraPreview) && qtdPreview > 0 ? compraPreview * qtdPreview : 0;

  const produtoInvalid = touched.produto_id && !editing && !form.produto_id;
  const qtdInvalid =
    touched.quantidade && (!Number.isInteger(qtdPreview) || qtdPreview <= 0);
  const custoInvalid =
    touched.custo_unitario &&
    (!form.custo_unitario.trim() || Number.isNaN(compraPreview) || compraPreview < 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-ink-primary">
            Entradas de Estoque
          </h2>
          <p className="text-xs text-ink-secondary">
            Custo médio ponderado e sincronização financeira automática
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-4 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98]"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          <span>Registrar entrada</span>
        </button>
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

      {isLoading ? (
        <SkeletonList count={3} compact />
      ) : isError ? (
        <ErrorState
          title="Não foi possível carregar o histórico de entradas"
          onRetry={() => {
            void refetch();
          }}
        />
      ) : entradas.length === 0 ? (
        <EmptyState
          title="Nenhuma entrada registrada"
          description="Registre uma compra para atualizar estoque, custo médio e financeiro automaticamente."
          icon={<ArrowDownToLine aria-hidden="true" className="h-7 w-7" />}
          action={
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98]"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              <span>Registrar primeira entrada</span>
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {entradas.map((entrada) => (
            <EntradaHistoryItem
              key={entrada.id}
              entrada={entrada}
              produtoNome={produtoMap.get(entrada.produto_id)?.nome ?? 'Produto'}
              fornecedorNome={
                entrada.fornecedor_id
                  ? (fornecedorMap.get(entrada.fornecedor_id)?.nome ?? null)
                  : null
              }
              onEdit={() => openEditModal(entrada)}
              onDeleteRequest={() => {
                setDeleteError(null);
                setDeleteTarget(entrada);
              }}
            />
          ))}
        </div>
      )}

      {/* Modal Registrar / Editar Entrada */}
      <ModalContainer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar entrada de estoque' : 'Registrar entrada de estoque'}
        subtitle="Calcula lucro estimado e custo médio ponderado automaticamente"
        size="lg"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary transition-transform hover:bg-canvas active:scale-[0.98]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="entrada-form"
              disabled={saveMutation.isPending || saveDone}
              className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner px-5 text-sm font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-70 ${
                saveDone ? 'bg-success' : 'bg-brand hover:bg-brand-hover'
              }`}
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : saveDone ? (
                <>
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                  <span>Salvo!</span>
                </>
              ) : (
                <span>{editing ? 'Salvar edição' : 'Registrar entrada'}</span>
              )}
            </button>
          </div>
        }
      >
        <form id="entrada-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          {hasDraft && !editing ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-inner border border-rest bg-brand-soft/60 px-3 py-2 text-xs text-ink-secondary">
              <span>Rascunho salvo automaticamente</span>
              <button
                type="button"
                onClick={() => {
                  clearDraft();
                  setForm(EMPTY_FORM());
                  setTouched({});
                  setFormError(null);
                }}
                className="inline-flex items-center gap-1 font-semibold text-brand-hover hover:underline"
              >
                <RotateCcw aria-hidden="true" className="h-3 w-3" />
                <span>Descartar</span>
              </button>
            </div>
          ) : null}

          <div>
            <label
              htmlFor="ent-produto"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Produto *
            </label>
            <select
              id="ent-produto"
              required
              disabled={Boolean(editing)}
              value={form.produto_id}
              onBlur={() => setTouched((prev) => ({ ...prev, produto_id: true }))}
              onChange={(event) => {
                const nextId = event.target.value;
                const prod = produtoMap.get(nextId);
                setForm((prev) => ({
                  ...prev,
                  produto_id: nextId,
                  valor_revenda:
                    prev.valor_revenda ||
                    (prod
                      ? Number(prod.preco_venda).toLocaleString('pt-BR', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })
                      : ''),
                }));
              }}
              className={`min-h-[48px] w-full rounded-inner border bg-elevated px-3 text-sm text-ink-primary focus:outline-none disabled:opacity-70 ${
                produtoInvalid ? 'border-danger' : 'border-rest focus:border-focus'
              }`}
            >
              <option value="">Selecione um produto...</option>
              {produtos.map((prod) => (
                <option key={prod.id} value={prod.id}>
                  {prod.nome} (Estoque: {prod.estoque_atual})
                </option>
              ))}
            </select>
            {produtoInvalid ? (
              <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-danger">
                <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Selecione um produto.</span>
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="ent-qtd"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Quantidade *
              </label>
              <input
                id="ent-qtd"
                type="number"
                min={1}
                step={1}
                value={form.quantidade}
                onBlur={() => setTouched((prev) => ({ ...prev, quantidade: true }))}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, quantidade: event.target.value }))
                }
                className={`tabular-value min-h-[48px] w-full rounded-inner border bg-elevated px-3.5 text-sm text-ink-primary focus:outline-none ${
                  qtdInvalid ? 'border-danger' : 'border-rest focus:border-focus'
                }`}
              />
              {qtdInvalid ? (
                <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-danger">
                  <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Informe ao menos 1 unidade.</span>
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="ent-compra"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Valor de compra (un.) *
              </label>
              <input
                id="ent-compra"
                type="text"
                inputMode="decimal"
                value={form.custo_unitario}
                onBlur={() => setTouched((prev) => ({ ...prev, custo_unitario: true }))}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, custo_unitario: event.target.value }))
                }
                placeholder="0,00"
                className={`tabular-value min-h-[48px] w-full rounded-inner border bg-elevated px-3.5 text-sm text-ink-primary focus:outline-none ${
                  custoInvalid ? 'border-danger' : 'border-rest focus:border-focus'
                }`}
              />
              {custoInvalid ? (
                <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-danger">
                  <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Informe um custo válido.</span>
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="ent-revenda"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Valor de revenda (un.)
              </label>
              <input
                id="ent-revenda"
                type="text"
                inputMode="decimal"
                value={form.valor_revenda}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, valor_revenda: event.target.value }))
                }
                placeholder="0,00"
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
            </div>
          </div>

          {/* Resumo calculado: total e lucro estimado */}
          <div className="grid grid-cols-1 gap-2 rounded-inner border border-rest bg-elevated p-3 text-xs sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-secondary">Total da compra</span>
              <span className="tabular-value font-semibold text-ink-primary">
                {formatCurrencyBRL(totalCompraPreview)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-secondary">Lucro estimado total</span>
              <span
                className={`tabular-value font-semibold ${
                  lucroUnitPreview !== null && lucroUnitPreview < 0
                    ? 'text-danger'
                    : 'text-success'
                }`}
              >
                {lucroUnitPreview !== null && qtdPreview > 0
                  ? formatCurrencyBRL(lucroUnitPreview * qtdPreview)
                  : '—'}
              </span>
            </div>
          </div>

          {/* Autocomplete de fornecedor */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="ent-fornecedor"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Fornecedor
              </label>
              <input
                id="ent-fornecedor"
                type="text"
                list="fornecedores-autocomplete"
                value={form.fornecedor_busca}
                onChange={(event) => {
                  const value = event.target.value;
                  const match = fornecedores.find(
                    (f) => f.nome.toLowerCase() === value.trim().toLowerCase()
                  );
                  setForm((prev) => ({
                    ...prev,
                    fornecedor_busca: value,
                    fornecedor_id: match?.id ?? '',
                  }));
                }}
                placeholder="Digite para buscar fornecedor..."
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
              <datalist id="fornecedores-autocomplete">
                {fornecedores
                  .filter((f) => f.ativo)
                  .map((f) => (
                    <option key={f.id} value={f.nome} />
                  ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="ent-data"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Data da entrada *
              </label>
              <input
                id="ent-data"
                type="date"
                value={form.data_entrada}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, data_entrada: event.target.value }))
                }
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="ent-forma"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Forma de pagamento
              </label>
              <select
                id="ent-forma"
                value={form.forma_pagamento}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    forma_pagamento: event.target.value as FormaPagamentoEntrada,
                  }))
                }
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
              >
                {PAYMENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ent-status"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Status financeiro
              </label>
              <select
                id="ent-status"
                value={form.status_pagamento}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    status_pagamento: event.target.value as StatusPagamentoEntrada,
                  }))
                }
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
              >
                <option value="pago">Pago</option>
                <option value="pendente">Pendente (a pagar)</option>
              </select>
            </div>

            {form.status_pagamento === 'pendente' ? (
              <div>
                <label
                  htmlFor="ent-venc"
                  className="mb-1.5 block text-xs font-semibold text-ink-primary"
                >
                  Data de vencimento
                </label>
                <input
                  id="ent-venc"
                  type="date"
                  value={form.data_vencimento}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, data_vencimento: event.target.value }))
                  }
                  className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="ent-nf"
                  className="mb-1.5 block text-xs font-semibold text-ink-primary"
                >
                  Nota fiscal (opcional)
                </label>
                <input
                  id="ent-nf"
                  type="text"
                  value={form.nota_fiscal}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, nota_fiscal: event.target.value }))
                  }
                  placeholder="Nº da NF"
                  className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
                />
              </div>
            )}
          </div>

          {formError ? (
            <BadgeStatus
              variant="danger"
              label={formError}
              className="w-full justify-start rounded-inner py-2"
            />
          ) : null}
        </form>
      </ModalContainer>

      {/* Modal Excluir Entrada com trava de segurança */}
      <ModalContainer
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        title="Excluir entrada de estoque"
        subtitle={
          deleteTarget
            ? `${produtoMap.get(deleteTarget.produto_id)?.nome ?? 'Produto'} — ${deleteTarget.quantidade} un.`
            : undefined
        }
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setDeleteTarget(null);
                setDeleteError(null);
              }}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary transition-transform hover:bg-canvas active:scale-[0.98]"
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
        <div className="space-y-3 text-sm text-ink-secondary">
          <p>
            A exclusão remove esta entrada, estorna o lançamento financeiro vinculado e
            recalcula o custo médio ponderado. Se o estoque resultante ficar negativo, o
            sistema bloqueará a operação.
          </p>
          {deleteError ? (
            <BadgeStatus
              variant="danger"
              label={deleteError}
              className="w-full justify-start rounded-inner py-2"
            />
          ) : null}
        </div>
      </ModalContainer>
    </div>
  );
}