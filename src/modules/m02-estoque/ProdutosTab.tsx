import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Camera,
  CheckCircle2,
  Edit3,
  History,
  Loader2,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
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
  calcularEstoqueMinimoPorEstrelas,
  classificarNivelEstoque,
  getCategoryIcon,
} from '../../lib/categoryIcons';
import {
  formatCurrencyBRL,
  parseCurrencyInput,
  triggerHaptic,
} from '../../lib/formatters';
import { getSupabaseClient } from '../../lib/supabase';
import type { Database } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { BarcodeScannerModal } from './BarcodeScannerModal';

type Produto = Database['public']['Tables']['produtos']['Row'];
type Categoria = Database['public']['Tables']['categorias']['Row'];
type Fornecedor = Database['public']['Tables']['fornecedores']['Row'];

type SortOption =
  | 'alfabetica'
  | 'mais_vendidos'
  | 'menos_vendidos'
  | 'estoque_baixo'
  | 'menor_preco'
  | 'maior_preco'
  | 'mais_antigo'
  | 'mais_recente';

type PagamentoEntrada = 'dinheiro' | 'pix' | 'cartao_debito' | 'cartao_credito' | 'a_prazo';

const SORT_OPTIONS: Array<{ value: SortOption; label: string }> = [
  { value: 'alfabetica', label: 'Alfabética (A–Z)' },
  { value: 'mais_vendidos', label: 'Mais vendidos' },
  { value: 'menos_vendidos', label: 'Menos vendidos' },
  { value: 'estoque_baixo', label: 'Estoque baixo' },
  { value: 'menor_preco', label: 'Menor preço' },
  { value: 'maior_preco', label: 'Maior preço' },
  { value: 'mais_antigo', label: 'Mais antigo' },
  { value: 'mais_recente', label: 'Mais recente' },
];

const PAGAMENTO_OPTIONS: Array<{ value: PagamentoEntrada; label: string }> = [
  { value: 'dinheiro', label: 'À vista (Dinheiro)' },
  { value: 'pix', label: 'Pix' },
  { value: 'cartao_debito', label: 'Cartão de débito' },
  { value: 'cartao_credito', label: 'Cartão de crédito' },
  { value: 'a_prazo', label: 'À prazo' },
];

interface ProdutoFormState {
  nome: string;
  codigo_barras: string;
  categoria_pai_id: string;
  subcategoria_id: string;
  estrelas: number;
  estoque_inicial: string;
  preco_custo: string;
  preco_venda: string;
  fornecedor_id: string;
  forma_pagamento: PagamentoEntrada;
  data_vencimento: string;
  possui_garantia: boolean;
  dias_garantia: string;
  descricao: string;
}

interface QuickEntradaState {
  quantidade: string;
  custo_unitario: string;
  fornecedor_id: string;
  data_entrada: string;
  forma_pagamento: PagamentoEntrada;
  data_vencimento: string;
}

function getTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const EMPTY_FORM: ProdutoFormState = {
  nome: '',
  codigo_barras: '',
  categoria_pai_id: '',
  subcategoria_id: '',
  estrelas: 2,
  estoque_inicial: '0',
  preco_custo: '',
  preco_venda: '',
  fornecedor_id: '',
  forma_pagamento: 'dinheiro',
  data_vencimento: '',
  possui_garantia: false,
  dias_garantia: '90',
  descricao: '',
};

const MONTH_LABELS = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

export function ProdutosTab() {
  const { perfil, user } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('alfabetica');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [selectedCategoriaId, setSelectedCategoriaId] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [editing, setEditing] = useState<Produto | null>(null);
  const [form, setForm] = useState<ProdutoFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const markTouched = (field: string) =>
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

  const fieldErrors = useMemo(() => {
    const precoVenda = parseCurrencyInput(form.preco_venda);
    const precoCusto = form.preco_custo.trim() ? parseCurrencyInput(form.preco_custo) : 0;
    const estInicial = Number.parseInt(form.estoque_inicial, 10);
    const diasG = Number.parseInt(form.dias_garantia, 10);
    return {
      nome:
        form.nome.trim().length < 2
          ? 'Informe o nome do produto (mín. 2 caracteres).'
          : null,
      categoria:
        !form.subcategoria_id && !form.categoria_pai_id
          ? 'Selecione uma categoria.'
          : null,
      preco_venda:
        !form.preco_venda.trim() || Number.isNaN(precoVenda) || precoVenda < 0
          ? 'Informe um preço de venda válido.'
          : null,
      preco_custo:
        form.preco_custo.trim() && (Number.isNaN(precoCusto) || precoCusto < 0)
          ? 'Informe um custo válido.'
          : null,
      estoque_inicial:
        Number.isNaN(estInicial) || estInicial < 0
          ? 'Informe um estoque inicial ≥ 0.'
          : null,
      dias_garantia:
        form.possui_garantia && (!Number.isInteger(diasG) || diasG <= 0)
          ? 'Informe dias de garantia > 0.'
          : null,
    };
  }, [form]);

  // Criacao inline de categoria / subcategoria sem sair do Novo Produto
  const [inlineCatMode, setInlineCatMode] = useState<'none' | 'pai' | 'sub'>('none');
  const [inlineCatNome, setInlineCatNome] = useState('');
  const [inlineCatError, setInlineCatError] = useState<string | null>(null);

  // Modal rapido de inserir novas unidades (+ ao lado do produto)
  const [entradaProduto, setEntradaProduto] = useState<Produto | null>(null);
  const [entradaForm, setEntradaForm] = useState<QuickEntradaState>({
    quantidade: '1',
    custo_unitario: '',
    fornecedor_id: '',
    data_entrada: getTodayISO(),
    forma_pagamento: 'dinheiro',
    data_vencimento: '',
  });
  const [entradaError, setEntradaError] = useState<string | null>(null);
  const [entradaTouched, setEntradaTouched] = useState<Record<string, boolean>>({});
  const markEntradaTouched = (field: string) =>
    setEntradaTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

  // Modal historico de compras e vendas do produto
  const [historicoProduto, setHistoricoProduto] = useState<Produto | null>(null);

  // Modal de exclusão segura de produto (trava de 5s ou inativação se houver vínculo)
  const [deleteTarget, setDeleteTarget] = useState<Produto | null>(null);
  const [deleteLinks, setDeleteLinks] = useState<{
    vendas: number;
    entradas: number;
  } | null>(null);
  const [checkingDeleteLinks, setCheckingDeleteLinks] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'danger';
    message: string;
  } | null>(null);

  const produtosKey = ['produtos', lojaId];

  const { data: categorias = [] } = useQuery<Categoria[]>({
    queryKey: ['categorias', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('categorias')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('nome', { ascending: true });
      if (error) throw new Error('Erro ao carregar categorias');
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
        .eq('ativo', true)
        .order('nome', { ascending: true });
      if (error) return [];
      return data ?? [];
    },
  });

  const {
    data: produtos = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<Produto[]>({
    queryKey: produtosKey,
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('produtos')
        .select('*')
        .eq('loja_id', lojaId as string)
        .eq('ativo', true)
        .order('nome', { ascending: true });
      if (error) throw new Error('Erro ao carregar produtos');
      return data ?? [];
    },
  });

  const { data: saidasData = [] } = useQuery({
    queryKey: ['venda_itens_saidas', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('venda_itens')
        .select('produto_id, quantidade, preco_unitario, created_at')
        .eq('loja_id', lojaId as string);
      if (error) return [];
      return data ?? [];
    },
  });

  const { data: historicoEntradas = [], isLoading: loadingHistEntradas } = useQuery({
    queryKey: ['produto_hist_entradas', historicoProduto?.id],
    enabled: Boolean(historicoProduto && lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('entradas_estoque')
        .select('id, quantidade, custo_unitario, valor_total, data_entrada, forma_pagamento, status_pagamento')
        .eq('loja_id', lojaId as string)
        .eq('produto_id', historicoProduto!.id)
        .order('data_entrada', { ascending: false })
        .limit(50);
      if (error) return [];
      return data ?? [];
    },
  });

  const { data: historicoVendas = [], isLoading: loadingHistVendas } = useQuery({
    queryKey: ['produto_hist_vendas', historicoProduto?.id],
    enabled: Boolean(historicoProduto && lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('venda_itens')
        .select('id, quantidade, preco_unitario, valor_total, created_at')
        .eq('loja_id', lojaId as string)
        .eq('produto_id', historicoProduto!.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) return [];
      return data ?? [];
    },
  });

  const categoriaMap = useMemo(() => {
    const map = new Map<string, Categoria>();
    categorias.forEach((c) => map.set(c.id, c));
    return map;
  }, [categorias]);

  const rootCategorias = useMemo(
    () =>
      categorias
        .filter((c) => !c.parent_id)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [categorias]
  );

  const subCategoriasDoPai = useMemo(
    () =>
      categorias
        .filter((c) => c.parent_id === form.categoria_pai_id)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [categorias, form.categoria_pai_id]
  );

  // Deteccao de nome duplicado em tempo real (Formulario que avisa na hora)
  const produtoDuplicado = useMemo(() => {
    const norm = normalizeSearch(form.nome);
    if (norm.length < 2) return null;
    return (
      produtos.find(
        (p) =>
          normalizeSearch(p.nome) === norm &&
          (!editing || p.id !== editing.id)
      ) ?? null
    );
  }, [form.nome, produtos, editing]);

  // Lucro estimado no formulario Novo Produto
  const lucroEstimado = useMemo(() => {
    const venda = parseCurrencyInput(form.preco_venda);
    const custo = parseCurrencyInput(form.preco_custo);
    if (Number.isNaN(venda) || Number.isNaN(custo) || venda <= 0 || custo <= 0) {
      return null;
    }
    const valor = venda - custo;
    const pct = (valor / venda) * 100;
    return { valor, pct };
  }, [form.preco_venda, form.preco_custo]);

  const vendasPorProduto = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of saidasData) {
      map.set(item.produto_id, (map.get(item.produto_id) ?? 0) + item.quantidade);
    }
    return map;
  }, [saidasData]);

  const monthlyOutflows = useMemo(() => {
    const now = new Date();
    const buckets: Array<{ key: string; label: string; total: number }> = [];
    for (let offset = 5; offset >= 0; offset -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      buckets.push({
        key,
        label: MONTH_LABELS[d.getMonth()],
        total: 0,
      });
    }
    const bucketMap = new Map(buckets.map((b) => [b.key, b]));
    for (const item of saidasData) {
      const key = item.created_at.slice(0, 7);
      const bucket = bucketMap.get(key);
      if (bucket) bucket.total += item.quantidade;
    }
    return buckets;
  }, [saidasData]);

  const maxOutflow = Math.max(1, ...monthlyOutflows.map((m) => m.total));

  const lowStockSummary = useMemo(() => {
    let criticos = 0;
    let alertas = 0;
    for (const prod of produtos) {
      if (!prod.ativo) continue;
      const nivel = classificarNivelEstoque(prod.estoque_atual, prod.estrelas);
      if (nivel === 'critico') criticos += 1;
      if (nivel === 'alerta') alertas += 1;
    }
    return { criticos, alertas, total: criticos + alertas };
  }, [produtos]);

  const filteredAndSorted = useMemo(() => {
    const term = normalizeSearch(search);
    const list = produtos.filter((prod) => {
      if (onlyLowStock) {
        const nivel = classificarNivelEstoque(prod.estoque_atual, prod.estrelas);
        if (nivel !== 'critico' && nivel !== 'alerta') return false;
      }

      if (selectedCategoriaId) {
        const cat = categoriaMap.get(prod.categoria_id);
        const matchDireto = prod.categoria_id === selectedCategoriaId;
        const matchPai = cat?.parent_id === selectedCategoriaId;
        if (!matchDireto && !matchPai) return false;
      }

      if (!term) return true;
      const cat = categoriaMap.get(prod.categoria_id);
      const parentCat = cat?.parent_id ? categoriaMap.get(cat.parent_id) : null;
      return (
        normalizeSearch(prod.nome).includes(term) ||
        normalizeSearch(prod.codigo_barras ?? '').includes(term) ||
        normalizeSearch(cat?.nome ?? '').includes(term) ||
        normalizeSearch(parentCat?.nome ?? '').includes(term)
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'alfabetica':
          return a.nome.localeCompare(b.nome, 'pt-BR');
        case 'mais_vendidos':
          return (vendasPorProduto.get(b.id) ?? 0) - (vendasPorProduto.get(a.id) ?? 0);
        case 'menos_vendidos':
          return (vendasPorProduto.get(a.id) ?? 0) - (vendasPorProduto.get(b.id) ?? 0);
        case 'estoque_baixo': {
          if (a.estrelas <= 1 && b.estrelas > 1) return 1;
          if (b.estrelas <= 1 && a.estrelas > 1) return -1;
          const margemA = a.estoque_atual - calcularEstoqueMinimoPorEstrelas(a.estrelas);
          const margemB = b.estoque_atual - calcularEstoqueMinimoPorEstrelas(b.estrelas);
          return margemA - margemB;
        }
        case 'menor_preco':
          return a.preco_venda - b.preco_venda;
        case 'maior_preco':
          return b.preco_venda - a.preco_venda;
        case 'mais_antigo':
          return a.created_at.localeCompare(b.created_at);
        case 'mais_recente':
          return b.created_at.localeCompare(a.created_at);
      }
    });

    return sorted;
  }, [produtos, search, onlyLowStock, selectedCategoriaId, sortBy, categoriaMap, vendasPorProduto]);

  const hasActiveFilters = Boolean(search.trim() || onlyLowStock || selectedCategoriaId);

  const clearFilters = () => {
    setSearch('');
    setOnlyLowStock(false);
    setSelectedCategoriaId('');
    setSortBy('alfabetica');
  };

  // Helper: cria tarefa automatica de estoque minimo sem duplicar
  const maybeCreateLowStockTask = async (
    prodId: string,
    prodNome: string,
    estoqueAtual: number,
    estrelas: number
  ) => {
    if (!lojaId) return;
    const nivel = classificarNivelEstoque(estoqueAtual, estrelas);
    if (nivel !== 'critico') return;

    const supabase = getSupabaseClient();
    const { error } = await supabase.from('tarefas').insert({
      loja_id: lojaId,
      titulo: `Repor estoque: ${prodNome}`,
      descricao: `Produto atingiu estoque mínimo (${estoqueAtual} un. restantes).`,
      prioridade: 'alta',
      status: 'pendente',
      data_vencimento: getTodayISO(),
      origem: 'estoque_minimo',
      produto_id: prodId,
      criado_por: user?.id ?? null,
    });
    // Ignora duplicidade (23505) do indice unico parcial
    if (error && error.code !== '23505') {
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ['tarefas', lojaId] });
  };

  // Criacao inline de categoria / subcategoria
  const createInlineCategoryMutation = useMutation({
    mutationFn: async () => {
      if (!lojaId) throw new Error('Loja não identificada');
      const nome = inlineCatNome.trim();
      if (nome.length < 2) {
        throw new Error('Informe um nome com pelo menos 2 caracteres.');
      }
      if (inlineCatMode === 'sub' && !form.categoria_pai_id) {
        throw new Error('Selecione primeiro uma categoria principal.');
      }
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('categorias')
        .insert({
          loja_id: lojaId,
          parent_id: inlineCatMode === 'sub' ? form.categoria_pai_id : null,
          nome,
          ativa: true,
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: async (created) => {
      triggerHaptic(12);
      await queryClient.invalidateQueries({ queryKey: ['categorias', lojaId] });
      if (inlineCatMode === 'pai') {
        setForm((prev) => ({
          ...prev,
          categoria_pai_id: created.id,
          subcategoria_id: '',
        }));
      } else {
        setForm((prev) => ({ ...prev, subcategoria_id: created.id }));
      }
      setInlineCatNome('');
      setInlineCatError(null);
      setInlineCatMode('none');
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('duplicate') || msg.toLowerCase().includes('unique')) {
        setInlineCatError('Já existe uma categoria com este nome.');
      } else {
        setInlineCatError(msg || 'Não foi possível criar a categoria.');
      }
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (values: {
      categoria_id: string;
      nome: string;
      codigo_barras: string | null;
      estrelas: number;
      estoque_minimo: number;
      estoque_atual: number;
      custo_medio: number;
      preco_venda: number;
      possui_garantia: boolean;
      dias_garantia: number;
      descricao: string | null;
      fornecedor_id: string | null;
      forma_pagamento: PagamentoEntrada;
      data_vencimento: string | null;
    }) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();

      if (editing) {
        const { error } = await supabase
          .from('produtos')
          .update({
            categoria_id: values.categoria_id,
            nome: values.nome,
            codigo_barras: values.codigo_barras,
            estrelas: values.estrelas,
            estoque_minimo: values.estoque_minimo,
            estoque_atual: values.estoque_atual,
            custo_medio: values.custo_medio,
            preco_venda: values.preco_venda,
            possui_garantia: values.possui_garantia,
            dias_garantia: values.dias_garantia,
            descricao: values.descricao,
          })
          .eq('id', editing.id)
          .eq('loja_id', lojaId);
        if (error) throw new Error(error.message);
        await maybeCreateLowStockTask(
          editing.id,
          values.nome,
          values.estoque_atual,
          values.estrelas
        );
        return 'updated';
      }

      const { data: created, error } = await supabase
        .from('produtos')
        .insert({
          loja_id: lojaId,
          categoria_id: values.categoria_id,
          nome: values.nome,
          codigo_barras: values.codigo_barras,
          estrelas: values.estrelas,
          estoque_minimo: values.estoque_minimo,
          estoque_atual: values.estoque_atual,
          custo_medio: values.custo_medio,
          preco_venda: values.preco_venda,
          possui_garantia: values.possui_garantia,
          dias_garantia: values.dias_garantia,
          descricao: values.descricao,
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);

      // Se houver estoque inicial e custo > 0, registra entrada e lancamento financeiro
      if (values.estoque_atual > 0 && values.custo_medio > 0) {
        const today = getTodayISO();
        const valorTotal = Number((values.estoque_atual * values.custo_medio).toFixed(2));
        const isPrazo = values.forma_pagamento === 'a_prazo';

        const { data: entrada } = await supabase
          .from('entradas_estoque')
          .insert({
            loja_id: lojaId,
            produto_id: created.id,
            fornecedor_id: values.fornecedor_id,
            quantidade: values.estoque_atual,
            custo_unitario: values.custo_medio,
            valor_total: valorTotal,
            data_entrada: today,
            forma_pagamento: values.forma_pagamento,
            status_pagamento: isPrazo ? 'pendente' : 'pago',
            data_vencimento: isPrazo ? values.data_vencimento : today,
            data_pagamento: isPrazo ? null : today,
            criado_por: user?.id ?? null,
          })
          .select('id')
          .single();

        await supabase.from('lancamentos_financeiros').insert({
          loja_id: lojaId,
          tipo: 'despesa',
          origem: 'entrada_estoque',
          descricao: `Estoque inicial — ${values.nome} (${values.estoque_atual} un.)`,
          valor: valorTotal,
          status: isPrazo ? 'pendente' : 'pago',
          forma_pagamento: values.forma_pagamento,
          data_competencia: today,
          data_vencimento: isPrazo ? values.data_vencimento : today,
          data_pagamento: isPrazo ? null : today,
          fornecedor_id: values.fornecedor_id,
          entrada_estoque_id: entrada?.id ?? null,
          criado_por: user?.id ?? null,
        });
      }

      await maybeCreateLowStockTask(
        created.id,
        values.nome,
        values.estoque_atual,
        values.estrelas
      );

      return 'created';
    },
    onSuccess: async (action) => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey: produtosKey });
      await queryClient.invalidateQueries({ queryKey: ['entradas_estoque', lojaId] });
      await queryClient.invalidateQueries({ queryKey: ['lancamentos_financeiros', lojaId] });
      setFormOpen(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      setFormError(null);
      setInlineCatMode('none');
      setFeedback({
        variant: 'success',
        message:
          action === 'updated'
            ? 'Produto atualizado com sucesso.'
            : 'Produto cadastrado com sucesso.',
      });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('duplicate') || msg.toLowerCase().includes('unique')) {
        setFormError('Já existe um produto cadastrado com esse nome nesta loja.');
      } else {
        setFormError('Não foi possível salvar o produto. Verifique os dados e sua conexão.');
      }
    },
  });

  // Inserir novas unidades (+) direto no produto
  const quickEntradaMutation = useMutation({
    mutationFn: async () => {
      if (!lojaId || !entradaProduto) throw new Error('Produto não selecionado.');
      const qtd = Number.parseInt(entradaForm.quantidade, 10);
      if (!Number.isInteger(qtd) || qtd <= 0) {
        throw new Error('Informe uma quantidade inteira maior que zero.');
      }
      const custo = parseCurrencyInput(entradaForm.custo_unitario);
      if (Number.isNaN(custo) || custo <= 0) {
        throw new Error('O preço de custo é obrigatório e deve ser maior que zero.');
      }
      const isPrazo = entradaForm.forma_pagamento === 'a_prazo';
      if (isPrazo && !entradaForm.data_vencimento) {
        throw new Error('Para pagamento à prazo, informe a data de pagamento.');
      }

      const supabase = getSupabaseClient();
      const valorTotal = Number((qtd * custo).toFixed(2));
      const dataEntrada = entradaForm.data_entrada || getTodayISO();

      const { data: entrada, error: errEnt } = await supabase
        .from('entradas_estoque')
        .insert({
          loja_id: lojaId,
          produto_id: entradaProduto.id,
          fornecedor_id: entradaForm.fornecedor_id || null,
          quantidade: qtd,
          custo_unitario: custo,
          valor_total: valorTotal,
          data_entrada: dataEntrada,
          forma_pagamento: entradaForm.forma_pagamento,
          status_pagamento: isPrazo ? 'pendente' : 'pago',
          data_vencimento: isPrazo ? entradaForm.data_vencimento : dataEntrada,
          data_pagamento: isPrazo ? null : dataEntrada,
          criado_por: user?.id ?? null,
        })
        .select('id')
        .single();
      if (errEnt) throw new Error(errEnt.message);

      // Recalcula custo medio ponderado
      const estAtual = Math.max(0, entradaProduto.estoque_atual);
      const novoEstoque = entradaProduto.estoque_atual + qtd;
      const novoCustoMedio =
        estAtual > 0
          ? Number(((estAtual * entradaProduto.custo_medio + qtd * custo) / (estAtual + qtd)).toFixed(2))
          : custo;

      const { error: errProd } = await supabase
        .from('produtos')
        .update({
          estoque_atual: novoEstoque,
          custo_medio: novoCustoMedio,
          pendente_acerto_entrada: novoEstoque < 0,
        })
        .eq('id', entradaProduto.id)
        .eq('loja_id', lojaId);
      if (errProd) throw new Error(errProd.message);

      await supabase.from('lancamentos_financeiros').insert({
        loja_id: lojaId,
        tipo: 'despesa',
        origem: 'entrada_estoque',
        descricao: `Entrada estoque — ${entradaProduto.nome} (${qtd} un.)`,
        valor: valorTotal,
        status: isPrazo ? 'pendente' : 'pago',
        forma_pagamento: entradaForm.forma_pagamento,
        data_competencia: dataEntrada,
        data_vencimento: isPrazo ? entradaForm.data_vencimento : dataEntrada,
        data_pagamento: isPrazo ? null : dataEntrada,
        fornecedor_id: entradaForm.fornecedor_id || null,
        entrada_estoque_id: entrada.id,
        criado_por: user?.id ?? null,
      });

      await maybeCreateLowStockTask(
        entradaProduto.id,
        entradaProduto.nome,
        novoEstoque,
        entradaProduto.estrelas
      );
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey: produtosKey });
      await queryClient.invalidateQueries({ queryKey: ['entradas_estoque', lojaId] });
      await queryClient.invalidateQueries({ queryKey: ['lancamentos_financeiros', lojaId] });
      setEntradaProduto(null);
      setEntradaError(null);
      setFeedback({
        variant: 'success',
        message: 'Novas unidades adicionadas ao estoque e lançadas no Financeiro.',
      });
    },
    onError: (err) => {
      setEntradaError(
        err instanceof Error ? err.message : 'Não foi possível adicionar unidades.'
      );
    },
  });

  const openCreateModal = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      categoria_pai_id: rootCategorias[0]?.id ?? '',
    });
    setInlineCatMode('none');
    setInlineCatNome('');
    setInlineCatError(null);
    setFormError(null);
    setTouched({});
    setFormOpen(true);
  };

  const openEditModal = (prod: Produto) => {
    const cat = categoriaMap.get(prod.categoria_id);
    const parentId = cat?.parent_id ?? cat?.id ?? '';
    const subId = cat?.parent_id ? cat.id : '';

    setEditing(prod);
    setForm({
      nome: prod.nome,
      codigo_barras: prod.codigo_barras ?? '',
      categoria_pai_id: parentId,
      subcategoria_id: subId,
      estrelas: prod.estrelas,
      estoque_inicial: String(prod.estoque_atual),
      preco_custo: Number(prod.custo_medio).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      preco_venda: Number(prod.preco_venda).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      fornecedor_id: '',
      forma_pagamento: 'dinheiro',
      data_vencimento: '',
      possui_garantia: prod.possui_garantia,
      dias_garantia: String(prod.dias_garantia || 90),
      descricao: prod.descricao ?? '',
    });
    setInlineCatMode('none');
    setFormError(null);
    setTouched({});
    setFormOpen(true);
  };

  const openDeleteModal = async (prod: Produto) => {
    setDeleteTarget(prod);
    setDeleteLinks(null);
    setDeleteError(null);
    setCheckingDeleteLinks(true);
    try {
      const supabase = getSupabaseClient();
      const [vendasRes, entradasRes] = await Promise.all([
        supabase
          .from('venda_itens')
          .select('id', { count: 'exact', head: true })
          .eq('loja_id', lojaId as string)
          .eq('produto_id', prod.id),
        supabase
          .from('entradas_estoque')
          .select('id', { count: 'exact', head: true })
          .eq('loja_id', lojaId as string)
          .eq('produto_id', prod.id),
      ]);
      setDeleteLinks({
        vendas: vendasRes.count ?? 0,
        entradas: entradasRes.count ?? 0,
      });
    } catch {
      setDeleteError('Não foi possível verificar o histórico deste produto.');
    } finally {
      setCheckingDeleteLinks(false);
    }
  };

  const deleteProdutoMutation = useMutation({
    mutationFn: async (prod: Produto) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('produtos')
        .delete()
        .eq('id', prod.id)
        .eq('loja_id', lojaId);
      if (error) {
        if (error.code === '23503') {
          throw new Error(
            'Este produto possui histórico vinculado e não pode ser excluído definitivamente. Use a opção de inativar.'
          );
        }
        throw new Error(error.message);
      }
      return prod.nome;
    },
    onSuccess: async (nome) => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey: produtosKey });
      setDeleteTarget(null);
      setDeleteLinks(null);
      setFeedback({
        variant: 'success',
        message: `Produto "${nome}" excluído com sucesso.`,
      });
    },
    onError: (err) => {
      setDeleteError(
        err instanceof Error ? err.message : 'Erro ao excluir o produto.'
      );
    },
  });

  const inativarProdutoMutation = useMutation({
    mutationFn: async (prod: Produto) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('produtos')
        .update({ ativo: false })
        .eq('id', prod.id)
        .eq('loja_id', lojaId);
      if (error) throw new Error(error.message);
      return prod.nome;
    },
    onSuccess: async (nome) => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey: produtosKey });
      setDeleteTarget(null);
      setDeleteLinks(null);
      setFeedback({
        variant: 'success',
        message: `Produto "${nome}" inativado. O histórico de vendas e compras foi preservado.`,
      });
    },
    onError: (err) => {
      setDeleteError(
        err instanceof Error ? err.message : 'Erro ao inativar o produto.'
      );
    },
  });

  const openQuickEntrada = (prod: Produto) => {
    setEntradaProduto(prod);
    setEntradaForm({
      quantidade: '1',
      custo_unitario:
        prod.custo_medio > 0
          ? Number(prod.custo_medio).toLocaleString('pt-BR', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })
          : '',
      fornecedor_id: '',
      data_entrada: getTodayISO(),
      forma_pagamento: 'dinheiro',
      data_vencimento: '',
    });
    setEntradaError(null);
    setEntradaTouched({});
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setTouched({
      nome: true,
      categoria: true,
      preco_venda: true,
      preco_custo: true,
      estoque_inicial: true,
      dias_garantia: true,
    });

    if (form.nome.trim().length < 2) {
      setFormError('Informe o nome do produto (mínimo de 2 caracteres).');
      return;
    }

    if (produtoDuplicado) {
      setFormError('Já existe um produto cadastrado com esse nome.');
      return;
    }

    const categoriaId = form.subcategoria_id || form.categoria_pai_id;
    if (!categoriaId) {
      setFormError('Selecione ou crie uma categoria para o produto.');
      return;
    }

    const precoVenda = parseCurrencyInput(form.preco_venda);
    if (Number.isNaN(precoVenda) || precoVenda < 0) {
      setFormError('Informe um preço de venda válido.');
      return;
    }

    const precoCusto = form.preco_custo.trim()
      ? parseCurrencyInput(form.preco_custo)
      : 0;
    if (Number.isNaN(precoCusto) || precoCusto < 0) {
      setFormError('Informe um preço de custo válido.');
      return;
    }

    const estoqueInicial = Number.parseInt(form.estoque_inicial, 10);
    if (Number.isNaN(estoqueInicial) || estoqueInicial < 0) {
      setFormError('Informe uma quantidade em estoque inteira maior ou igual a zero.');
      return;
    }

    if (
      !editing &&
      estoqueInicial > 0 &&
      precoCusto > 0 &&
      form.forma_pagamento === 'a_prazo' &&
      !form.data_vencimento
    ) {
      setFormError('Para pagamento à prazo, informe a data de pagamento.');
      return;
    }

    let diasGarantia = 0;
    if (form.possui_garantia) {
      diasGarantia = Number.parseInt(form.dias_garantia, 10);
      if (!Number.isInteger(diasGarantia) || diasGarantia <= 0) {
        setFormError('Para produto com garantia, informe os dias (inteiro maior que 0).');
        return;
      }
    }

    saveMutation.mutate({
      categoria_id: categoriaId,
      nome: form.nome.trim(),
      codigo_barras: form.codigo_barras.trim() || null,
      estrelas: form.estrelas,
      estoque_minimo: calcularEstoqueMinimoPorEstrelas(form.estrelas),
      estoque_atual: estoqueInicial,
      custo_medio: precoCusto,
      preco_venda: precoVenda,
      possui_garantia: form.possui_garantia,
      dias_garantia: diasGarantia,
      descricao: form.descricao.trim() || null,
      fornecedor_id: form.fornecedor_id || null,
      forma_pagamento: form.forma_pagamento,
      data_vencimento: form.data_vencimento || null,
    });
  };

  const estoqueInicialNum = Number.parseInt(form.estoque_inicial, 10) || 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-ink-primary">
            Produtos e Painel de Estoque
          </h2>
          <p className="text-xs text-ink-secondary">
            Prioridade por estrelas, garantia e ordenação rápida
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-4 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-95"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          <span>Novo produto</span>
        </button>
      </div>

      {/* Painel: Alerta de Estoque Baixo + Gráfico Mensal de Saídas */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card density="compact">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink-primary">
                Alerta de estoque baixo
              </h3>
              <p className="text-xs text-ink-secondary">
                Itens críticos e em atenção (produtos de 1★ não geram alerta)
              </p>
            </div>
            <AlertTriangle
              aria-hidden="true"
              className={`h-5 w-5 shrink-0 ${
                lowStockSummary.criticos > 0 ? 'text-danger' : 'text-warning'
              }`}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <BadgeStatus
              variant="danger"
              label={`${lowStockSummary.criticos} crítico(s)`}
            />
            <BadgeStatus
              variant="warning"
              label={`${lowStockSummary.alertas} em atenção`}
            />
            <button
              type="button"
              onClick={() => setOnlyLowStock((prev) => !prev)}
              className={`ml-auto min-h-[36px] rounded-full border px-3 text-xs font-semibold transition-transform active:scale-95 motion-gpu ${
                onlyLowStock
                  ? 'border-focus bg-brand text-white'
                  : 'border-rest bg-elevated text-ink-primary hover:bg-brand-soft'
              }`}
            >
              {onlyLowStock ? 'Ver todos' : 'Filtrar alertas'}
            </button>
          </div>
        </Card>

        <Card density="compact">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink-primary">
              Saídas mensais (últimos 6 meses)
            </h3>
            <BarChart3 aria-hidden="true" className="h-4 w-4 text-brand-hover" />
          </div>

          <div className="mt-3 flex h-24 items-end gap-2">
            {monthlyOutflows.map((month) => {
              const heightPct =
                month.total > 0
                  ? Math.max(12, Math.round((month.total / maxOutflow) * 100))
                  : 4;
              return (
                <div key={month.key} className="flex flex-1 flex-col items-center gap-1">
                  <span className="tabular-value text-[10px] font-semibold text-ink-secondary">
                    {month.total}
                  </span>
                  <div className="flex h-14 w-full items-end">
                    <div
                      className={`w-full rounded-t-md motion-gpu ${
                        month.total > 0 ? 'bg-brand' : 'bg-ink-primary/10'
                      }`}
                      style={{ height: `${heightPct}%` }}
                      title={`${month.label}: ${month.total} unidade(s)`}
                    />
                  </div>
                  <span className="text-[10px] text-ink-secondary">{month.label}</span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {feedback ? (
        <div role="status" className="flex items-center gap-2">
          <BadgeStatus
            variant={feedback.variant}
            label={feedback.message}
            className="w-full justify-start rounded-inner py-2"
          />
          <button
            type="button"
            aria-label="Fechar aviso"
            onClick={() => setFeedback(null)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-inner-compact border border-rest bg-elevated text-ink-secondary hover:text-ink-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Busca (sem acento), filtro por categoria e 8 ordenações */}
      <Card density="compact">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nome, categoria ou código de barras..."
              className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-elevated pl-9 pr-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
            />
          </div>

          <select
            aria-label="Filtrar por categoria"
            value={selectedCategoriaId}
            onChange={(event) => setSelectedCategoriaId(event.target.value)}
            className="min-h-[44px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-medium text-ink-primary focus:border-focus focus:outline-none sm:w-48"
          >
            <option value="">Todas as categorias</option>
            {rootCategorias.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.nome}
              </option>
            ))}
          </select>

          <select
            aria-label="Ordenar produtos"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as SortOption)}
            className="min-h-[44px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-medium text-ink-primary focus:border-focus focus:outline-none sm:w-48"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {hasActiveFilters ? (
          <div className="mt-2.5 flex items-center justify-between text-xs text-ink-secondary">
            <span className="tabular-value">
              Exibindo {filteredAndSorted.length} de {produtos.length} produto(s)
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="font-semibold text-brand-hover hover:underline"
            >
              Limpar filtros
            </button>
          </div>
        ) : null}
      </Card>

      {/* Estados obrigatórios */}
      {isLoading ? (
        <SkeletonList count={3} compact />
      ) : isError ? (
        <ErrorState
          title="Não foi possível carregar os produtos"
          onRetry={() => {
            void refetch();
          }}
        />
      ) : filteredAndSorted.length === 0 ? (
        <EmptyState
          title={produtos.length === 0 ? 'Nenhum produto cadastrado' : 'Nenhum produto encontrado'}
          description={
            produtos.length === 0
              ? 'Adicione seu primeiro produto ao estoque (você pode criar a categoria no próprio formulário).'
              : 'Nenhum item corresponde aos filtros ativos.'
          }
          icon={<Package aria-hidden="true" className="h-7 w-7" />}
          action={
            produtos.length === 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-hover"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                <span>Cadastrar produto</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner border border-rest bg-elevated px-5 text-sm font-semibold text-ink-primary hover:bg-brand-soft"
              >
                <span>Ver todos os produtos</span>
              </button>
            )
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredAndSorted.map((prod) => {
            const cat = categoriaMap.get(prod.categoria_id);
            const parentCat = cat?.parent_id ? categoriaMap.get(cat.parent_id) : null;
            const CatIcon = getCategoryIcon(cat?.icone);
            const nivel = classificarNivelEstoque(prod.estoque_atual, prod.estrelas);
            const minimo = calcularEstoqueMinimoPorEstrelas(prod.estrelas);
            const qtdVendida = vendasPorProduto.get(prod.id) ?? 0;

            return (
              <Card key={prod.id} density="compact">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-inner-compact border border-rest bg-brand-soft text-brand-hover backdrop-blur-md">
                      <CatIcon aria-hidden="true" className="h-5 w-5" />
                    </span>

                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-semibold text-ink-primary">
                          {prod.nome}
                        </h3>
                        <span
                          className={`tabular-value rounded-full px-2 py-0.5 text-xs font-bold ${
                            nivel === 'critico'
                              ? 'bg-danger/10 text-danger'
                              : nivel === 'alerta'
                                ? 'bg-warning-soft text-warning'
                                : 'bg-brand-soft text-brand-hover'
                          }`}
                        >
                          {prod.estoque_atual} un.
                        </span>
                        <button
                          type="button"
                          onClick={() => openQuickEntrada(prod)}
                          title="Inserir novas unidades"
                          aria-label={`Inserir novas unidades de ${prod.nome}`}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-white transition-transform hover:bg-brand-hover active:scale-90"
                        >
                          <Plus aria-hidden="true" className="h-4 w-4" />
                        </button>
                        <span
                          className="tabular-value inline-flex items-center gap-0.5 text-xs font-semibold text-warning"
                          aria-label={`${prod.estrelas} estrelas`}
                        >
                          {prod.estrelas}
                          <Star aria-hidden="true" className="h-3.5 w-3.5 fill-warning" />
                        </span>
                      </div>

                      <p className="text-xs text-ink-secondary">
                        {parentCat ? `${parentCat.nome} › ${cat?.nome}` : (cat?.nome ?? 'Sem categoria')}
                        {prod.codigo_barras ? (
                          <span className="tabular-value"> • Cód.: {prod.codigo_barras}</span>
                        ) : null}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {nivel === 'critico' ? (
                          <BadgeStatus
                            variant="danger"
                            label={`Crítico (${prod.estoque_atual}/${minimo})`}
                          />
                        ) : nivel === 'alerta' ? (
                          <BadgeStatus
                            variant="warning"
                            label={`Atenção (${prod.estoque_atual}/${minimo})`}
                          />
                        ) : nivel === 'ignorado_1_estrela' ? (
                          <BadgeStatus
                            variant="neutral"
                            label="Sem alerta automático"
                          />
                        ) : (
                          <BadgeStatus
                            variant="success"
                            label="Estoque normal"
                          />
                        )}

                        {prod.possui_garantia ? (
                          <BadgeStatus
                            variant="brand"
                            label={`Garantia ${prod.dias_garantia}d`}
                            icon={<ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
                          />
                        ) : null}

                        {prod.pendente_acerto_entrada ? (
                          <BadgeStatus
                            variant="danger"
                            label="Pendente acerto de entrada"
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <div className="text-left sm:text-right">
                      <p className="tabular-value text-base font-bold text-ink-primary">
                        {formatCurrencyBRL(prod.preco_venda)}
                      </p>
                      <p className="tabular-value text-[11px] text-ink-secondary">
                        Custo: {formatCurrencyBRL(prod.custo_medio)} • Vend.: {qtdVendida}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setHistoricoProduto(prod)}
                        aria-label={`Histórico de ${prod.nome}`}
                        title="Histórico de compras e vendas"
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold text-ink-secondary hover:bg-brand-soft hover:text-ink-primary"
                      >
                        <History aria-hidden="true" className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Histórico</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(prod)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold text-ink-primary hover:bg-brand-soft"
                      >
                        <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void openDeleteModal(prod);
                        }}
                        aria-label={`Excluir ${prod.nome}`}
                        title="Excluir produto"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-inner-compact border border-rest bg-elevated px-2.5 text-danger transition-transform hover:bg-danger-soft active:scale-[0.98]"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Criar / Editar Produto */}
      <ModalContainer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar produto' : 'Novo produto'}
        subtitle="Preencha os dados do produto, custo, lucro e garantia"
        size="lg"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary hover:bg-canvas"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="produto-form"
              disabled={saveMutation.isPending || Boolean(produtoDuplicado)}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98] disabled:opacity-60"
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : editing ? (
                <span>Salvar alterações</span>
              ) : (
                <span>Cadastrar produto</span>
              )}
            </button>
          </div>
        }
      >
        <form id="produto-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="prod-nome"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Nome do produto *
            </label>
            <input
              id="prod-nome"
              type="text"
              required
              value={form.nome}
              onBlur={() => markTouched('nome')}
              onChange={(event) => setForm((prev) => ({ ...prev, nome: event.target.value }))}
              placeholder="Ex.: Carregador USB-C 20W"
              aria-invalid={Boolean(produtoDuplicado || (touched.nome && fieldErrors.nome))}
              className={`min-h-[48px] w-full rounded-inner border bg-elevated px-3.5 text-sm text-ink-primary focus:outline-none ${
                produtoDuplicado || (touched.nome && fieldErrors.nome)
                  ? 'border-danger'
                  : 'border-rest focus:border-focus'
              }`}
            />
            {produtoDuplicado ? (
              <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Este produto já está cadastrado no banco de dados (estoque atual:{' '}
                  <span className="tabular-value font-semibold">
                    {produtoDuplicado.estoque_atual} un.
                  </span>
                  ).
                </span>
              </p>
            ) : touched.nome && fieldErrors.nome ? (
              <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span>{fieldErrors.nome}</span>
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="prod-barcode"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Código de barras (opcional)
            </label>
            <div className="flex gap-2">
              <input
                id="prod-barcode"
                type="text"
                inputMode="numeric"
                value={form.codigo_barras}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, codigo_barras: event.target.value }))
                }
                placeholder="7890000000000"
                className="tabular-value min-h-[48px] flex-1 rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-inner border border-rest bg-brand-soft px-3.5 text-xs font-semibold text-brand-hover hover:bg-brand hover:text-white"
              >
                <Camera aria-hidden="true" className="h-4 w-4" />
                <span>Câmera</span>
              </button>
            </div>
          </div>

          {/* Categoria e Subcategoria com criacao inline */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="prod-cat"
                  className="text-xs font-semibold text-ink-primary"
                >
                  Categoria *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setInlineCatMode(inlineCatMode === 'pai' ? 'none' : 'pai');
                    setInlineCatNome('');
                    setInlineCatError(null);
                  }}
                  className="text-xs font-semibold text-brand-hover hover:underline"
                >
                  + Nova categoria
                </button>
              </div>
              <select
                id="prod-cat"
                value={form.categoria_pai_id}
                onBlur={() => markTouched('categoria')}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    categoria_pai_id: event.target.value,
                    subcategoria_id: '',
                  }))
                }
                aria-invalid={Boolean(touched.categoria && fieldErrors.categoria)}
                className={`min-h-[48px] w-full rounded-inner border bg-elevated px-3 text-sm text-ink-primary focus:outline-none ${
                  touched.categoria && fieldErrors.categoria
                    ? 'border-danger'
                    : 'border-rest focus:border-focus'
                }`}
              >
                <option value="">Selecione...</option>
                {rootCategorias.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.nome}
                  </option>
                ))}
              </select>
              {touched.categoria && fieldErrors.categoria ? (
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                  <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span>{fieldErrors.categoria}</span>
                </p>
              ) : null}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="prod-subcat"
                  className="text-xs font-semibold text-ink-primary"
                >
                  Subcategoria (opcional)
                </label>
                {form.categoria_pai_id ? (
                  <button
                    type="button"
                    onClick={() => {
                      setInlineCatMode(inlineCatMode === 'sub' ? 'none' : 'sub');
                      setInlineCatNome('');
                      setInlineCatError(null);
                    }}
                    className="text-xs font-semibold text-brand-hover hover:underline"
                  >
                    + Nova subcategoria
                  </button>
                ) : null}
              </div>
              <select
                id="prod-subcat"
                value={form.subcategoria_id}
                disabled={!form.categoria_pai_id}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, subcategoria_id: event.target.value }))
                }
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm text-ink-primary focus:border-focus focus:outline-none disabled:opacity-60"
              >
                <option value="">Usar categoria principal</option>
                {subCategoriasDoPai.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {inlineCatMode !== 'none' ? (
            <div className="rounded-inner border border-focus bg-brand-soft/40 p-3">
              <p className="mb-2 text-xs font-semibold text-ink-primary">
                {inlineCatMode === 'pai'
                  ? 'Nova categoria'
                  : 'Nova subcategoria nesta categoria'}
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inlineCatNome}
                  onChange={(e) => setInlineCatNome(e.target.value)}
                  placeholder="Nome da categoria..."
                  className="min-h-[44px] flex-1 rounded-inner-compact border border-rest bg-surface px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
                />
                <button
                  type="button"
                  disabled={createInlineCategoryMutation.isPending}
                  onClick={() => createInlineCategoryMutation.mutate()}
                  className="min-h-[44px] rounded-inner-compact bg-brand px-4 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
                >
                  {createInlineCategoryMutation.isPending ? '...' : 'Criar'}
                </button>
                <button
                  type="button"
                  onClick={() => setInlineCatMode('none')}
                  className="min-h-[44px] rounded-inner-compact border border-rest bg-surface px-3 text-xs font-semibold text-ink-secondary"
                >
                  Cancelar
                </button>
              </div>
              {inlineCatError ? (
                <p className="mt-1.5 text-xs text-danger">{inlineCatError}</p>
              ) : null}
            </div>
          ) : null}

          {/* Prioridade por estrelas 1★ a 4★ */}
          <div>
            <p className="mb-2 text-xs font-semibold text-ink-primary">
              Prioridade — estoque mínimo calculado:{' '}
              <span className="tabular-value text-brand-hover">
                {calcularEstoqueMinimoPorEstrelas(form.estrelas)} un.
              </span>
              {form.estrelas === 1 ? ' (sem alerta automático)' : ''}
            </p>
            <div className="flex gap-2">
              {[1, 2, 3, 4].map((value) => {
                const selected = form.estrelas >= value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      setForm((prev) => ({ ...prev, estrelas: value }));
                    }}
                    aria-pressed={form.estrelas === value}
                    aria-label={`${value} estrela(s)`}
                    className={[
                      'flex min-h-[48px] flex-1 items-center justify-center gap-1 rounded-inner border motion-gpu',
                      selected
                        ? 'scale-[1.03] border-focus bg-warning-soft text-warning'
                        : 'border-rest bg-elevated text-ink-secondary',
                    ].join(' ')}
                    style={{ transitionTimingFunction: 'var(--ease-spring)' }}
                  >
                    <Star
                      aria-hidden="true"
                      className={`h-5 w-5 motion-gpu ${
                        selected ? 'scale-110 fill-warning text-warning' : ''
                      }`}
                      style={{ transitionTimingFunction: 'var(--ease-spring)' }}
                    />
                    <span className="tabular-value text-xs font-semibold">{value}★</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custo, Venda e Lucro */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="prod-custo"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Preço de custo (R$)
              </label>
              <input
                id="prod-custo"
                type="text"
                inputMode="decimal"
                value={form.preco_custo}
                onBlur={() => markTouched('preco_custo')}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, preco_custo: event.target.value }))
                }
                placeholder="0,00"
                aria-invalid={Boolean(touched.preco_custo && fieldErrors.preco_custo)}
                className={`tabular-value min-h-[48px] w-full rounded-inner border bg-elevated px-3.5 text-sm text-ink-primary focus:outline-none ${
                  touched.preco_custo && fieldErrors.preco_custo
                    ? 'border-danger'
                    : 'border-rest focus:border-focus'
                }`}
              />
              {touched.preco_custo && fieldErrors.preco_custo ? (
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                  <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span>{fieldErrors.preco_custo}</span>
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="prod-preco"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Preço de venda (R$) *
              </label>
              <input
                id="prod-preco"
                type="text"
                inputMode="decimal"
                value={form.preco_venda}
                onBlur={() => markTouched('preco_venda')}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, preco_venda: event.target.value }))
                }
                placeholder="0,00"
                aria-invalid={Boolean(touched.preco_venda && fieldErrors.preco_venda)}
                className={`tabular-value min-h-[48px] w-full rounded-inner border bg-elevated px-3.5 text-sm text-ink-primary focus:outline-none ${
                  touched.preco_venda && fieldErrors.preco_venda
                    ? 'border-danger'
                    : 'border-rest focus:border-focus'
                }`}
              />
              {touched.preco_venda && fieldErrors.preco_venda ? (
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                  <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span>{fieldErrors.preco_venda}</span>
                </p>
              ) : null}
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-ink-primary">
                Lucro estimado
              </p>
              <div className="flex min-h-[48px] items-center rounded-inner border border-rest bg-canvas px-3.5">
                {lucroEstimado ? (
                  <span
                    className={`tabular-value text-sm font-bold ${
                      lucroEstimado.valor >= 0 ? 'text-success' : 'text-danger'
                    }`}
                  >
                    {formatCurrencyBRL(lucroEstimado.valor)} ({lucroEstimado.pct.toFixed(0)}%)
                  </span>
                ) : (
                  <span className="text-xs text-ink-secondary">—</span>
                )}
              </div>
            </div>
          </div>

          {/* Estoque inicial + Fornecedor + Pagamento */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="prod-estoque"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                {editing ? 'Quantidade em estoque *' : 'Estoque inicial *'}
              </label>
              <input
                id="prod-estoque"
                type="number"
                min={0}
                step={1}
                value={form.estoque_inicial}
                onBlur={() => markTouched('estoque_inicial')}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, estoque_inicial: event.target.value }))
                }
                aria-invalid={Boolean(touched.estoque_inicial && fieldErrors.estoque_inicial)}
                className={`tabular-value min-h-[48px] w-full rounded-inner border bg-elevated px-3.5 text-sm text-ink-primary focus:outline-none ${
                  touched.estoque_inicial && fieldErrors.estoque_inicial
                    ? 'border-danger'
                    : 'border-rest focus:border-focus'
                }`}
              />
              {touched.estoque_inicial && fieldErrors.estoque_inicial ? (
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                  <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span>{fieldErrors.estoque_inicial}</span>
                </p>
              ) : editing ? (
                <p className="mt-1 text-[11px] text-ink-secondary">
                  Ajuste manual direto — não gera lançamento no Financeiro. Para compras de reposição, use o botão +.
                </p>
              ) : null}
            </div>

            {!editing ? (
              <div>
                <label
                  htmlFor="prod-fornecedor"
                  className="mb-1.5 block text-xs font-semibold text-ink-primary"
                >
                  Fornecedor (opcional)
                </label>
                <select
                  id="prod-fornecedor"
                  value={form.fornecedor_id}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, fornecedor_id: event.target.value }))
                  }
                  className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
                >
                  <option value="">Sem fornecedor</option>
                  {fornecedores.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          {!editing && estoqueInicialNum > 0 ? (
            <div className="rounded-inner border border-rest bg-elevated p-3.5 space-y-3">
              <p className="text-xs font-semibold text-ink-primary">
                Pagamento da compra inicial (lançado automaticamente no Financeiro)
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  aria-label="Forma de pagamento inicial"
                  value={form.forma_pagamento}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      forma_pagamento: event.target.value as PagamentoEntrada,
                    }))
                  }
                  className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
                >
                  {PAGAMENTO_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {form.forma_pagamento === 'a_prazo' ? (
                  <input
                    type="date"
                    required
                    aria-label="Data de pagamento"
                    value={form.data_vencimento}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, data_vencimento: event.target.value }))
                    }
                    className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
                  />
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Garantia */}
          <div className="rounded-inner border border-rest bg-elevated p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink-primary">
                Possui garantia?
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, possui_garantia: false }))}
                  className={`min-h-[38px] rounded-inner-compact border px-3 text-xs font-semibold ${
                    !form.possui_garantia
                      ? 'border-focus bg-brand text-white'
                      : 'border-rest bg-surface text-ink-secondary'
                  }`}
                >
                  Não
                </button>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, possui_garantia: true }))}
                  className={`min-h-[38px] rounded-inner-compact border px-3 text-xs font-semibold ${
                    form.possui_garantia
                      ? 'border-focus bg-brand text-white'
                      : 'border-rest bg-surface text-ink-secondary'
                  }`}
                >
                  Sim
                </button>
              </div>
            </div>

            {form.possui_garantia ? (
              <div className="mt-3">
                <label
                  htmlFor="prod-dias-garantia"
                  className="mb-1 block text-xs font-medium text-ink-secondary"
                >
                  Dias de garantia *
                </label>
                <input
                  id="prod-dias-garantia"
                  type="number"
                  min={1}
                  step={1}
                  value={form.dias_garantia}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, dias_garantia: event.target.value }))
                  }
                  className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-sm text-ink-primary focus:border-focus focus:outline-none sm:w-40"
                />
              </div>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="prod-obs"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Observações
            </label>
            <textarea
              id="prod-obs"
              rows={2}
              value={form.descricao}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, descricao: event.target.value }))
              }
              placeholder="Detalhes do modelo, compatibilidade..."
              className="w-full rounded-inner border border-rest bg-elevated p-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
            />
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

      {/* Modal Rapido: Inserir novas unidades (+) */}
      <ModalContainer
        open={Boolean(entradaProduto)}
        onClose={() => setEntradaProduto(null)}
        title="Inserir novas unidades"
        subtitle={entradaProduto ? `${entradaProduto.nome} (atual: ${entradaProduto.estoque_atual} un.)` : ''}
        size="md"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setEntradaProduto(null)}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={quickEntradaMutation.isPending}
              onClick={() => {
                setEntradaTouched({ quantidade: true, custo_unitario: true });
                quickEntradaMutation.mutate();
              }}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98] disabled:opacity-60"
            >
              {quickEntradaMutation.isPending ? (
                <>
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                  <span>Adicionar ao estoque</span>
                </>
              )}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-primary">
                Quantidade *
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={entradaForm.quantidade}
                onBlur={() => markEntradaTouched('quantidade')}
                onChange={(e) =>
                  setEntradaForm((prev) => ({ ...prev, quantidade: e.target.value }))
                }
                className={`tabular-value min-h-[48px] w-full rounded-inner border bg-elevated px-3 text-sm text-ink-primary focus:outline-none ${
                  entradaTouched.quantidade && (Number.parseInt(entradaForm.quantidade, 10) || 0) <= 0
                    ? 'border-danger'
                    : 'border-rest focus:border-focus'
                }`}
              />
              {entradaTouched.quantidade && (Number.parseInt(entradaForm.quantidade, 10) || 0) <= 0 ? (
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                  <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span>Informe uma quantidade maior que 0.</span>
                </p>
              ) : null}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-primary">
                Preço de custo (R$) *
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={entradaForm.custo_unitario}
                onChange={(e) =>
                  setEntradaForm((prev) => ({ ...prev, custo_unitario: e.target.value }))
                }
                placeholder="0,00"
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-primary">
                Fornecedor (opcional)
              </label>
              <select
                value={entradaForm.fornecedor_id}
                onChange={(e) =>
                  setEntradaForm((prev) => ({ ...prev, fornecedor_id: e.target.value }))
                }
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
              >
                <option value="">Sem fornecedor</option>
                {fornecedores.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-primary">
                Data
              </label>
              <input
                type="date"
                value={entradaForm.data_entrada}
                onChange={(e) =>
                  setEntradaForm((prev) => ({ ...prev, data_entrada: e.target.value }))
                }
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-primary">
                Forma de pagamento *
              </label>
              <select
                value={entradaForm.forma_pagamento}
                onChange={(e) =>
                  setEntradaForm((prev) => ({
                    ...prev,
                    forma_pagamento: e.target.value as PagamentoEntrada,
                  }))
                }
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
              >
                {PAGAMENTO_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {entradaForm.forma_pagamento === 'a_prazo' ? (
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-primary">
                  Data de pagamento *
                </label>
                <input
                  type="date"
                  required
                  value={entradaForm.data_vencimento}
                  onChange={(e) =>
                    setEntradaForm((prev) => ({
                      ...prev,
                      data_vencimento: e.target.value,
                    }))
                  }
                  className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
                />
              </div>
            ) : null}
          </div>

          {entradaError ? (
            <BadgeStatus
              variant="danger"
              label={entradaError}
              className="w-full justify-start rounded-inner py-2"
            />
          ) : null}
        </div>
      </ModalContainer>

      {/* Modal Historico de Compras e Vendas do Produto */}
      <ModalContainer
        open={Boolean(historicoProduto)}
        onClose={() => setHistoricoProduto(null)}
        title="Histórico do produto"
        subtitle={historicoProduto?.nome ?? ''}
        size="lg"
      >
        <div className="space-y-4">
          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink-primary">
              Compras (entradas de estoque)
            </h3>
            {loadingHistEntradas ? (
              <SkeletonList count={2} compact />
            ) : historicoEntradas.length === 0 ? (
              <p className="text-xs text-ink-secondary">Nenhuma compra registrada.</p>
            ) : (
              <div className="space-y-2">
                {historicoEntradas.map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between rounded-inner-compact border border-rest bg-elevated px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="tabular-value font-semibold text-ink-primary">
                        +{e.quantidade} un.
                      </span>
                      <span className="ml-2 text-ink-secondary">{e.data_entrada}</span>
                    </div>
                    <span className="tabular-value font-semibold text-danger">
                      -{formatCurrencyBRL(e.valor_total)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink-primary">
              Vendas (saídas)
            </h3>
            {loadingHistVendas ? (
              <SkeletonList count={2} compact />
            ) : historicoVendas.length === 0 ? (
              <p className="text-xs text-ink-secondary">Nenhuma venda registrada.</p>
            ) : (
              <div className="space-y-2">
                {historicoVendas.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between rounded-inner-compact border border-rest bg-elevated px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="tabular-value font-semibold text-ink-primary">
                        -{v.quantidade} un.
                      </span>
                      <span className="ml-2 text-ink-secondary">
                        {v.created_at.slice(0, 10)}
                      </span>
                    </div>
                    <span className="tabular-value font-semibold text-success">
                      +{formatCurrencyBRL(v.valor_total)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </ModalContainer>

      {/* Modal Excluir / Inativar Produto */}
      <ModalContainer
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteLinks(null);
          setDeleteError(null);
        }}
        title={
          deleteLinks && (deleteLinks.vendas > 0 || deleteLinks.entradas > 0)
            ? 'Inativar produto'
            : 'Excluir produto'
        }
        subtitle={deleteTarget?.nome ?? ''}
        size="md"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setDeleteTarget(null);
                setDeleteLinks(null);
                setDeleteError(null);
              }}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary hover:bg-canvas"
            >
              Cancelar
            </button>
            {deleteTarget && !checkingDeleteLinks && deleteLinks ? (
              deleteLinks.vendas > 0 || deleteLinks.entradas > 0 ? (
                <ActionLockConfirmButton
                  key={`inativar-${deleteTarget.id}`}
                  label="Inativar produto"
                  lockedLabel="Liberando em"
                  submitting={inativarProdutoMutation.isPending}
                  onConfirm={() => inativarProdutoMutation.mutate(deleteTarget)}
                />
              ) : (
                <ActionLockConfirmButton
                  key={`excluir-${deleteTarget.id}`}
                  label="Confirmar exclusão"
                  lockedLabel="Liberando em"
                  submitting={deleteProdutoMutation.isPending}
                  onConfirm={() => deleteProdutoMutation.mutate(deleteTarget)}
                />
              )
            ) : null}
          </div>
        }
      >
        <div className="space-y-3 text-sm text-ink-primary">
          {checkingDeleteLinks ? (
            <SkeletonList count={1} compact />
          ) : deleteLinks && (deleteLinks.vendas > 0 || deleteLinks.entradas > 0) ? (
            <>
              <BadgeStatus
                variant="warning"
                label={`${deleteLinks.vendas} venda(s) e ${deleteLinks.entradas} entrada(s) vinculada(s)`}
                className="w-full justify-start rounded-inner py-2"
              />
              <p className="text-xs text-ink-secondary">
                Para preservar seu histórico financeiro e de vendas, este produto não pode ser
                excluído definitivamente. Você pode <strong>inativá-lo</strong> para removê-lo da
                listagem ativa.
              </p>
            </>
          ) : (
            <p className="text-xs text-ink-secondary">
              Nenhuma venda ou compra está vinculada a este produto. Aguarde a trava de segurança
              de 5 segundos para confirmar a exclusão definitiva.
            </p>
          )}

          {deleteError ? (
            <BadgeStatus
              variant="danger"
              label={deleteError}
              className="w-full justify-start rounded-inner py-2"
            />
          ) : null}
        </div>
      </ModalContainer>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) =>
          setForm((prev) => ({ ...prev, codigo_barras: code }))
        }
      />
    </div>
  );
}