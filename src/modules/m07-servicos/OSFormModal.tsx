import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  CreditCard,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { BadgeStatus } from '../../components/ui';
import {
  formatCurrencyBRL,
  parseCurrencyInput,
  triggerHaptic,
} from '../../lib/formatters';
import { todayIsoDate } from '../../lib/periodFilters';
import { getSupabaseClient } from '../../lib/supabase';
import { formatDateBR } from '../../lib/whatsapp';
import { generateUUID } from '../../utils/uuid';
import type {
  Database,
  Json,
  StatusOrdemServico,
} from '../../types/database';
import { useAuth } from '../auth/AuthContext';

type OrdemServicoBase = Database['public']['Tables']['ordens_servico']['Row'];
type OSItem = Database['public']['Tables']['os_servicos_itens']['Row'];
type Cliente = Database['public']['Tables']['clientes']['Row'];
type Fornecedor = Database['public']['Tables']['fornecedores']['Row'];

export type FormaPagamentoOS =
  | 'dinheiro'
  | 'pix'
  | 'cartao_debito'
  | 'cartao_credito'
  | 'dinheiro_prazo'
  | 'misto';

export interface ParcelaOS {
  valor: number;
  data_vencimento: string;
  pago?: boolean;
  data_pagamento?: string | null;
}

export interface OrdemServicoExtended extends OrdemServicoBase {
  forma_pagamento?: FormaPagamentoOS | string | null;
  status_pagamento?: string | null;
  valor_pago?: number | null;
  parcelas?: ParcelaOS[] | Json | null;
  pagamento_lancado_financeiro?: boolean | null;
}

export const FORMA_PAGAMENTO_LABELS: Record<string, string> = {
  dinheiro: 'Dinheiro à vista',
  pix: 'Pix',
  cartao_debito: 'Cartão de débito',
  cartao_credito: 'Cartão de crédito',
  dinheiro_prazo: 'Dinheiro à prazo',
  misto: 'Pagamento misto',
};

export const FORMA_PAGAMENTO_OPTIONS: Array<{
  value: FormaPagamentoOS;
  label: string;
}> = [
  { value: 'dinheiro', label: 'Dinheiro à vista' },
  { value: 'pix', label: 'Pix' },
  { value: 'cartao_debito', label: 'Cartão de débito' },
  { value: 'cartao_credito', label: 'Cartão de crédito' },
  { value: 'dinheiro_prazo', label: 'Dinheiro à prazo' },
  { value: 'misto', label: 'Pagamento misto' },
];

export const OS_STATUS_FLOW: Array<{
  value: StatusOrdemServico;
  label: string;
  variant: 'neutral' | 'warning' | 'brand' | 'success' | 'danger';
}> = [
  { value: 'aberta', label: 'Recebido', variant: 'neutral' },
  { value: 'aguardando_peca', label: 'Aguardando peça', variant: 'warning' },
  { value: 'em_reparo', label: 'Em manutenção', variant: 'brand' },
  { value: 'pronta', label: 'Pronto', variant: 'success' },
  { value: 'entregue', label: 'Entregue', variant: 'success' },
];

export function getOSStatusMeta(status: StatusOrdemServico) {
  return (
    OS_STATUS_FLOW.find((s) => s.value === status) ?? {
      value: status,
      label: status === 'cancelada' ? 'Cancelada' : 'Recebido',
      variant: status === 'cancelada' ? ('danger' as const) : ('neutral' as const),
    }
  );
}

export function getFormaPagamentoLabel(forma?: string | null): string {
  if (!forma) return '';
  return FORMA_PAGAMENTO_LABELS[forma] ?? forma;
}

export function parseParcelasOS(raw?: unknown): ParcelaOS[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      valor: Number(item.valor) || 0,
      data_vencimento:
        typeof item.data_vencimento === 'string' && item.data_vencimento
          ? item.data_vencimento.slice(0, 10)
          : todayIsoDate(),
      pago: Boolean(item.pago),
      data_pagamento:
        typeof item.data_pagamento === 'string' ? item.data_pagamento.slice(0, 10) : null,
    }));
}

interface DraftOSItem {
  key: string;
  id?: string;
  tipo: 'servico' | 'peca';
  descricao: string;
  quantidade: number;
  preco_unitario: string;
  custo_unitario: string;
  fornecedor_id: string;
  data_compra_peca: string;
  possui_garantia: boolean;
  dias_garantia: string;
  lancamento_custo_id: string | null;
}

interface DraftParcela {
  key: string;
  valor: string;
  data_vencimento: string;
  pago: boolean;
}

export interface OSChecklist {
  chip?: boolean;
  cartaoMemoria?: boolean;
  capa?: boolean;
}

interface OSFormDraft {
  clienteId: string;
  modelo: string;
  cor: string;
  estadoFisico: string;
  numeroSerie: string;
  chip: boolean;
  cartaoMemoria: boolean;
  capa: boolean;
  relato: string;
  dataPrevisao: string;
  descontoInput: string;
  observacaoCliente: string;
  anotacoesInternas: string;
  itens: DraftOSItem[];
}

function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function addMonthsIso(baseIso: string, months: number): string {
  const [y, m, d] = baseIso.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1 + months, d || 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function formatInputMoney(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getDraftKey(lojaId: string | null): string {
  return `rbs_draft_os_${lojaId ?? 'default'}`;
}

export interface OSFormModalProps {
  open: boolean;
  onClose: () => void;
  editingOS: OrdemServicoExtended | null;
  editingItens: OSItem[];
  clientes: Cliente[];
  fornecedores: Fornecedor[];
  onSaved: (message: string) => void;
}

export function OSFormModal({
  open,
  onClose,
  editingOS,
  editingItens,
  clientes,
  fornecedores,
  onSaved,
}: OSFormModalProps) {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [clienteId, setClienteId] = useState('');
  const [extraClientes, setExtraClientes] = useState<Cliente[]>([]);
  const [novoClienteOpen, setNovoClienteOpen] = useState(false);
  const [novoClienteNome, setNovoClienteNome] = useState('');
  const [novoClienteTelefone, setNovoClienteTelefone] = useState('');
  const [novoClienteErro, setNovoClienteErro] = useState<string | null>(null);

  const [modelo, setModelo] = useState('');
  const [cor, setCor] = useState('');
  const [estadoFisico, setEstadoFisico] = useState('');
  const [numeroSerie, setNumeroSerie] = useState('');
  const [chip, setChip] = useState(false);
  const [cartaoMemoria, setCartaoMemoria] = useState(false);
  const [capa, setCapa] = useState(false);
  const [relato, setRelato] = useState('');

  const [status, setStatus] = useState<StatusOrdemServico>('aberta');
  const [dataEntrada, setDataEntrada] = useState(todayIsoDate());
  const [dataPrevisao, setDataPrevisao] = useState('');
  const [dataEntrega, setDataEntrega] = useState('');
  const [descontoInput, setDescontoInput] = useState('');
  const [observacaoCliente, setObservacaoCliente] = useState('');
  const [anotacoesInternas, setAnotacoesInternas] = useState('');

  // Pagamento na entrega
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamentoOS>('pix');
  const [valorPagoInput, setValorPagoInput] = useState('');
  const [qtdParcelas, setQtdParcelas] = useState(2);
  const [primeiroVencimento, setPrimeiroVencimento] = useState(
    addMonthsIso(todayIsoDate(), 1)
  );
  const [parcelas, setParcelas] = useState<DraftParcela[]>([]);

  const [itens, setItens] = useState<DraftOSItem[]>([]);
  const [launchingItemId, setLaunchingItemId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [inlineToast, setInlineToast] = useState<string | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [savedJustNow, setSavedJustNow] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const markTouched = (field: string) =>
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

  const fieldErrors = useMemo(
    () => ({
      clienteId: !clienteId ? 'Selecione ou cadastre um cliente.' : null,
      modelo: !modelo.trim() ? 'Informe o modelo do aparelho.' : null,
      cor: !cor.trim() ? 'Informe a cor do aparelho.' : null,
      estadoFisico: !estadoFisico.trim() ? 'Descreva o estado físico.' : null,
      relato: !relato.trim() ? 'Descreva o relato do cliente.' : null,
    }),
    [clienteId, modelo, cor, estadoFisico, relato]
  );

  const allClientes = useMemo(() => {
    const map = new Map<string, Cliente>();
    for (const c of clientes) {
      if (!c.anonimizado) map.set(c.id, c);
    }
    for (const c of extraClientes) {
      if (!c.anonimizado) map.set(c.id, c);
    }
    return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [clientes, extraClientes]);

  const pagamentoJaLancado = Boolean(editingOS?.pagamento_lancado_financeiro);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    setNovoClienteOpen(false);
    setNovoClienteNome('');
    setNovoClienteTelefone('');
    setNovoClienteErro(null);
    setDraftSavedAt(null);
    setSavedJustNow(false);
    setTouched({});

    if (editingOS) {
      const ck = (editingOS.checklist_entrada ?? {}) as OSChecklist;
      setClienteId(editingOS.cliente_id);
      setModelo(editingOS.equipamento);
      setCor(editingOS.cor_aparelho ?? '');
      setEstadoFisico(editingOS.estado_fisico ?? '');
      setNumeroSerie(editingOS.numero_serie ?? '');
      setChip(Boolean(ck.chip));
      setCartaoMemoria(Boolean(ck.cartaoMemoria));
      setCapa(Boolean(ck.capa));
      setRelato(editingOS.defeito_relatado);
      setStatus(editingOS.status);
      setDataEntrada(editingOS.data_entrada);
      setDataPrevisao(editingOS.data_previsao ?? '');
      setDataEntrega(editingOS.data_entrega ?? '');
      setDescontoInput(
        editingOS.desconto > 0 ? formatInputMoney(Number(editingOS.desconto)) : ''
      );
      setObservacaoCliente(editingOS.observacoes_cliente ?? '');
      setAnotacoesInternas(editingOS.anotacoes_internas ?? '');

      const fp = (editingOS.forma_pagamento as FormaPagamentoOS | undefined) ?? 'pix';
      setFormaPagamento(
        FORMA_PAGAMENTO_OPTIONS.some((o) => o.value === fp) ? fp : 'pix'
      );
      const vp =
        editingOS.valor_pago != null
          ? Number(editingOS.valor_pago)
          : fp === 'dinheiro_prazo'
            ? 0
            : Number(editingOS.valor_total || 0);
      setValorPagoInput(vp > 0 ? formatInputMoney(vp) : '');
      const parsedParcelas = parseParcelasOS(editingOS.parcelas);
      setParcelas(
        parsedParcelas.map((p, idx) => ({
          key: `parc-${idx}-${Date.now()}`,
          valor: formatInputMoney(p.valor),
          data_vencimento: p.data_vencimento,
          pago: Boolean(p.pago),
        }))
      );
      setQtdParcelas(parsedParcelas.length > 0 ? parsedParcelas.length : 2);
      setPrimeiroVencimento(
        parsedParcelas[0]?.data_vencimento ?? addMonthsIso(todayIsoDate(), 1)
      );

      setItens(
        editingItens.map((it) => ({
          key: it.id,
          id: it.id,
          tipo: it.tipo,
          descricao: it.descricao,
          quantidade: it.quantidade,
          preco_unitario: formatInputMoney(Number(it.preco_unitario)),
          custo_unitario: formatInputMoney(Number(it.custo_unitario)),
          fornecedor_id: it.fornecedor_id ?? '',
          data_compra_peca: it.data_compra_peca ?? '',
          possui_garantia: it.possui_garantia,
          dias_garantia: String(it.dias_garantia || 90),
          lancamento_custo_id: it.lancamento_custo_id,
        }))
      );
    } else {
      // Restaura rascunho se existir
      let restored: OSFormDraft | null = null;
      try {
        const raw = localStorage.getItem(getDraftKey(lojaId));
        if (raw) {
          restored = JSON.parse(raw) as OSFormDraft;
        }
      } catch {
        restored = null;
      }

      if (restored && (restored.modelo || restored.relato || restored.clienteId)) {
        setClienteId(restored.clienteId || '');
        setModelo(restored.modelo || '');
        setCor(restored.cor || '');
        setEstadoFisico(restored.estadoFisico || '');
        setNumeroSerie(restored.numeroSerie || '');
        setChip(Boolean(restored.chip));
        setCartaoMemoria(Boolean(restored.cartaoMemoria));
        setCapa(Boolean(restored.capa));
        setRelato(restored.relato || '');
        setDataPrevisao(restored.dataPrevisao || '');
        setDescontoInput(restored.descontoInput || '');
        setObservacaoCliente(restored.observacaoCliente || '');
        setAnotacoesInternas(restored.anotacoesInternas || '');
        setItens(Array.isArray(restored.itens) ? restored.itens : []);
        setInlineToast('Rascunho anterior restaurado automaticamente.');
      } else {
        setClienteId('');
        setModelo('');
        setCor('');
        setEstadoFisico('');
        setNumeroSerie('');
        setChip(false);
        setCartaoMemoria(false);
        setCapa(false);
        setRelato('');
        setDataPrevisao('');
        setDescontoInput('');
        setObservacaoCliente('');
        setAnotacoesInternas('');
        setItens([]);
        setInlineToast(null);
      }

      setStatus('aberta');
      setDataEntrada(todayIsoDate());
      setDataEntrega('');
      setFormaPagamento('pix');
      setValorPagoInput('');
      setQtdParcelas(2);
      setPrimeiroVencimento(addMonthsIso(todayIsoDate(), 1));
      setParcelas([]);
    }

    setFormError(null);
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, editingOS, editingItens, lojaId]);

  // Salvar rascunho automaticamente para nova OS (nunca grava no banco sem clique)
  useEffect(() => {
    if (!open || editingOS) return;
    const hasContent =
      Boolean(clienteId) ||
      Boolean(modelo.trim()) ||
      Boolean(cor.trim()) ||
      Boolean(estadoFisico.trim()) ||
      Boolean(relato.trim()) ||
      itens.length > 0;
    if (!hasContent) return;

    const timer = window.setTimeout(() => {
      const draft: OSFormDraft = {
        clienteId,
        modelo,
        cor,
        estadoFisico,
        numeroSerie,
        chip,
        cartaoMemoria,
        capa,
        relato,
        dataPrevisao,
        descontoInput,
        observacaoCliente,
        anotacoesInternas,
        itens,
      };
      try {
        localStorage.setItem(getDraftKey(lojaId), JSON.stringify(draft));
        const now = new Date();
        setDraftSavedAt(
          `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
        );
      } catch {
        // ignora falha de storage
      }
    }, 600);

    return () => window.clearTimeout(timer);
  }, [
    open,
    editingOS,
    lojaId,
    clienteId,
    modelo,
    cor,
    estadoFisico,
    numeroSerie,
    chip,
    cartaoMemoria,
    capa,
    relato,
    dataPrevisao,
    descontoInput,
    observacaoCliente,
    anotacoesInternas,
    itens,
  ]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(getDraftKey(lojaId));
    } catch {
      // ignora
    }
    setDraftSavedAt(null);
  };

  const totais = useMemo(() => {
    let maoObra = 0;
    let pecas = 0;
    let custoTotal = 0;

    for (const item of itens) {
      const preco = parseCurrencyInput(item.preco_unitario);
      const custo = parseCurrencyInput(item.custo_unitario);
      const pVal = Number.isNaN(preco) ? 0 : preco * item.quantidade;
      const cVal = Number.isNaN(custo) ? 0 : custo * item.quantidade;
      custoTotal += cVal;
      if (cVal > 0 || item.tipo === 'peca') {
        pecas += pVal;
      } else {
        maoObra += pVal;
      }
    }

    const subtotal = maoObra + pecas;
    const desc = descontoInput.trim() ? parseCurrencyInput(descontoInput) : 0;
    const desconto = !Number.isNaN(desc) ? Math.min(subtotal, desc) : 0;
    const total = Math.max(0, Math.round((subtotal - desconto) * 100) / 100);
    const lucro = Math.round((total - custoTotal) * 100) / 100;

    return { maoObra, pecas, subtotal, desconto, total, custoTotal, lucro };
  }, [itens, descontoInput]);

  const valorPagoParsed = useMemo(() => {
    if (!valorPagoInput.trim()) return 0;
    const parsed = parseCurrencyInput(valorPagoInput);
    return Number.isNaN(parsed) || parsed < 0 ? 0 : Math.round(parsed * 100) / 100;
  }, [valorPagoInput]);

  const saldoRestante = useMemo(() => {
    return Math.max(0, Math.round((totais.total - valorPagoParsed) * 100) / 100);
  }, [totais.total, valorPagoParsed]);

  const somaParcelas = useMemo(() => {
    return (
      Math.round(
        parcelas.reduce((acc, p) => {
          const val = parseCurrencyInput(p.valor);
          return acc + (Number.isNaN(val) ? 0 : val);
        }, 0) * 100
      ) / 100
    );
  }, [parcelas]);

  const gerarParcelas = (countOverride?: number) => {
    const n = Math.max(1, Math.min(12, countOverride ?? qtdParcelas));
    const baseValor = saldoRestante > 0 ? saldoRestante : totais.total;
    if (baseValor <= 0) {
      setParcelas([]);
      return;
    }
    const baseIso = primeiroVencimento || addMonthsIso(todayIsoDate(), 1);
    const valorBase = Math.floor((baseValor / n) * 100) / 100;
    const resto = Math.round((baseValor - valorBase * n) * 100) / 100;

    const novas: DraftParcela[] = Array.from({ length: n }, (_, idx) => ({
      key: `parc-${Date.now()}-${idx}`,
      valor: formatInputMoney(idx === n - 1 ? valorBase + resto : valorBase),
      data_vencimento: addMonthsIso(baseIso, idx),
      pago: false,
    }));
    triggerHaptic(10);
    setParcelas(novas);
  };

  const addParcelaManual = () => {
    triggerHaptic(10);
    const lastDate =
      parcelas[parcelas.length - 1]?.data_vencimento ??
      primeiroVencimento ??
      todayIsoDate();
    setParcelas((prev) => [
      ...prev,
      {
        key: `parc-${Date.now()}-${prev.length}`,
        valor: '0,00',
        data_vencimento: addMonthsIso(lastDate, 1),
        pago: false,
      },
    ]);
  };

  // Cadastro rápido de cliente sem sair do modal
  const createClienteMutation = useMutation({
    mutationFn: async () => {
      if (!lojaId) throw new Error('Loja não identificada');
      const nome = novoClienteNome.trim();
      if (nome.length < 2) {
        throw new Error('Informe o nome completo do cliente.');
      }
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('clientes')
        .insert({
          loja_id: lojaId,
          nome,
          telefone: novoClienteTelefone.trim() || null,
        })
        .select('*')
        .single();

      if (error) {
        if (error.code === '23505') {
          throw new Error('Já existe um cliente cadastrado com esse nome ou telefone.');
        }
        throw new Error(error.message);
      }
      return data as Cliente;
    },
    onSuccess: async (clienteCriado) => {
      triggerHaptic(15);
      setExtraClientes((prev) => [...prev, clienteCriado]);
      setClienteId(clienteCriado.id);
      setNovoClienteOpen(false);
      setNovoClienteNome('');
      setNovoClienteTelefone('');
      setNovoClienteErro(null);
      setInlineToast(`Cliente "${clienteCriado.nome}" cadastrado e selecionado.`);
      await queryClient.invalidateQueries({ queryKey: ['clientes', lojaId] });
    },
    onError: (err) => {
      setNovoClienteErro(
        err instanceof Error ? err.message : 'Não foi possível cadastrar o cliente.'
      );
    },
  });

  const addItem = () => {
    triggerHaptic(10);
    setItens((prev) => [
      ...prev,
      {
        key: `item-${Date.now()}-${prev.length}`,
        tipo: prev.length === 0 ? 'servico' : 'peca',
        descricao: '',
        quantidade: 1,
        preco_unitario: '',
        custo_unitario: '',
        fornecedor_id: '',
        data_compra_peca: todayIsoDate(),
        possui_garantia: true,
        dias_garantia: '90',
        lancamento_custo_id: null,
      },
    ]);
  };

  // Botão de 1 clique para lançar custo da peça no Financeiro
  const lancarCustoMutation = useMutation({
    mutationFn: async (itemId: string) => {
      setLaunchingItemId(itemId);
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('lancar_custo_peca_os', {
        p_os_servico_item_id: itemId,
        p_status_pagamento: 'pendente',
        p_data_vencimento: todayIsoDate(),
      });
      if (error) throw new Error(error.message);
      const lancId =
        data && typeof data === 'object' && 'lancamento_id' in data
          ? String((data as { lancamento_id: unknown }).lancamento_id)
          : 'lancado';
      const jaLancado =
        data && typeof data === 'object' && 'ja_lancado' in data
          ? Boolean((data as { ja_lancado: unknown }).ja_lancado)
          : false;
      return { itemId, lancId, jaLancado };
    },
    onSuccess: async ({ itemId, lancId, jaLancado }) => {
      triggerHaptic(15);
      setItens((prev) =>
        prev.map((i) =>
          i.id === itemId ? { ...i, lancamento_custo_id: lancId } : i
        )
      );
      setInlineToast(
        jaLancado
          ? 'Este custo já estava lançado no Financeiro.'
          : 'Custo da peça lançado no Financeiro com sucesso!'
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['os_servicos_itens', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['lancamentos_financeiros', lojaId] }),
      ]);
    },
    onError: () => {
      setFormError('Não foi possível lançar o custo da peça no Financeiro.');
    },
    onSettled: () => {
      setLaunchingItemId(null);
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!lojaId || !perfil) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();

      // Garantia global baseada no maior prazo dos itens, contada a partir da entrega
      const maxGarantiaDias = itens.reduce((max, item) => {
        if (!item.possui_garantia) return max;
        const d = Number.parseInt(item.dias_garantia, 10);
        return Number.isInteger(d) && d > max ? d : max;
      }, 0);

      const finalDataEntrega =
        status === 'entregue' ? dataEntrega || todayIsoDate() : dataEntrega || null;
      const dataFimGarantia =
        finalDataEntrega && maxGarantiaDias > 0
          ? addDaysIso(finalDataEntrega, maxGarantiaDias)
          : null;

      const checklist: Json = { chip, cartaoMemoria, capa };

      const basePayload = {
        cliente_id: clienteId,
        equipamento: modelo.trim(),
        cor_aparelho: cor.trim() || null,
        estado_fisico: estadoFisico.trim() || null,
        numero_serie: numeroSerie.trim() || null,
        defeito_relatado: relato.trim(),
        checklist_entrada: checklist,
        status,
        data_entrada: dataEntrada,
        data_previsao: dataPrevisao || null,
        data_entrega: finalDataEntrega,
        possui_garantia: maxGarantiaDias > 0,
        dias_garantia: maxGarantiaDias,
        data_fim_garantia: dataFimGarantia,
        valor_mao_obra: totais.maoObra,
        valor_pecas: totais.pecas,
        desconto: totais.desconto,
        valor_total: totais.total,
        observacoes_cliente: observacaoCliente.trim() || null,
        anotacoes_internas: anotacoesInternas.trim() || null,
      };

      let osId = editingOS?.id ?? '';
      let osCodigo = editingOS?.codigo ?? '';
      const isNewOS = !editingOS;

      if (editingOS) {
        const { error } = await supabase
          .from('ordens_servico')
          .update(basePayload)
          .eq('id', editingOS.id)
          .eq('loja_id', lojaId);
        if (error) throw new Error(error.message);
      } else {
        osId = generateUUID();
        const { data: codigo, error: codeErr } = await supabase.rpc(
          'reservar_codigo_servico',
          {
            p_os_id: osId,
            p_data_entrada: dataEntrada,
          }
        );
        if (codeErr || !codigo) {
          throw new Error(codeErr?.message || 'Erro ao reservar código único da OS');
        }
        osCodigo = codigo;

        const { error: osErr } = await supabase.from('ordens_servico').insert({
          id: osId,
          loja_id: lojaId,
          codigo: osCodigo,
          criado_por: perfil.id,
          ...basePayload,
        });
        if (osErr) throw new Error(osErr.message);
      }

      // Sincroniza itens preservando itens já lançados no financeiro
      const existingIds = new Set(editingItens.map((i) => i.id));
      const keptIds = new Set(itens.filter((i) => i.id).map((i) => i.id as string));

      for (const old of editingItens) {
        if (!keptIds.has(old.id) && !old.lancamento_custo_id) {
          await supabase
            .from('os_servicos_itens')
            .delete()
            .eq('id', old.id)
            .eq('loja_id', lojaId);
        }
      }

      for (const item of itens) {
        const preco = parseCurrencyInput(item.preco_unitario);
        const custo = parseCurrencyInput(item.custo_unitario);
        const pUnit = Number.isNaN(preco) ? 0 : preco;
        const cUnit = Number.isNaN(custo) ? 0 : custo;
        const diasG = item.possui_garantia
          ? Math.max(0, Number.parseInt(item.dias_garantia, 10) || 0)
          : 0;
        const tipoFinal: 'servico' | 'peca' = cUnit > 0 ? 'peca' : item.tipo;

        const rowPayload = {
          tipo: tipoFinal,
          descricao: item.descricao.trim(),
          quantidade: item.quantidade,
          preco_unitario: pUnit,
          custo_unitario: cUnit,
          valor_total: Math.round(pUnit * item.quantidade * 100) / 100,
          fornecedor_id: item.fornecedor_id || null,
          data_compra_peca: item.data_compra_peca || null,
          possui_garantia: item.possui_garantia && diasG > 0,
          dias_garantia: item.possui_garantia ? diasG : 0,
        };

        if (item.id && existingIds.has(item.id)) {
          await supabase
            .from('os_servicos_itens')
            .update(rowPayload)
            .eq('id', item.id)
            .eq('loja_id', lojaId);
        } else {
          await supabase.from('os_servicos_itens').insert({
            loja_id: lojaId,
            ordem_servico_id: osId,
            ...rowPayload,
          });
        }
      }

      // Ao criar uma nova OS, cria automaticamente uma tarefa vinculada
      if (isNewOS) {
        const clienteNome =
          allClientes.find((c) => c.id === clienteId)?.nome || 'Cliente';
        const supabaseUntyped = supabase as unknown as {
          from: (table: string) => {
            insert: (payload: Record<string, unknown>) => Promise<{
              error: { code?: string; message?: string } | null;
            }>;
          };
        };
        const { error: taskErr } = await supabaseUntyped.from('tarefas').insert({
          loja_id: lojaId,
          titulo: `OS ${osCodigo} — ${modelo.trim()}`,
          descricao: `Cliente: ${clienteNome} • Relato: ${relato.trim()}`.slice(0, 500),
          prioridade: 'media',
          status: 'pendente',
          data_vencimento: dataPrevisao || dataEntrada,
          criado_por: perfil.id,
          origem: 'os',
          os_id: osId,
        });
        if (taskErr && taskErr.code !== '23505') {
          console.warn('Não foi possível criar tarefa automática da OS:', taskErr.message);
        }
      }

      // Quando o status for Entregue, registra pagamento e lança no Financeiro
      let financeiroAviso = '';
      if (status === 'entregue') {
        const parcelasPayload: ParcelaOS[] =
          formaPagamento === 'dinheiro_prazo'
            ? parcelas.map((p) => {
                const v = parseCurrencyInput(p.valor);
                return {
                  valor: Number.isNaN(v) ? 0 : Math.round(v * 100) / 100,
                  data_vencimento: p.data_vencimento,
                  pago: Boolean(p.pago),
                  data_pagamento: p.pago ? finalDataEntrega : null,
                };
              })
            : [];

        const valorPagoFinal =
          formaPagamento === 'dinheiro_prazo'
            ? valorPagoParsed
            : formaPagamento === 'misto'
              ? valorPagoParsed || totais.total
              : totais.total;

        const rpcClient = supabase as unknown as {
          rpc: (
            fn: string,
            args: Record<string, unknown>
          ) => Promise<{
            data: { ja_lancado?: boolean; lancamentos_criados?: number } | null;
            error: { message: string } | null;
          }>;
        };

        const { data: rpcData, error: rpcErr } = await rpcClient.rpc(
          'entregar_os_com_pagamento',
          {
            p_os_id: osId,
            p_forma_pagamento: formaPagamento,
            p_data_entrega: finalDataEntrega,
            p_valor_pago: valorPagoFinal,
            p_parcelas: parcelasPayload,
            p_cartao_id: null,
          }
        );

        if (rpcErr) {
          throw new Error(`OS salva, mas houve erro ao lançar pagamento: ${rpcErr.message}`);
        }

        if (rpcData?.ja_lancado) {
          financeiroAviso = ' Pagamento já estava registrado no Financeiro.';
        } else if ((rpcData?.lancamentos_criados ?? 0) > 0) {
          financeiroAviso = ' Pagamento lançado automaticamente no Financeiro.';
        }
      }

      return { isNewOS, financeiroAviso };
    },
    onSuccess: async ({ isNewOS, financeiroAviso }) => {
      triggerHaptic(15);
      if (isNewOS) clearDraft();
      setSavedJustNow(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ordens_servico', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['os_servicos_itens', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['clientes', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['tarefas', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['lancamentos_financeiros', lojaId] }),
      ]);
      const clienteNome =
        allClientes.find((c) => c.id === clienteId)?.nome || 'Cliente';
      const resumoEntrega =
        status === 'entregue'
          ? `OS entregue para ${clienteNome} (${formatCurrencyBRL(totais.total)} • ${getFormaPagamentoLabel(formaPagamento)}).${financeiroAviso}`
          : isNewOS
            ? `OS criada para ${clienteNome} e adicionada em Tarefas.${financeiroAviso}`
            : `Ordem de serviço de ${clienteNome} atualizada com sucesso.${financeiroAviso}`;
      window.setTimeout(() => {
        onSaved(resumoEntrega);
        onClose();
      }, 280);
    },
    onError: (err) => {
      setFormError(
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível salvar a ordem de serviço. Verifique os dados.'
      );
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    setTouched({
      clienteId: true,
      modelo: true,
      cor: true,
      estadoFisico: true,
      relato: true,
    });
    if (!clienteId) {
      setFormError('Selecione ou cadastre um cliente para abrir a OS.');
      return;
    }
    if (!modelo.trim() || !cor.trim() || !estadoFisico.trim() || !relato.trim()) {
      setFormError(
        'Preencha os dados obrigatórios do aparelho: modelo, cor, estado físico e relato.'
      );
      return;
    }

    // Se o status for Recebido (aberta), não exige serviço/peça cadastrado
    if (status !== 'aberta' && itens.length === 0) {
      setFormError(
        'Adicione pelo menos um serviço ou peça antes de avançar o status da OS.'
      );
      return;
    }
    if (itens.some((i) => i.descricao.trim().length < 2)) {
      setFormError('Preencha a descrição de todos os serviços/peças adicionados.');
      return;
    }

    if (status === 'entregue' && formaPagamento === 'dinheiro_prazo' && saldoRestante > 0) {
      if (parcelas.length === 0) {
        setFormError(
          'Para pagamento em dinheiro à prazo, gere ou adicione as parcelas.'
        );
        return;
      }
      if (parcelas.some((p) => !p.data_vencimento)) {
        setFormError('Informe a data de vencimento de todas as parcelas.');
        return;
      }
      if (Math.abs(somaParcelas - saldoRestante) > 0.05) {
        setFormError(
          `A soma das parcelas (${formatCurrencyBRL(somaParcelas)}) precisa fechar com o saldo restante (${formatCurrencyBRL(saldoRestante)}).`
        );
        return;
      }
    }

    saveMutation.mutate();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-canvas text-ink-primary sm:items-center sm:justify-center sm:bg-ink-primary/45 sm:p-4 sm:backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={editingOS ? 'Editar Ordem de Serviço' : 'Nova Ordem de Serviço'}
    >
      <div className="flex h-[100dvh] w-full flex-col bg-surface sm:h-[92dvh] sm:max-w-5xl sm:overflow-hidden sm:rounded-outer sm:border sm:border-rest sm:shadow-2xl">
        <header
          className="flex shrink-0 items-center justify-between gap-3 border-b border-rest bg-elevated px-4 py-3 sm:px-6"
          style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top, 0px))' }}
        >
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold">
              {editingOS ? `Editar OS ${editingOS.codigo}` : 'Nova Ordem de Serviço'}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
              <span>Checklist do aparelho • garantia contada a partir da entrega</span>
              {draftSavedAt && !editingOS ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rest bg-brand-soft/60 px-2 py-0.5 text-[11px] font-medium text-brand-hover">
                  Rascunho salvo automaticamente ({draftSavedAt})
                  <button
                    type="button"
                    onClick={() => {
                      clearDraft();
                      setClienteId('');
                      setModelo('');
                      setCor('');
                      setEstadoFisico('');
                      setNumeroSerie('');
                      setChip(false);
                      setCartaoMemoria(false);
                      setCapa(false);
                      setRelato('');
                      setDescontoInput('');
                      setObservacaoCliente('');
                      setAnotacoesInternas('');
                      setItens([]);
                      setTouched({});
                      setFormError(null);
                      setDraftSavedAt(null);
                    }}
                    className="inline-flex items-center gap-0.5 font-semibold underline hover:text-danger"
                  >
                    <RotateCcw aria-hidden="true" className="h-3 w-3" />
                    Descartar
                  </button>
                </span>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-inner-compact border border-rest bg-surface text-ink-secondary transition-transform active:scale-95 hover:bg-brand-soft"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </header>

        <form
          id="os-form"
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6"
        >
          {inlineToast ? (
            <BadgeStatus
              variant="success"
              label={inlineToast}
              className="w-full justify-start rounded-inner py-2"
            />
          ) : null}

          {/* Cliente + Status */}
          <section className="space-y-3 rounded-inner border border-rest bg-elevated p-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="os-cli" className="text-xs font-semibold">
                    Cliente *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      setNovoClienteErro(null);
                      setNovoClienteOpen((prev) => !prev);
                    }}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-inner-compact border border-rest bg-brand-soft px-2.5 text-xs font-semibold text-brand-hover transition-transform active:scale-95 hover:bg-brand hover:text-white"
                  >
                    <UserPlus aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>{novoClienteOpen ? 'Fechar novo cliente' : 'Novo cliente'}</span>
                  </button>
                </div>

                <select
                  id="os-cli"
                  value={clienteId}
                  onBlur={() => markTouched('clienteId')}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__novo__') {
                      setNovoClienteErro(null);
                      setNovoClienteOpen(true);
                      return;
                    }
                    setClienteId(val);
                    if (val && formError) setFormError(null);
                  }}
                  aria-invalid={Boolean(touched.clienteId && fieldErrors.clienteId)}
                  className={`min-h-[48px] w-full rounded-inner border bg-surface px-3 text-sm focus:outline-none ${
                    touched.clienteId && fieldErrors.clienteId
                      ? 'border-danger'
                      : 'border-rest focus:border-focus'
                  }`}
                >
                  <option value="">Selecione um cliente...</option>
                  <option value="__novo__">+ Adicionar novo cliente...</option>
                  {allClientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                      {c.telefone ? ` (${c.telefone})` : ''}
                    </option>
                  ))}
                </select>
                {touched.clienteId && fieldErrors.clienteId ? (
                  <p className="mt-1 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                    <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    {fieldErrors.clienteId}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="os-status" className="mb-1 block text-xs font-semibold">
                  Status da OS
                </label>
                <select
                  id="os-status"
                  value={status}
                  onChange={(e) => {
                    const next = e.target.value as StatusOrdemServico;
                    setStatus(next);
                    if (next === 'entregue') {
                      if (!dataEntrega) setDataEntrega(todayIsoDate());
                      if (
                        formaPagamento !== 'dinheiro_prazo' &&
                        !valorPagoInput.trim() &&
                        totais.total > 0
                      ) {
                        setValorPagoInput(formatInputMoney(totais.total));
                      }
                    }
                  }}
                  className="min-h-[48px] w-full rounded-inner border border-rest bg-surface px-3 text-sm"
                >
                  {OS_STATUS_FLOW.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Cadastro rápido de cliente sem sair do formulário */}
            {novoClienteOpen ? (
              <div className="space-y-3 rounded-inner border border-focus bg-surface p-3.5">
                <p className="text-xs font-bold uppercase tracking-wide text-brand-hover">
                  Cadastrar novo cliente
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="novo-cli-nome"
                      className="mb-1 block text-[11px] font-semibold text-ink-secondary"
                    >
                      Nome do cliente *
                    </label>
                    <input
                      id="novo-cli-nome"
                      type="text"
                      value={novoClienteNome}
                      onChange={(e) => {
                        setNovoClienteNome(e.target.value);
                        if (novoClienteErro) setNovoClienteErro(null);
                      }}
                      placeholder="Ex.: Maria Silva"
                      className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-elevated px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="novo-cli-tel"
                      className="mb-1 block text-[11px] font-semibold text-ink-secondary"
                    >
                      Telefone / WhatsApp (opcional)
                    </label>
                    <input
                      id="novo-cli-tel"
                      type="tel"
                      value={novoClienteTelefone}
                      onChange={(e) => setNovoClienteTelefone(e.target.value)}
                      placeholder="Ex.: (79) 99999-0000"
                      className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-elevated px-3 text-sm"
                    />
                  </div>
                </div>

                {novoClienteErro ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {novoClienteErro}
                  </p>
                ) : null}

                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNovoClienteOpen(false);
                      setNovoClienteErro(null);
                    }}
                    className="min-h-[40px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold text-ink-secondary"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={createClienteMutation.isPending}
                    onClick={() => createClienteMutation.mutate()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-inner-compact bg-brand px-4 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-brand-hover disabled:opacity-60"
                  >
                    {createClienteMutation.isPending ? (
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
          </section>

          {/* Pagamento na entrega (exibido quando status === 'entregue') */}
          {status === 'entregue' ? (
            <section className="space-y-3 rounded-inner border border-focus bg-brand-soft/45 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-brand-hover">
                  <CreditCard aria-hidden="true" className="h-4 w-4" />
                  <span>Pagamento na entrega</span>
                </h3>
                {pagamentoJaLancado ? (
                  <BadgeStatus
                    variant="success"
                    label="Pagamento já lançado no Financeiro"
                  />
                ) : (
                  <span className="text-[11px] font-medium text-ink-secondary">
                    Lançado automaticamente no Financeiro ao salvar
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="os-forma-pgto"
                    className="mb-1 block text-xs font-semibold"
                  >
                    Forma de pagamento *
                  </label>
                  <select
                    id="os-forma-pgto"
                    value={formaPagamento}
                    onChange={(e) => {
                      const next = e.target.value as FormaPagamentoOS;
                      setFormaPagamento(next);
                      if (next === 'dinheiro_prazo') {
                        setValorPagoInput('0,00');
                        if (parcelas.length === 0 && totais.total > 0) {
                          const baseIso =
                            primeiroVencimento || addMonthsIso(todayIsoDate(), 1);
                          const valorBase =
                            Math.floor((totais.total / qtdParcelas) * 100) / 100;
                          const resto =
                            Math.round((totais.total - valorBase * qtdParcelas) * 100) /
                            100;
                          setParcelas(
                            Array.from({ length: qtdParcelas }, (_, idx) => ({
                              key: `parc-${Date.now()}-${idx}`,
                              valor: formatInputMoney(
                                idx === qtdParcelas - 1 ? valorBase + resto : valorBase
                              ),
                              data_vencimento: addMonthsIso(baseIso, idx),
                              pago: false,
                            }))
                          );
                        }
                      } else {
                        setValorPagoInput(
                          totais.total > 0 ? formatInputMoney(totais.total) : ''
                        );
                      }
                    }}
                    className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-sm"
                  >
                    {FORMA_PAGAMENTO_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="os-valor-pago"
                    className="mb-1 block text-xs font-semibold"
                  >
                    {formaPagamento === 'dinheiro_prazo'
                      ? 'Entrada paga (R$)'
                      : 'Valor pago (R$)'}
                  </label>
                  <input
                    id="os-valor-pago"
                    type="text"
                    inputMode="decimal"
                    value={valorPagoInput}
                    onChange={(e) => setValorPagoInput(e.target.value)}
                    placeholder={formatInputMoney(totais.total)}
                    className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-sm"
                  />
                </div>
              </div>

              {formaPagamento === 'dinheiro_prazo' ? (
                <div className="space-y-3 rounded-inner-compact border border-rest bg-surface p-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <div>
                      <label
                        htmlFor="os-qtd-parc"
                        className="mb-1 block text-[11px] font-semibold text-ink-secondary"
                      >
                        Parcelas
                      </label>
                      <input
                        id="os-qtd-parc"
                        type="number"
                        min={1}
                        max={12}
                        value={qtdParcelas}
                        onChange={(e) =>
                          setQtdParcelas(
                            Math.max(1, Math.min(12, Number(e.target.value) || 1))
                          )
                        }
                        className="tabular-value min-h-[40px] w-20 rounded-inner-compact border border-rest bg-elevated px-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="os-prim-venc"
                        className="mb-1 block text-[11px] font-semibold text-ink-secondary"
                      >
                        1º vencimento
                      </label>
                      <input
                        id="os-prim-venc"
                        type="date"
                        value={primeiroVencimento}
                        onChange={(e) => setPrimeiroVencimento(e.target.value)}
                        className="tabular-value min-h-[40px] rounded-inner-compact border border-rest bg-elevated px-2.5 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => gerarParcelas()}
                      className="min-h-[40px] rounded-inner-compact bg-brand px-3.5 text-xs font-semibold text-white transition-transform active:scale-95 hover:bg-brand-hover"
                    >
                      Gerar parcelas
                    </button>
                    <button
                      type="button"
                      onClick={addParcelaManual}
                      className="min-h-[40px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold text-ink-primary hover:bg-brand-soft"
                    >
                      + Parcela
                    </button>
                  </div>

                  {parcelas.length > 0 ? (
                    <div className="space-y-2">
                      {parcelas.map((parc, idx) => (
                        <div
                          key={parc.key}
                          className="grid grid-cols-1 gap-2 rounded-inner-compact border border-rest bg-elevated p-2.5 sm:grid-cols-12 sm:items-center"
                        >
                          <span className="text-xs font-bold text-ink-secondary sm:col-span-2">
                            Parcela {idx + 1}/{parcelas.length}
                          </span>
                          <div className="flex items-center gap-1.5 sm:col-span-4">
                            <Calendar
                              aria-hidden="true"
                              className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
                            />
                            <input
                              type="date"
                              aria-label={`Vencimento da parcela ${idx + 1}`}
                              value={parc.data_vencimento}
                              onChange={(e) =>
                                setParcelas((prev) =>
                                  prev.map((p) =>
                                    p.key === parc.key
                                      ? { ...p, data_vencimento: e.target.value }
                                      : p
                                  )
                                )
                              }
                              className="tabular-value min-h-[38px] w-full rounded-inner-compact border border-rest bg-surface px-2 text-xs"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`Valor da parcela ${idx + 1}`}
                              value={parc.valor}
                              onChange={(e) =>
                                setParcelas((prev) =>
                                  prev.map((p) =>
                                    p.key === parc.key
                                      ? { ...p, valor: e.target.value }
                                      : p
                                  )
                                )
                              }
                              className="tabular-value min-h-[38px] w-full rounded-inner-compact border border-rest bg-surface px-2 text-xs"
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 sm:col-span-3 sm:justify-end">
                            <label className="flex items-center gap-1.5 text-xs font-medium">
                              <input
                                type="checkbox"
                                checked={parc.pago}
                                onChange={(e) =>
                                  setParcelas((prev) =>
                                    prev.map((p) =>
                                      p.key === parc.key
                                        ? { ...p, pago: e.target.checked }
                                        : p
                                    )
                                  )
                                }
                                className="h-4 w-4 accent-brand"
                              />
                              <span>Pago</span>
                            </label>
                            <button
                              type="button"
                              aria-label={`Remover parcela ${idx + 1}`}
                              onClick={() =>
                                setParcelas((prev) =>
                                  prev.filter((p) => p.key !== parc.key)
                                )
                              }
                              className="flex h-9 w-9 items-center justify-center rounded-inner-compact border border-rest bg-surface text-danger hover:bg-danger-soft"
                            >
                              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rest pt-2 text-xs">
                        <span className="text-ink-secondary">
                          Saldo a parcelar:{' '}
                          <strong className="tabular-value text-ink-primary">
                            {formatCurrencyBRL(saldoRestante)}
                          </strong>
                        </span>
                        <span
                          className={`tabular-value font-semibold ${
                            Math.abs(somaParcelas - saldoRestante) > 0.05
                              ? 'text-danger'
                              : 'text-success'
                          }`}
                        >
                          Soma das parcelas: {formatCurrencyBRL(somaParcelas)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-ink-secondary">
                      Clique em <strong>Gerar parcelas</strong> para dividir o valor de{' '}
                      <span className="tabular-value font-semibold">
                        {formatCurrencyBRL(saldoRestante)}
                      </span>{' '}
                      com vencimentos mensais (ex.: a partir de{' '}
                      {formatDateBR(primeiroVencimento)}).
                    </p>
                  )}
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Dados obrigatórios do aparelho + Checklist */}
          <section className="space-y-3 rounded-inner border border-rest bg-elevated p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-brand-hover">
              Dados do aparelho e checklist obrigatório
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="os-modelo" className="mb-1 block text-xs font-semibold">
                  Modelo *
                </label>
                <input
                  id="os-modelo"
                  type="text"
                  value={modelo}
                  onBlur={() => markTouched('modelo')}
                  onChange={(e) => setModelo(e.target.value)}
                  placeholder="Ex.: iPhone 13 128GB"
                  aria-invalid={Boolean(touched.modelo && fieldErrors.modelo)}
                  className={`min-h-[44px] w-full rounded-inner-compact border bg-surface px-3 text-sm focus:outline-none ${
                    touched.modelo && fieldErrors.modelo
                      ? 'border-danger'
                      : 'border-rest focus:border-focus'
                  }`}
                />
                {touched.modelo && fieldErrors.modelo ? (
                  <p className="mt-1 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                    <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    {fieldErrors.modelo}
                  </p>
                ) : null}
              </div>
              <div>
                <label htmlFor="os-cor" className="mb-1 block text-xs font-semibold">
                  Cor *
                </label>
                <input
                  id="os-cor"
                  type="text"
                  value={cor}
                  onBlur={() => markTouched('cor')}
                  onChange={(e) => setCor(e.target.value)}
                  placeholder="Ex.: Preto"
                  aria-invalid={Boolean(touched.cor && fieldErrors.cor)}
                  className={`min-h-[44px] w-full rounded-inner-compact border bg-surface px-3 text-sm focus:outline-none ${
                    touched.cor && fieldErrors.cor
                      ? 'border-danger'
                      : 'border-rest focus:border-focus'
                  }`}
                />
                {touched.cor && fieldErrors.cor ? (
                  <p className="mt-1 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                    <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    {fieldErrors.cor}
                  </p>
                ) : null}
              </div>
              <div>
                <label htmlFor="os-serie" className="mb-1 block text-xs font-semibold">
                  IMEI / Nº de série
                </label>
                <input
                  id="os-serie"
                  type="text"
                  value={numeroSerie}
                  onChange={(e) => setNumeroSerie(e.target.value)}
                  placeholder="Opcional"
                  className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="os-estado" className="mb-1 block text-xs font-semibold">
                Estado físico *
              </label>
              <input
                id="os-estado"
                type="text"
                value={estadoFisico}
                onBlur={() => markTouched('estadoFisico')}
                onChange={(e) => setEstadoFisico(e.target.value)}
                placeholder="Ex.: Tela trincada, marcas laterais..."
                aria-invalid={Boolean(touched.estadoFisico && fieldErrors.estadoFisico)}
                className={`min-h-[44px] w-full rounded-inner-compact border bg-surface px-3 text-sm focus:outline-none ${
                  touched.estadoFisico && fieldErrors.estadoFisico
                    ? 'border-danger'
                    : 'border-rest focus:border-focus'
                }`}
              />
              {touched.estadoFisico && fieldErrors.estadoFisico ? (
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                  <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  {fieldErrors.estadoFisico}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Chip', checked: chip, toggle: setChip },
                { label: 'Cartão memória', checked: cartaoMemoria, toggle: setCartaoMemoria },
                { label: 'Capa', checked: capa, toggle: setCapa },
              ].map((ck) => (
                <label
                  key={ck.label}
                  className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-inner-compact border border-rest bg-surface px-2 text-xs font-semibold"
                >
                  <input
                    type="checkbox"
                    checked={ck.checked}
                    onChange={(e) => ck.toggle(e.target.checked)}
                    className="h-4 w-4 accent-brand"
                  />
                  <span>{ck.label}</span>
                </label>
              ))}
            </div>

            <div>
              <label htmlFor="os-relato" className="mb-1 block text-xs font-semibold">
                Relato do cliente *
              </label>
              <textarea
                id="os-relato"
                rows={2}
                value={relato}
                onBlur={() => markTouched('relato')}
                onChange={(e) => setRelato(e.target.value)}
                placeholder="Descreva o problema relatado pelo cliente..."
                aria-invalid={Boolean(touched.relato && fieldErrors.relato)}
                className={`w-full rounded-inner-compact border bg-surface p-3 text-sm focus:outline-none ${
                  touched.relato && fieldErrors.relato
                    ? 'border-danger'
                    : 'border-rest focus:border-focus'
                }`}
              />
              {touched.relato && fieldErrors.relato ? (
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
                  <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  {fieldErrors.relato}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="os-entrada" className="mb-1 block text-xs font-semibold">
                  Data de entrada
                </label>
                <input
                  id="os-entrada"
                  type="date"
                  value={dataEntrada}
                  onChange={(e) => setDataEntrada(e.target.value)}
                  className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-xs"
                />
              </div>
              <div>
                <label htmlFor="os-prev" className="mb-1 block text-xs font-semibold">
                  Previsão de entrega
                </label>
                <input
                  id="os-prev"
                  type="date"
                  value={dataPrevisao}
                  onChange={(e) => setDataPrevisao(e.target.value)}
                  className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-xs"
                />
              </div>
              <div>
                <label htmlFor="os-entrega" className="mb-1 block text-xs font-semibold">
                  Data de entrega (início garantia)
                </label>
                <input
                  id="os-entrega"
                  type="date"
                  value={dataEntrega}
                  onChange={(e) => setDataEntrega(e.target.value)}
                  className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-xs"
                />
              </div>
            </div>
          </section>

          {/* Múltiplos serviços / peças */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-brand-hover">
                  Serviços e peças ({itens.length})
                </h3>
                {status === 'aberta' ? (
                  <p className="text-[11px] text-ink-secondary">
                    Opcional enquanto o aparelho está com status Recebido.
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={addItem}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-inner-compact border border-rest bg-brand-soft px-3 text-xs font-semibold text-brand-hover transition-transform active:scale-95"
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Adicionar item</span>
              </button>
            </div>

            {itens.length === 0 ? (
              <div className="rounded-inner border border-dashed border-rest bg-elevated/60 p-4 text-center text-xs text-ink-secondary">
                {status === 'aberta'
                  ? 'Nenhum serviço ou peça adicionado ainda. Você pode salvar a OS como Recebido e preencher depois.'
                  : 'Adicione pelo menos um serviço ou peça para continuar.'}
              </div>
            ) : null}

            {itens.map((item) => {
              const pVal = parseCurrencyInput(item.preco_unitario);
              const cVal = parseCurrencyInput(item.custo_unitario);
              const lucroItem =
                (!Number.isNaN(pVal) ? pVal : 0) * item.quantidade -
                (!Number.isNaN(cVal) ? cVal : 0) * item.quantidade;
              const jaLancado = Boolean(item.lancamento_custo_id);
              const canLaunchCost =
                Boolean(item.id) &&
                !Number.isNaN(cVal) &&
                cVal * item.quantidade > 0 &&
                !jaLancado;
              const isLaunching = launchingItemId === item.id;

              return (
                <div
                  key={item.key}
                  className="space-y-3 rounded-inner border border-rest bg-elevated p-3.5"
                >
                  <div className="flex flex-wrap items-start gap-2">
                    <select
                      aria-label="Tipo do item"
                      value={item.tipo}
                      onChange={(e) =>
                        setItens((prev) =>
                          prev.map((i) =>
                            i.key === item.key
                              ? { ...i, tipo: e.target.value as 'servico' | 'peca' }
                              : i
                          )
                        )
                      }
                      className="min-h-[44px] rounded-inner-compact border border-rest bg-surface px-2.5 text-xs font-semibold"
                    >
                      <option value="servico">Serviço</option>
                      <option value="peca">Peça + Serviço</option>
                    </select>

                    <input
                      type="text"
                      value={item.descricao}
                      onChange={(e) =>
                        setItens((prev) =>
                          prev.map((i) =>
                            i.key === item.key ? { ...i, descricao: e.target.value } : i
                          )
                        )
                      }
                      placeholder="Descrição do serviço / peça *"
                      className="min-h-[44px] flex-1 rounded-inner-compact border border-rest bg-surface px-3 text-sm"
                    />

                    {!jaLancado ? (
                      <button
                        type="button"
                        onClick={() =>
                          setItens((prev) => prev.filter((i) => i.key !== item.key))
                        }
                        aria-label="Remover item"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-inner-compact border border-rest bg-surface text-danger transition-transform active:scale-95 hover:bg-danger-soft"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                        Qtd
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={item.quantidade}
                        onChange={(e) =>
                          setItens((prev) =>
                            prev.map((i) =>
                              i.key === item.key
                                ? { ...i, quantidade: Math.max(1, Number(e.target.value) || 1) }
                                : i
                            )
                          )
                        }
                        className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                        Venda (un. R$)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={item.preco_unitario}
                        onChange={(e) =>
                          setItens((prev) =>
                            prev.map((i) =>
                              i.key === item.key ? { ...i, preco_unitario: e.target.value } : i
                            )
                          )
                        }
                        placeholder="0,00"
                        className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                        Custo peça (un. R$)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={item.custo_unitario}
                        onChange={(e) =>
                          setItens((prev) =>
                            prev.map((i) =>
                              i.key === item.key ? { ...i, custo_unitario: e.target.value } : i
                            )
                          )
                        }
                        placeholder="0,00"
                        className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-xs"
                      />
                    </div>
                    <div className="flex flex-col justify-center rounded-inner-compact border border-rest bg-surface px-3">
                      <span className="text-[10px] text-ink-secondary">Lucro calc.</span>
                      <span
                        className={`tabular-value text-xs font-bold ${
                          lucroItem < 0 ? 'text-danger' : 'text-success'
                        }`}
                      >
                        {formatCurrencyBRL(lucroItem)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                        Fornecedor
                      </label>
                      <select
                        value={item.fornecedor_id}
                        onChange={(e) =>
                          setItens((prev) =>
                            prev.map((i) =>
                              i.key === item.key ? { ...i, fornecedor_id: e.target.value } : i
                            )
                          )
                        }
                        className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-2.5 text-xs"
                      >
                        <option value="">Nenhum</option>
                        {fornecedores.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                        Data de compra da peça
                      </label>
                      <input
                        type="date"
                        value={item.data_compra_peca}
                        onChange={(e) =>
                          setItens((prev) =>
                            prev.map((i) =>
                              i.key === item.key
                                ? { ...i, data_compra_peca: e.target.value }
                                : i
                            )
                          )
                        }
                        className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-2.5 text-xs"
                      />
                    </div>
                    <div className="flex items-end gap-2">
                      <label className="flex min-h-[44px] items-center gap-1.5 rounded-inner-compact border border-rest bg-surface px-2.5 text-xs font-medium">
                        <input
                          type="checkbox"
                          checked={item.possui_garantia}
                          onChange={(e) =>
                            setItens((prev) =>
                              prev.map((i) =>
                                i.key === item.key
                                  ? { ...i, possui_garantia: e.target.checked }
                                  : i
                              )
                            )
                          }
                          className="h-4 w-4 accent-brand"
                        />
                        <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-success" />
                        <span>Garantia</span>
                      </label>
                      {item.possui_garantia ? (
                        <input
                          type="number"
                          min={1}
                          aria-label="Dias de garantia"
                          value={item.dias_garantia}
                          onChange={(e) =>
                            setItens((prev) =>
                              prev.map((i) =>
                                i.key === item.key
                                  ? { ...i, dias_garantia: e.target.value }
                                  : i
                              )
                            )
                          }
                          className="tabular-value min-h-[44px] w-20 rounded-inner-compact border border-rest bg-surface px-2.5 text-xs"
                        />
                      ) : null}
                    </div>
                  </div>

                  {/* Botão 1 clique para lançar custo da peça no Financeiro */}
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-rest pt-2.5">
                    {jaLancado ? (
                      <span className="inline-flex min-h-[40px] items-center gap-1.5 rounded-inner-compact border border-rest bg-success-soft px-3 text-xs font-semibold text-success motion-gpu">
                        <CheckCircle2
                          aria-hidden="true"
                          className="h-4 w-4 motion-gpu blur-0 opacity-100 scale-100"
                        />
                        <span>Lançado no Financeiro</span>
                      </span>
                    ) : canLaunchCost ? (
                      <button
                        type="button"
                        disabled={isLaunching}
                        onClick={() => lancarCustoMutation.mutate(item.id as string)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact bg-brand px-3.5 text-xs font-semibold text-white motion-gpu transition-transform active:scale-95 hover:bg-brand-hover disabled:opacity-60"
                      >
                        <Send
                          aria-hidden="true"
                          className={`h-4 w-4 motion-gpu ${
                            isLaunching ? 'scale-75 opacity-40 blur-[2px]' : 'scale-100 opacity-100 blur-0'
                          }`}
                        />
                        <span>
                          {isLaunching ? 'Lançando...' : 'Lançar custo da peça no Financeiro'}
                        </span>
                      </button>
                    ) : !Number.isNaN(cVal) && cVal > 0 ? (
                      <span className="text-[11px] text-ink-secondary">
                        Salve a OS primeiro para liberar o lançamento de custo em 1 clique.
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </section>

          {/* Totais + Observações */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2 rounded-inner border border-rest bg-elevated p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="os-desc" className="font-semibold text-ink-secondary">
                  Desconto (R$)
                </label>
                <input
                  id="os-desc"
                  type="text"
                  inputMode="decimal"
                  value={descontoInput}
                  onChange={(e) => setDescontoInput(e.target.value)}
                  placeholder="0,00"
                  className="tabular-value min-h-[40px] w-28 rounded-inner-compact border border-rest bg-surface px-2.5 text-right text-xs"
                />
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Subtotal</span>
                <span className="tabular-value font-semibold">
                  {formatCurrencyBRL(totais.subtotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Custo total peças</span>
                <span className="tabular-value font-semibold text-danger">
                  {formatCurrencyBRL(totais.custoTotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Lucro estimado</span>
                <span className="tabular-value font-semibold text-success">
                  {formatCurrencyBRL(totais.lucro)}
                </span>
              </div>
              <div className="flex justify-between border-t border-rest pt-2 text-base font-bold">
                <span>Total OS</span>
                <span className="tabular-value">{formatCurrencyBRL(totais.total)}</span>
              </div>
            </div>

            <div className="space-y-2.5 rounded-inner border border-rest bg-elevated p-4">
              <div>
                <label htmlFor="os-obs-cli" className="mb-1 block text-xs font-semibold">
                  Observações ao cliente (sai no comprovante)
                </label>
                <textarea
                  id="os-obs-cli"
                  rows={2}
                  value={observacaoCliente}
                  onChange={(e) => setObservacaoCliente(e.target.value)}
                  className="w-full rounded-inner-compact border border-rest bg-surface p-2 text-xs"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="os-obs-int" className="text-xs font-semibold">
                    Anotações internas
                  </label>
                  <BadgeStatus variant="warning" label="Privado — fora do comprovante" />
                </div>
                <textarea
                  id="os-obs-int"
                  rows={2}
                  value={anotacoesInternas}
                  onChange={(e) => setAnotacoesInternas(e.target.value)}
                  className="w-full rounded-inner-compact border border-rest bg-surface p-2 text-xs"
                />
              </div>
            </div>
          </section>

          {formError ? (
            <div role="alert">
              <BadgeStatus
                variant="danger"
                label={formError}
                className="w-full justify-start rounded-inner py-2"
              />
            </div>
          ) : null}
        </form>

        <footer
          className="flex shrink-0 flex-col-reverse gap-2 border-t border-rest bg-elevated px-4 pt-3 sm:flex-row sm:justify-end sm:px-6"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary transition-transform active:scale-95"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="os-form"
            disabled={saveMutation.isPending || savedJustNow}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner px-6 text-sm font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-70 ${
              savedJustNow ? 'bg-success' : 'bg-brand hover:bg-brand-hover'
            }`}
          >
            {saveMutation.isPending ? (
              <>
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                <span>Salvando...</span>
              </>
            ) : savedJustNow ? (
              <>
                <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                <span>Salvo!</span>
              </>
            ) : editingOS ? (
              <span>Salvar OS</span>
            ) : (
              <span>Criar OS</span>
            )}
          </button>
        </footer>
      </div>
    </div>
  );
}