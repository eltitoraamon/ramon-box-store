import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { BadgeStatus } from '../../components/ui';
import {
  formatCurrencyBRL,
  formatPhoneBR,
  isValidPhoneBR,
  normalizeDigits,
  parseCurrencyInput,
  triggerHaptic,
} from '../../lib/formatters';
import type { ComprovanteParcela } from '../../lib/pdf-jpeg';
import { todayIsoDate } from '../../lib/periodFilters';
import { getSupabaseClient } from '../../lib/supabase';
import type {
  Database,
  FormaPagamentoVenda,
  Json,
} from '../../types/database';
import { generateUUID } from '../../utils/uuid';
import { useAuth } from '../auth/AuthContext';

type Venda = Database['public']['Tables']['vendas']['Row'];
type VendaItem = Database['public']['Tables']['venda_itens']['Row'];
type Produto = Database['public']['Tables']['produtos']['Row'];
type Categoria = Database['public']['Tables']['categorias']['Row'];
type Cliente = Database['public']['Tables']['clientes']['Row'];

interface DraftItem {
  key: string;
  produto_id: string;
  descricao: string;
  quantidade: number;
  preco_unitario: string;
  estoque_atual: number;
  possui_garantia: boolean;
  dias_garantia: number;
}

interface VendaDraftPayload {
  itens: DraftItem[];
  clienteId: string;
  clienteBusca: string;
  dataVenda: string;
  formaPagamento: FormaPagamentoVenda;
  ajusteTipo: 'desconto' | 'acrescimo';
  ajusteModo: 'valor' | 'percentual';
  ajusteInput: string;
  numParcelas: number;
  dataPrimeiroVenc: string;
  valorPagoInput: string;
  observacaoCliente: string;
  anotacoesInternas: string;
}

export interface VendaFormModalProps {
  open: boolean;
  onClose: () => void;
  editingVenda: Venda | null;
  editingItens: VendaItem[];
  produtos: Produto[];
  categorias: Categoria[];
  clientes: Cliente[];
  onSaved: (vendaId: string, message: string) => void;
}

export const FORMA_PAGAMENTO_VENDA_LABELS: Record<FormaPagamentoVenda, string> = {
  dinheiro: 'Dinheiro',
  pix: 'PIX',
  cartao_debito: 'Cartão de débito',
  cartao_credito: 'Cartão de crédito',
  dinheiro_prazo: 'Dinheiro a prazo (fiado)',
  misto: 'Misto',
};

function addMonthsIso(baseIso: string, months: number): string {
  const [y, m, d] = baseIso.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1 + months, d || 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Modal Nova/Editar Venda:
 * - Mobile: full-screen 100dvh com env(safe-area-inset-bottom)
 * - Desktop: split em duas colunas (itens/cliente à esquerda, resumo/pagamento à direita)
 * - Rascunho automático em localStorage, validação em tempo real e botão 4 estados
 */
export function VendaFormModal({
  open,
  onClose,
  editingVenda,
  editingItens,
  produtos,
  categorias,
  clientes,
  onSaved,
}: VendaFormModalProps) {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;
  const draftKey = lojaId ? `rbs_draft_venda_${lojaId}` : null;

  const [itens, setItens] = useState<DraftItem[]>([]);
  const [produtoBusca, setProdutoBusca] = useState('');
  const [clienteId, setClienteId] = useState('');
  const [clienteBusca, setClienteBusca] = useState('');
  const [quickClientOpen, setQuickClientOpen] = useState(false);
  const [quickNome, setQuickNome] = useState('');
  const [quickTel, setQuickTel] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);

  const [dataVenda, setDataVenda] = useState(todayIsoDate());
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamentoVenda>('pix');
  const [ajusteTipo, setAjusteTipo] = useState<'desconto' | 'acrescimo'>('desconto');
  const [ajusteModo, setAjusteModo] = useState<'valor' | 'percentual'>('valor');
  const [ajusteInput, setAjusteInput] = useState('');

  const [numParcelas, setNumParcelas] = useState(1);
  const [dataPrimeiroVenc, setDataPrimeiroVenc] = useState(todayIsoDate());
  const [valorPagoInput, setValorPagoInput] = useState('');
  const [confirmarInsuficiente, setConfirmarInsuficiente] = useState(false);
  const [observacaoCliente, setObservacaoCliente] = useState('');
  const [anotacoesInternas, setAnotacoesInternas] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [hasDraft, setHasDraft] = useState(false);
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [clienteTouched, setClienteTouched] = useState(false);
  const [saveDone, setSaveDone] = useState(false);

  const categoriaMap = useMemo(
    () => new Map(categorias.map((c) => [c.id, c])),
    [categorias]
  );

  const produtoMap = useMemo(
    () => new Map(produtos.map((p) => [p.id, p])),
    [produtos]
  );

  const clearDraft = () => {
    if (draftKey) {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // ignora erro de armazenamento
      }
    }
    setHasDraft(false);
  };

  const resetEmptyForm = () => {
    setItens([]);
    setClienteId('');
    setClienteBusca('');
    setDataVenda(todayIsoDate());
    setFormaPagamento('pix');
    setAjusteTipo('desconto');
    setAjusteModo('valor');
    setAjusteInput('');
    setNumParcelas(1);
    setDataPrimeiroVenc(todayIsoDate());
    setValorPagoInput('');
    setConfirmarInsuficiente(false);
    setObservacaoCliente('');
    setAnotacoesInternas('');
    setClienteTouched(false);
    setFormError(null);
  };

  useEffect(() => {
    if (!open) {
      setDraftHydrated(false);
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setSaveDone(false);
    setClienteTouched(false);

    if (editingVenda) {
      setHasDraft(false);
      setItens(
        editingItens.map((it) => {
          const prod = produtoMap.get(it.produto_id);
          return {
            key: it.id,
            produto_id: it.produto_id,
            descricao: it.descricao_produto,
            quantidade: it.quantidade,
            preco_unitario: Number(it.preco_unitario).toLocaleString('pt-BR', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            }),
            estoque_atual: (prod?.estoque_atual ?? 0) + it.quantidade,
            possui_garantia: it.possui_garantia_congelada,
            dias_garantia: it.dias_garantia_congelados,
          };
        })
      );
      const cli = clientes.find((c) => c.id === editingVenda.cliente_id);
      setClienteId(editingVenda.cliente_id ?? '');
      setClienteBusca(cli?.nome ?? '');
      setDataVenda(editingVenda.data_venda);
      setFormaPagamento(editingVenda.forma_pagamento);

      if (editingVenda.acrescimo > 0) {
        setAjusteTipo('acrescimo');
        setAjusteModo('valor');
        setAjusteInput(
          Number(editingVenda.acrescimo).toLocaleString('pt-BR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })
        );
      } else {
        setAjusteTipo('desconto');
        setAjusteModo('valor');
        setAjusteInput(
          editingVenda.desconto > 0
            ? Number(editingVenda.desconto).toLocaleString('pt-BR', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })
            : ''
        );
      }

      const rawParcelas = Array.isArray(editingVenda.parcelas)
        ? (editingVenda.parcelas as unknown as ComprovanteParcela[])
        : [];
      setNumParcelas(Math.max(1, rawParcelas.length));
      setDataPrimeiroVenc(editingVenda.data_vencimento ?? editingVenda.data_venda);
      setValorPagoInput(
        Number(editingVenda.valor_pago ?? 0) > 0
          ? Number(editingVenda.valor_pago).toLocaleString('pt-BR', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })
          : ''
      );
      setConfirmarInsuficiente(editingVenda.possui_estoque_insuficiente);
      setObservacaoCliente(editingVenda.observacoes_cliente ?? '');
      setAnotacoesInternas(editingVenda.anotacoes_internas ?? '');
    } else {
      let restored = false;
      if (draftKey) {
        try {
          const raw = localStorage.getItem(draftKey);
          if (raw) {
            const parsed = JSON.parse(raw) as Partial<VendaDraftPayload>;
            setItens(Array.isArray(parsed.itens) ? parsed.itens : []);
            setClienteId(parsed.clienteId ?? '');
            setClienteBusca(parsed.clienteBusca ?? '');
            setDataVenda(parsed.dataVenda ?? todayIsoDate());
            setFormaPagamento(parsed.formaPagamento ?? 'pix');
            setAjusteTipo(parsed.ajusteTipo ?? 'desconto');
            setAjusteModo(parsed.ajusteModo ?? 'valor');
            setAjusteInput(parsed.ajusteInput ?? '');
            setNumParcelas(parsed.numParcelas ?? 1);
            setDataPrimeiroVenc(parsed.dataPrimeiroVenc ?? todayIsoDate());
            setValorPagoInput(parsed.valorPagoInput ?? '');
            setObservacaoCliente(parsed.observacaoCliente ?? '');
            setAnotacoesInternas(parsed.anotacoesInternas ?? '');
            setConfirmarInsuficiente(false);
            setHasDraft(true);
            restored = true;
          }
        } catch {
          // ignora rascunho corrompido
        }
      }
      if (!restored) {
        resetEmptyForm();
        setHasDraft(false);
      }
    }

    setProdutoBusca('');
    setQuickClientOpen(false);
    setQuickNome('');
    setQuickTel('');
    setQuickError(null);
    setFormError(null);
    setDraftHydrated(true);

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, editingVenda, editingItens, clientes, produtoMap, draftKey]);

  // Salva rascunho automaticamente em localStorage (apenas para Nova Venda)
  useEffect(() => {
    if (!open || !draftHydrated || editingVenda || !draftKey) return;
    const isDirty = Boolean(
      itens.length > 0 ||
        clienteId ||
        clienteBusca.trim() ||
        ajusteInput.trim() ||
        valorPagoInput.trim() ||
        observacaoCliente.trim() ||
        anotacoesInternas.trim()
    );
    if (!isDirty) return;

    const payload: VendaDraftPayload = {
      itens,
      clienteId,
      clienteBusca,
      dataVenda,
      formaPagamento,
      ajusteTipo,
      ajusteModo,
      ajusteInput,
      numParcelas,
      dataPrimeiroVenc,
      valorPagoInput,
      observacaoCliente,
      anotacoesInternas,
    };

    try {
      localStorage.setItem(draftKey, JSON.stringify(payload));
      setHasDraft(true);
    } catch {
      // ignora erro de quota
    }
  }, [
    open,
    draftHydrated,
    editingVenda,
    draftKey,
    itens,
    clienteId,
    clienteBusca,
    dataVenda,
    formaPagamento,
    ajusteTipo,
    ajusteModo,
    ajusteInput,
    numParcelas,
    dataPrimeiroVenc,
    valorPagoInput,
    observacaoCliente,
    anotacoesInternas,
  ]);

  // Cálculos em tempo real
  const subtotal = useMemo(() => {
    return itens.reduce((acc, item) => {
      const unit = parseCurrencyInput(item.preco_unitario);
      if (Number.isNaN(unit)) return acc;
      return acc + Math.round(unit * item.quantidade * 100) / 100;
    }, 0);
  }, [itens]);

  const rawAjuste = ajusteInput.trim() ? parseCurrencyInput(ajusteInput) : 0;
  const ajusteValor =
    !Number.isNaN(rawAjuste) && rawAjuste > 0
      ? ajusteModo === 'percentual'
        ? Math.round(subtotal * (rawAjuste / 100) * 100) / 100
        : rawAjuste
      : 0;

  const desconto = ajusteTipo === 'desconto' ? Math.min(subtotal, ajusteValor) : 0;
  const acrescimo = ajusteTipo === 'acrescimo' ? ajusteValor : 0;
  const valorTotal = Math.max(0, Math.round((subtotal - desconto + acrescimo) * 100) / 100);

  const valorPagoCalculado = useMemo(() => {
    if (valorPagoInput.trim()) {
      const parsed = parseCurrencyInput(valorPagoInput);
      if (!Number.isNaN(parsed)) return Math.min(valorTotal, parsed);
    }
    return formaPagamento === 'dinheiro_prazo' ? 0 : valorTotal;
  }, [valorPagoInput, formaPagamento, valorTotal]);

  const saldoRestante = Math.max(0, Math.round((valorTotal - valorPagoCalculado) * 100) / 100);

  const parcelasPreview = useMemo<ComprovanteParcela[]>(() => {
    if (numParcelas <= 1 || valorTotal <= 0) return [];
    const base = Math.floor((valorTotal / numParcelas) * 100) / 100;
    const resto = Math.round((valorTotal - base * numParcelas) * 100) / 100;
    return Array.from({ length: numParcelas }).map((_, idx) => ({
      numero: idx + 1,
      valor: idx === 0 ? Math.round((base + resto) * 100) / 100 : base,
      vencimento: addMonthsIso(dataPrimeiroVenc || dataVenda, idx),
      pago: formaPagamento !== 'dinheiro_prazo' && idx === 0 && valorPagoCalculado >= base,
    }));
  }, [numParcelas, valorTotal, dataPrimeiroVenc, dataVenda, formaPagamento, valorPagoCalculado]);

  const itensComEstoqueInsuficiente = useMemo(
    () => itens.filter((item) => item.quantidade > item.estoque_atual),
    [itens]
  );

  const clienteObrigatorioInvalido =
    clienteTouched && formaPagamento === 'dinheiro_prazo' && !clienteId;

  // Autocomplete de produto (nome + categoria + preço)
  const sugestoesProduto = useMemo(() => {
    const term = produtoBusca.trim().toLowerCase();
    return produtos
      .filter((p) => {
        if (!p.ativo) return false;
        if (!term) return true;
        const cat = categoriaMap.get(p.categoria_id)?.nome.toLowerCase() ?? '';
        return p.nome.toLowerCase().includes(term) || cat.includes(term);
      })
      .slice(0, 8);
  }, [produtos, produtoBusca, categoriaMap]);

  const addProdutoItem = (prod: Produto) => {
    triggerHaptic(10);
    setItens((prev) => {
      const existing = prev.find((i) => i.produto_id === prod.id);
      if (existing) {
        return prev.map((i) =>
          i.produto_id === prod.id ? { ...i, quantidade: i.quantidade + 1 } : i
        );
      }
      return [
        ...prev,
        {
          key: generateUUID(),
          produto_id: prod.id,
          descricao: prod.nome,
          quantidade: 1,
          preco_unitario: Number(prod.preco_venda).toLocaleString('pt-BR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
          estoque_atual: prod.estoque_atual,
          possui_garantia: prod.possui_garantia,
          dias_garantia: prod.dias_garantia,
        },
      ];
    });
    setProdutoBusca('');
  };

  const quickClientMutation = useMutation({
    mutationFn: async () => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('clientes')
        .insert({
          loja_id: lojaId,
          nome: quickNome.trim(),
          telefone: quickTel.trim(),
        })
        .select('id, nome')
        .single();
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: async (created) => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey: ['clientes', lojaId] });
      setClienteId(created.id);
      setClienteBusca(created.nome);
      setQuickClientOpen(false);
      setQuickNome('');
      setQuickTel('');
      setQuickError(null);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : '';
      setQuickError(
        msg.toLowerCase().includes('duplicate')
          ? 'Cliente já cadastrado com esse nome e telefone.'
          : 'Não foi possível cadastrar o cliente.'
      );
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();

      const pItens: Json = itens.map((item) => ({
        produto_id: item.produto_id,
        quantidade: item.quantidade,
        preco_unitario: parseCurrencyInput(item.preco_unitario),
      }));

      const commonArgs = {
        p_itens: pItens,
        p_cliente_id: clienteId || null,
        p_forma_pagamento: formaPagamento,
        p_data_venda: dataVenda,
        p_desconto: desconto,
        p_data_vencimento:
          formaPagamento === 'dinheiro_prazo' || numParcelas > 1
            ? dataPrimeiroVenc || dataVenda
            : null,
        p_data_pagamento: formaPagamento === 'dinheiro_prazo' ? null : dataVenda,
        p_confirmar_estoque_insuficiente: confirmarInsuficiente,
        p_observacoes_cliente: observacaoCliente.trim() || null,
        p_anotacoes_internas: anotacoesInternas.trim() || null,
      };

      const rpcRes = editingVenda
        ? await supabase.rpc('editar_venda', { p_venda_id: editingVenda.id, ...commonArgs })
        : await supabase.rpc('registrar_venda', commonArgs);

      if (rpcRes.error) {
        throw new Error(rpcRes.error.message);
      }

      const vendaId =
        editingVenda?.id ??
        (rpcRes.data && typeof rpcRes.data === 'object' && 'venda_id' in rpcRes.data
          ? String((rpcRes.data as { venda_id: unknown }).venda_id)
          : '');

      if (vendaId) {
        await supabase
          .from('vendas')
          .update({
            acrescimo,
            valor_total: valorTotal,
            valor_pago: valorPagoCalculado,
            parcelas: parcelasPreview as unknown as Json,
          })
          .eq('id', vendaId)
          .eq('loja_id', lojaId);

        if (acrescimo > 0) {
          await supabase
            .from('lancamentos_financeiros')
            .update({ valor: valorTotal })
            .eq('venda_id', vendaId)
            .eq('origem', 'venda')
            .eq('loja_id', lojaId);
        }
      }

      return { vendaId, codigo: editingVenda?.codigo ?? '' };
    },
    onSuccess: async ({ vendaId }) => {
      triggerHaptic(15);
      clearDraft();
      setSaveDone(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['vendas', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['venda_itens', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['venda_itens_saidas', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['produtos', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['clientes', lojaId] }),
      ]);
      onSaved(
        vendaId,
        editingVenda
          ? 'Venda atualizada e estoque/financeiro sincronizados.'
          : 'Venda registrada com sucesso!'
      );
      window.setTimeout(() => {
        setSaveDone(false);
        onClose();
      }, 350);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('insuficiente')) {
        setFormError(
          'Estoque insuficiente detectado. Marque a confirmação abaixo para continuar.'
        );
      } else if (msg.toLowerCase().includes('prazo')) {
        setFormError('Vendas em dinheiro a prazo exigem um cliente vinculado.');
      } else {
        setFormError('Não foi possível salvar a venda. Verifique os dados e sua conexão.');
      }
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setClienteTouched(true);

    if (itens.length === 0) {
      setFormError('Adicione pelo menos um item à venda.');
      return;
    }

    if (itens.some((i) => Number.isNaN(parseCurrencyInput(i.preco_unitario)))) {
      setFormError('Verifique os preços unitários informados.');
      return;
    }

    if (formaPagamento === 'dinheiro_prazo' && !clienteId) {
      setFormError('Vendas em dinheiro a prazo exigem um cliente selecionado.');
      return;
    }

    if (itensComEstoqueInsuficiente.length > 0 && !confirmarInsuficiente) {
      setFormError(
        'Há item com estoque insuficiente. Confirme a caixa de alerta para prosseguir.'
      );
      return;
    }

    saveMutation.mutate();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-canvas text-ink-primary sm:items-center sm:justify-center sm:bg-ink-primary/45 sm:p-4 sm:backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={editingVenda ? 'Editar venda' : 'Nova venda'}
    >
      <div className="flex h-[100dvh] w-full flex-col bg-surface sm:h-[92dvh] sm:max-w-5xl sm:overflow-hidden sm:rounded-outer sm:border sm:border-rest sm:shadow-2xl">
        {/* Header */}
        <header
          className="flex shrink-0 items-center justify-between gap-3 border-b border-rest bg-elevated px-4 py-3 sm:px-6"
          style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top, 0px))' }}
        >
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-ink-primary">
              {editingVenda ? `Editar venda ${editingVenda.codigo}` : 'Nova Venda'}
            </h2>
            <p className="text-xs text-ink-secondary">
              Selecione os produtos, ajuste o pagamento e gere o comprovante
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-inner-compact border border-rest bg-surface text-ink-secondary transition-transform hover:bg-brand-soft active:scale-95"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </header>

        {/* Body split desktop / stack mobile */}
        <form
          id="venda-form"
          onSubmit={handleSubmit}
          noValidate
          className="grid flex-1 grid-cols-1 gap-6 overflow-y-auto p-4 lg:grid-cols-12 lg:p-6"
        >
          {/* Coluna esquerda: Produtos + Cliente */}
          <div className="space-y-5 lg:col-span-7">
            {hasDraft && !editingVenda ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-inner border border-rest bg-brand-soft/60 px-3 py-2 text-xs text-ink-secondary">
                <span>Rascunho salvo automaticamente</span>
                <button
                  type="button"
                  onClick={() => {
                    clearDraft();
                    resetEmptyForm();
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-brand-hover hover:underline"
                >
                  <RotateCcw aria-hidden="true" className="h-3 w-3" />
                  <span>Descartar rascunho</span>
                </button>
              </div>
            ) : null}

            {/* Autocomplete Produto */}
            <div className="rounded-inner border border-rest bg-elevated p-3.5">
              <label
                htmlFor="venda-produto-busca"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Adicionar produto (nome, categoria e preço)
              </label>
              <input
                id="venda-produto-busca"
                type="search"
                value={produtoBusca}
                onChange={(event) => setProdutoBusca(event.target.value)}
                placeholder="Digite para buscar produto..."
                className="min-h-[48px] w-full rounded-inner border border-rest bg-surface px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />

              {produtoBusca.trim() ? (
                <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-inner-compact border border-rest bg-surface p-1.5">
                  {sugestoesProduto.length === 0 ? (
                    <p className="px-2 py-2 text-xs text-ink-secondary">
                      Nenhum produto encontrado.
                    </p>
                  ) : (
                    sugestoesProduto.map((prod) => (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => addProdutoItem(prod)}
                        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-inner-compact px-3 py-1.5 text-left text-xs transition-colors hover:bg-brand-soft"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink-primary">
                            {prod.nome}
                          </p>
                          <p className="truncate text-[11px] text-ink-secondary">
                            {categoriaMap.get(prod.categoria_id)?.nome ?? 'Sem categoria'} • Est.:{' '}
                            <span className="tabular-value">{prod.estoque_atual}</span>
                          </p>
                        </div>
                        <span className="tabular-value shrink-0 font-bold text-brand-hover">
                          {formatCurrencyBRL(prod.preco_venda)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              ) : null}
            </div>

            {/* Itens selecionados */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Itens da venda ({itens.length})
              </h3>
              {itens.length === 0 ? (
                <div className="rounded-inner border border-dashed border-rest bg-elevated px-4 py-6 text-center text-xs text-ink-secondary">
                  Busque e selecione um ou mais produtos acima.
                </div>
              ) : (
                itens.map((item) => {
                  const unit = parseCurrencyInput(item.preco_unitario);
                  const totalLinha = Number.isNaN(unit) ? 0 : unit * item.quantidade;
                  const insuficiente = item.quantidade > item.estoque_atual;
                  const precoInvalido = Number.isNaN(unit) || unit < 0;

                  return (
                    <div
                      key={item.key}
                      className="rounded-inner border border-rest bg-surface p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink-primary">
                            {item.descricao}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {item.possui_garantia ? (
                              <BadgeStatus
                                variant="success"
                                label={`Garantia ${item.dias_garantia}d`}
                              />
                            ) : null}
                            {insuficiente ? (
                              <BadgeStatus
                                variant="danger"
                                label={`Estoque insuf. (disp.: ${item.estoque_atual})`}
                              />
                            ) : null}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setItens((prev) => prev.filter((i) => i.key !== item.key))
                          }
                          aria-label={`Remover ${item.descricao}`}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-inner-compact border border-rest text-danger transition-transform hover:bg-danger-soft active:scale-95"
                        >
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setItens((prev) =>
                                prev.map((i) =>
                                  i.key === item.key
                                    ? { ...i, quantidade: Math.max(1, i.quantidade - 1) }
                                    : i
                                )
                              )
                            }
                            aria-label="Diminuir quantidade"
                            className="flex h-11 w-11 items-center justify-center rounded-inner-compact border border-rest bg-elevated transition-transform active:scale-95"
                          >
                            <Minus aria-hidden="true" className="h-4 w-4" />
                          </button>
                          <span className="tabular-value min-w-[2.5rem] text-center text-sm font-bold">
                            {item.quantidade}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setItens((prev) =>
                                prev.map((i) =>
                                  i.key === item.key
                                    ? { ...i, quantidade: i.quantidade + 1 }
                                    : i
                                )
                              )
                            }
                            aria-label="Aumentar quantidade"
                            className="flex h-11 w-11 items-center justify-center rounded-inner-compact border border-rest bg-elevated transition-transform active:scale-95"
                          >
                            <Plus aria-hidden="true" className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Preço unitário de ${item.descricao}`}
                            value={item.preco_unitario}
                            onChange={(event) =>
                              setItens((prev) =>
                                prev.map((i) =>
                                  i.key === item.key
                                    ? { ...i, preco_unitario: event.target.value }
                                    : i
                                )
                              )
                            }
                            className={`tabular-value min-h-[44px] w-24 rounded-inner-compact border bg-elevated px-2.5 text-right text-xs font-semibold focus:outline-none ${
                              precoInvalido
                                ? 'border-danger'
                                : 'border-rest focus:border-focus'
                            }`}
                          />
                          <span className="tabular-value min-w-[5rem] text-right text-sm font-bold text-ink-primary">
                            {formatCurrencyBRL(totalLinha)}
                          </span>
                        </div>
                      </div>
                      {precoInvalido ? (
                        <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-danger">
                          <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
                          <span>Preço unitário inválido.</span>
                        </p>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>

            {itensComEstoqueInsuficiente.length > 0 ? (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-inner border border-rest bg-danger-soft p-3 text-xs text-ink-primary">
                <input
                  type="checkbox"
                  checked={confirmarInsuficiente}
                  onChange={(event) => setConfirmarInsuficiente(event.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-danger"
                />
                <span>
                  <strong className="inline-flex items-center gap-1 text-danger">
                    <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
                    Estoque insuficiente:
                  </strong>{' '}
                  confirmo registrar a venda mesmo assim. Os produtos ficarão sinalizados
                  para acerto de entrada.
                </span>
              </label>
            ) : null}

            {/* Cliente autocomplete + atalho de cadastro rápido */}
            <div className="space-y-2.5 rounded-inner border border-rest bg-elevated p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="venda-cliente"
                  className="text-xs font-semibold text-ink-primary"
                >
                  Cliente {formaPagamento === 'dinheiro_prazo' ? '* (obrigatório)' : '(opcional)'}
                </label>
                <button
                  type="button"
                  onClick={() => setQuickClientOpen((prev) => !prev)}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-inner-compact border border-rest bg-brand-soft px-3 text-xs font-semibold text-brand-hover transition-transform active:scale-[0.98]"
                >
                  <UserPlus aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Cadastro rápido</span>
                </button>
              </div>

              <input
                id="venda-cliente"
                type="text"
                list="clientes-venda-list"
                value={clienteBusca}
                onBlur={() => setClienteTouched(true)}
                onChange={(event) => {
                  const val = event.target.value;
                  setClienteBusca(val);
                  const found = clientes.find(
                    (c) => c.nome.toLowerCase() === val.trim().toLowerCase()
                  );
                  setClienteId(found?.id ?? '');
                }}
                placeholder="Digite o nome do cliente..."
                className={`min-h-[48px] w-full rounded-inner border bg-surface px-3.5 text-sm text-ink-primary focus:outline-none ${
                  clienteObrigatorioInvalido
                    ? 'border-danger'
                    : 'border-rest focus:border-focus'
                }`}
              />
              {clienteObrigatorioInvalido ? (
                <p className="flex items-center gap-1 text-[11px] font-medium text-danger">
                  <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Selecione ou cadastre um cliente para venda a prazo.</span>
                </p>
              ) : null}

              <datalist id="clientes-venda-list">
                {clientes
                  .filter((c) => !c.anonimizado && !c.arquivado)
                  .map((c) => (
                    <option key={c.id} value={c.nome} />
                  ))}
              </datalist>

              {quickClientOpen ? (
                <div className="space-y-2 rounded-inner-compact border border-rest bg-surface p-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={quickNome}
                      onChange={(e) => setQuickNome(e.target.value)}
                      placeholder="Nome *"
                      className="min-h-[44px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs focus:border-focus focus:outline-none"
                    />
                    <input
                      type="tel"
                      value={quickTel}
                      onChange={(e) => setQuickTel(formatPhoneBR(e.target.value))}
                      placeholder="Telefone *"
                      className="tabular-value min-h-[44px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs focus:border-focus focus:outline-none"
                    />
                  </div>
                  {quickError ? <BadgeStatus variant="danger" label={quickError} /> : null}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={quickClientMutation.isPending}
                      onClick={() => {
                        setQuickError(null);
                        if (
                          quickNome.trim().length < 2 ||
                          !normalizeDigits(quickTel) ||
                          !isValidPhoneBR(quickTel)
                        ) {
                          setQuickError('Informe nome e telefone válidos.');
                          return;
                        }
                        quickClientMutation.mutate();
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact bg-brand px-3.5 text-xs font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98] disabled:opacity-60"
                    >
                      {quickClientMutation.isPending ? (
                        <>
                          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                          <span>Salvando...</span>
                        </>
                      ) : (
                        <span>Salvar e selecionar</span>
                      )}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {/* Coluna direita: Resumo, pagamento, parcelas e observações */}
          <div className="space-y-5 lg:col-span-5">
            <div className="space-y-3 rounded-inner border border-rest bg-elevated p-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="venda-data" className="mb-1 block text-xs font-semibold">
                    Data da venda
                  </label>
                  <input
                    id="venda-data"
                    type="date"
                    value={dataVenda}
                    onChange={(e) => setDataVenda(e.target.value)}
                    className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-2.5 text-xs focus:border-focus focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="venda-forma" className="mb-1 block text-xs font-semibold">
                    Pagamento
                  </label>
                  <select
                    id="venda-forma"
                    value={formaPagamento}
                    onChange={(e) => setFormaPagamento(e.target.value as FormaPagamentoVenda)}
                    className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-2 text-xs focus:border-focus focus:outline-none"
                  >
                    {Object.entries(FORMA_PAGAMENTO_VENDA_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Desconto ou acréscimo em R$ ou % */}
              <div className="grid grid-cols-3 gap-2">
                <select
                  aria-label="Tipo de ajuste"
                  value={ajusteTipo}
                  onChange={(e) => setAjusteTipo(e.target.value as 'desconto' | 'acrescimo')}
                  className="min-h-[44px] rounded-inner-compact border border-rest bg-surface px-2 text-xs focus:border-focus focus:outline-none"
                >
                  <option value="desconto">Desconto</option>
                  <option value="acrescimo">Acréscimo</option>
                </select>
                <select
                  aria-label="Unidade do ajuste"
                  value={ajusteModo}
                  onChange={(e) => setAjusteModo(e.target.value as 'valor' | 'percentual')}
                  className="min-h-[44px] rounded-inner-compact border border-rest bg-surface px-2 text-xs focus:border-focus focus:outline-none"
                >
                  <option value="valor">R$</option>
                  <option value="percentual">%</option>
                </select>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Valor do ajuste"
                  value={ajusteInput}
                  onChange={(e) => setAjusteInput(e.target.value)}
                  placeholder="0,00"
                  className="tabular-value min-h-[44px] rounded-inner-compact border border-rest bg-surface px-2.5 text-right text-xs focus:border-focus focus:outline-none"
                />
              </div>

              {/* Parcelas / pago */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="venda-parcelas" className="mb-1 block text-xs font-semibold">
                    Parcelas
                  </label>
                  <input
                    id="venda-parcelas"
                    type="number"
                    min={1}
                    max={24}
                    value={numParcelas}
                    onChange={(e) =>
                      setNumParcelas(Math.min(24, Math.max(1, Number(e.target.value) || 1)))
                    }
                    className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-xs focus:border-focus focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="venda-pago" className="mb-1 block text-xs font-semibold">
                    Valor pago (R$)
                  </label>
                  <input
                    id="venda-pago"
                    type="text"
                    inputMode="decimal"
                    value={valorPagoInput}
                    onChange={(e) => setValorPagoInput(e.target.value)}
                    placeholder={
                      formaPagamento === 'dinheiro_prazo'
                        ? '0,00'
                        : valorTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })
                    }
                    className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-right text-xs focus:border-focus focus:outline-none"
                  />
                </div>
              </div>

              {formaPagamento === 'dinheiro_prazo' || numParcelas > 1 ? (
                <div>
                  <label htmlFor="venda-venc" className="mb-1 block text-xs font-semibold">
                    1º vencimento
                  </label>
                  <input
                    id="venda-venc"
                    type="date"
                    value={dataPrimeiroVenc}
                    onChange={(e) => setDataPrimeiroVenc(e.target.value)}
                    className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-xs focus:border-focus focus:outline-none"
                  />
                </div>
              ) : null}

              {/* Resumo financeiro */}
              <div className="space-y-1.5 border-t border-rest pt-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-ink-secondary">Subtotal</span>
                  <span className="tabular-value font-semibold">
                    {formatCurrencyBRL(subtotal)}
                  </span>
                </div>
                {desconto > 0 ? (
                  <div className="flex justify-between text-success">
                    <span>Desconto</span>
                    <span className="tabular-value font-semibold">
                      − {formatCurrencyBRL(desconto)}
                    </span>
                  </div>
                ) : null}
                {acrescimo > 0 ? (
                  <div className="flex justify-between text-brand-hover">
                    <span>Acréscimo</span>
                    <span className="tabular-value font-semibold">
                      + {formatCurrencyBRL(acrescimo)}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between pt-1 text-base font-bold text-ink-primary">
                  <span>Total</span>
                  <span className="tabular-value">{formatCurrencyBRL(valorTotal)}</span>
                </div>
                {saldoRestante > 0 ? (
                  <div className="flex justify-between text-danger">
                    <span>Saldo pendente</span>
                    <span className="tabular-value font-semibold">
                      {formatCurrencyBRL(saldoRestante)}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Observações públicas vs anotações internas */}
            <div className="space-y-3 rounded-inner border border-rest bg-elevated p-3.5">
              <div>
                <label htmlFor="venda-obs-cli" className="mb-1 block text-xs font-semibold">
                  Observação para o cliente (sai no comprovante)
                </label>
                <textarea
                  id="venda-obs-cli"
                  rows={2}
                  value={observacaoCliente}
                  onChange={(e) => setObservacaoCliente(e.target.value)}
                  placeholder="Ex.: Retirar nota fiscal ou orientação de uso..."
                  className="w-full rounded-inner-compact border border-rest bg-surface p-2.5 text-xs focus:border-focus focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="venda-obs-int" className="text-xs font-semibold">
                    Anotações internas
                  </label>
                  <BadgeStatus variant="warning" label="Privado — fora do comprovante" />
                </div>
                <textarea
                  id="venda-obs-int"
                  rows={2}
                  value={anotacoesInternas}
                  onChange={(e) => setAnotacoesInternas(e.target.value)}
                  placeholder="Uso exclusivo interno da loja..."
                  className="w-full rounded-inner-compact border border-rest bg-surface p-2.5 text-xs focus:border-focus focus:outline-none"
                />
              </div>
            </div>

            {formError ? (
              <div role="alert">
                <BadgeStatus
                  variant="danger"
                  label={formError}
                  className="w-full justify-start rounded-inner py-2"
                />
              </div>
            ) : null}
          </div>
        </form>

        {/* Footer */}
        <footer
          className="flex shrink-0 flex-col-reverse gap-2 border-t border-rest bg-elevated px-4 pt-3 sm:flex-row sm:justify-end sm:px-6"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary transition-transform hover:bg-canvas active:scale-[0.98]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="venda-form"
            disabled={saveMutation.isPending || saveDone}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner px-6 text-sm font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-70 ${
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
              <span>{editingVenda ? 'Salvar edição' : 'Finalizar venda'}</span>
            )}
          </button>
        </footer>
      </div>
    </div>
  );
}