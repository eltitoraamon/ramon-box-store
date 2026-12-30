import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Contact,
  Edit3,
  Eye,
  Loader2,
  Phone,
  Plus,
  Search,
  Users,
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
  formatPhoneBR,
  isValidPhoneBR,
  normalizeDigits,
  triggerHaptic,
} from '../../lib/formatters';
import { getSupabaseClient } from '../../lib/supabase';
import type { Database } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { ClienteFichaModal } from './ClienteFichaModal';

type Cliente = Database['public']['Tables']['clientes']['Row'];

type SortAtivo = 'alfabetica' | 'debitos_pendentes' | 'pedido_pendente';
type SortArquivado = 'alfabetica' | 'ano' | 'debito_pendente';

interface ContactsManagerLike {
  select: (
    properties: string[],
    options?: { multiple?: boolean }
  ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
}

interface ClienteFormState {
  nome: string;
  telefone: string;
  endereco: string;
  cpf_cnpj: string;
}

const EMPTY_FORM: ClienteFormState = {
  nome: '',
  telefone: '',
  endereco: '',
  cpf_cnpj: '',
};

function normalizarNomeLocal(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function ClientesPage() {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [tab, setTab] = useState<'ativos' | 'arquivados'>('ativos');
  const [search, setSearch] = useState('');
  const [sortAtivo, setSortAtivo] = useState<SortAtivo>('alfabetica');
  const [sortArquivado, setSortArquivado] = useState<SortArquivado>('alfabetica');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Cliente | null>(null);
  const [form, setForm] = useState<ClienteFormState>(EMPTY_FORM);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saveDone, setSaveDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [contactHint, setContactHint] = useState<string | null>(null);

  const [fichaCliente, setFichaCliente] = useState<Cliente | null>(null);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'danger' | 'warning';
    message: string;
  } | null>(null);

  const clientesKey = ['clientes', lojaId];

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
    data: clientes = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<Cliente[]>({
    queryKey: clientesKey,
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('clientes')
        .select('*')
        .eq('loja_id', lojaId as string)
        .eq('anonimizado', false)
        .order('nome', { ascending: true });
      if (error) throw new Error('Erro ao carregar clientes');
      return data ?? [];
    },
  });

  const { data: resumo } = useQuery({
    queryKey: ['clientes_resumo', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const [debitosRes, pedidosRes] = await Promise.all([
        supabase
          .from('lancamentos_financeiros')
          .select('cliente_id, valor')
          .eq('loja_id', lojaId as string)
          .eq('tipo', 'receita')
          .eq('status', 'pendente')
          .not('cliente_id', 'is', null),
        supabase
          .from('pedidos_cliente')
          .select('cliente_id, status')
          .eq('loja_id', lojaId as string)
          .eq('status', 'pendente'),
      ]);

      const debitos = new Map<string, number>();
      for (const item of debitosRes.data ?? []) {
        if (!item.cliente_id) continue;
        debitos.set(item.cliente_id, (debitos.get(item.cliente_id) ?? 0) + item.valor);
      }

      const pedidos = new Map<string, number>();
      for (const item of pedidosRes.data ?? []) {
        pedidos.set(item.cliente_id, (pedidos.get(item.cliente_id) ?? 0) + 1);
      }

      return { debitos, pedidos };
    },
  });

  const debitosMap = resumo?.debitos ?? new Map<string, number>();
  const pedidosMap = resumo?.pedidos ?? new Map<string, number>();

  const filteredAndSorted = useMemo(() => {
    const term = normalizarNomeLocal(search);
    const list = clientes.filter((c) => {
      if (tab === 'ativos' ? c.arquivado : !c.arquivado) return false;
      if (!term) return true;
      return (
        c.nome_normalizado.includes(term) ||
        c.telefone_normalizado.includes(normalizeDigits(term))
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (tab === 'ativos') {
        if (sortAtivo === 'debitos_pendentes') {
          return (debitosMap.get(b.id) ?? 0) - (debitosMap.get(a.id) ?? 0);
        }
        if (sortAtivo === 'pedido_pendente') {
          return (pedidosMap.get(b.id) ?? 0) - (pedidosMap.get(a.id) ?? 0);
        }
        return a.nome.localeCompare(b.nome, 'pt-BR');
      }

      if (sortArquivado === 'ano') {
        const yearA = (a.ultima_movimentacao_em ?? a.created_at).slice(0, 4);
        const yearB = (b.ultima_movimentacao_em ?? b.created_at).slice(0, 4);
        return yearB.localeCompare(yearA);
      }
      if (sortArquivado === 'debito_pendente') {
        return (debitosMap.get(b.id) ?? 0) - (debitosMap.get(a.id) ?? 0);
      }
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });

    return sorted;
  }, [clientes, tab, search, sortAtivo, sortArquivado, debitosMap, pedidosMap]);

  const saveMutation = useMutation({
    mutationFn: async (payload: ClienteFormState) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const values = {
        nome: payload.nome.trim(),
        telefone: payload.telefone.trim(),
        endereco: payload.endereco.trim() || null,
        cpf_cnpj: payload.cpf_cnpj.trim() || null,
      };

      if (editing) {
        const { error } = await supabase
          .from('clientes')
          .update(values)
          .eq('id', editing.id)
          .eq('loja_id', lojaId);
        if (error) throw new Error(error.message);
        return 'updated';
      }

      const { error } = await supabase.from('clientes').insert({
        loja_id: lojaId,
        ...values,
      });
      if (error) throw new Error(error.message);
      return 'created';
    },
    onSuccess: async (action) => {
      triggerHaptic(15);
      setSaveDone(true);
      await queryClient.invalidateQueries({ queryKey: clientesKey });
      window.setTimeout(() => {
        setSaveDone(false);
        setFormOpen(false);
        setEditing(null);
        setForm(EMPTY_FORM);
        setTouched({});
        setFormError(null);
        setContactHint(null);
      }, 350);
      setFeedback({
        variant: 'success',
        message:
          action === 'updated'
            ? 'Cliente atualizado com sucesso.'
            : 'Cliente cadastrado com sucesso.',
      });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('duplicate') || msg.toLowerCase().includes('unique')) {
        setFormError(
          'Já existe um cliente cadastrado com o mesmo Nome e Telefone.'
        );
      } else {
        setFormError('Não foi possível salvar o cliente. Verifique sua conexão.');
      }
    },
  });

  const arquivarInativosMutation = useMutation({
    mutationFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('arquivar_clientes_inativos');
      if (error) throw new Error('Erro ao arquivar inativos');
      return data;
    },
    onSuccess: async (data) => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey: clientesKey });
      const count =
        data && typeof data === 'object' && 'arquivados' in data
          ? Number((data as { arquivados: unknown }).arquivados)
          : 0;
      setFeedback({
        variant: count > 0 ? 'success' : 'warning',
        message:
          count > 0
            ? `${count} cliente(s) inativo(s) há 3+ anos foram arquivados.`
            : 'Nenhum cliente elegível para arquivamento automático (3+ anos sem movimentação e sem pendências).',
      });
    },
    onError: () => {
      setFeedback({
        variant: 'danger',
        message: 'Não foi possível executar o arquivamento automático.',
      });
    },
  });

  const handleImportContact = async () => {
    setContactHint(null);
    const nav = navigator as unknown as { contacts?: ContactsManagerLike };
    if (!nav.contacts || typeof nav.contacts.select !== 'function') {
      setContactHint(
        'Importação de contatos não suportada neste dispositivo/navegador (iOS/desktop). Preencha manualmente.'
      );
      return;
    }

    try {
      const selected = await nav.contacts.select(['name', 'tel'], { multiple: false });
      const first = selected[0];
      if (!first) return;
      const nome = first.name?.[0]?.trim() ?? '';
      const tel = first.tel?.[0] ? formatPhoneBR(first.tel[0]) : '';
      setForm((prev) => ({
        ...prev,
        nome: nome || prev.nome,
        telefone: tel || prev.telefone,
      }));
      triggerHaptic(15);
    } catch {
      setContactHint('Não foi possível importar o contato. Preencha manualmente.');
    }
  };

  const openCreateModal = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setTouched({});
    setSaveDone(false);
    setFormError(null);
    setContactHint(null);
    setFormOpen(true);
  };

  const openEditModal = (cliente: Cliente) => {
    setEditing(cliente);
    setForm({
      nome: cliente.nome,
      telefone: cliente.telefone ?? '',
      endereco: cliente.endereco ?? '',
      cpf_cnpj: cliente.cpf_cnpj ?? '',
    });
    setTouched({});
    setSaveDone(false);
    setFormError(null);
    setContactHint(null);
    setFormOpen(true);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setTouched({ nome: true, telefone: true });

    if (form.nome.trim().length < 2) {
      setFormError('Nome é obrigatório (mínimo de 2 caracteres).');
      return;
    }

    const digits = normalizeDigits(form.telefone);
    if (!digits || !isValidPhoneBR(form.telefone)) {
      setFormError('Telefone válido com DDD é obrigatório (10 ou 11 dígitos).');
      return;
    }

    // Validação prévia local de duplicidade por Nome + Telefone normalizados
    const nomeNorm = normalizarNomeLocal(form.nome);
    const duplicate = clientes.find(
      (c) =>
        c.id !== editing?.id &&
        c.nome_normalizado === nomeNorm &&
        c.telefone_normalizado === digits
    );
    if (duplicate) {
      setFormError(
        'Já existe um cliente cadastrado com o mesmo Nome e Telefone.'
      );
      return;
    }

    saveMutation.mutate(form);
  };

  const nomeInvalid = touched.nome && form.nome.trim().length < 2;
  const telDigits = normalizeDigits(form.telefone);
  const telInvalid = touched.telefone && (!telDigits || !isValidPhoneBR(form.telefone));

  const ativosCount = clientes.filter((c) => !c.arquivado).length;
  const arquivadosCount = clientes.filter((c) => c.arquivado).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">Clientes</h1>
          <p className="text-sm text-ink-secondary">
            Cadastro único, ficha, cobrança WhatsApp e arquivamento
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-4 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98]"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          <span>Novo cliente</span>
        </button>
      </div>

      {/* Abas Ativos / Arquivados */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Filtrar clientes"
          className="flex gap-2 rounded-outer-compact border border-rest bg-elevated p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ativos'}
            onClick={() => setTab('ativos')}
            className={`min-h-[44px] flex-1 whitespace-nowrap rounded-inner-compact px-4 text-xs font-semibold transition-transform motion-gpu active:scale-[0.98] sm:flex-none sm:text-sm ${
              tab === 'ativos'
                ? 'bg-brand text-white'
                : 'text-ink-secondary hover:bg-brand-soft'
            }`}
          >
            Ativos <span className="tabular-value">({ativosCount})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'arquivados'}
            onClick={() => setTab('arquivados')}
            className={`min-h-[44px] flex-1 whitespace-nowrap rounded-inner-compact px-4 text-xs font-semibold transition-transform motion-gpu active:scale-[0.98] sm:flex-none sm:text-sm ${
              tab === 'arquivados'
                ? 'bg-brand text-white'
                : 'text-ink-secondary hover:bg-brand-soft'
            }`}
          >
            Arquivados <span className="tabular-value">({arquivadosCount})</span>
          </button>
        </div>

        <button
          type="button"
          disabled={arquivarInativosMutation.isPending}
          onClick={() => arquivarInativosMutation.mutate()}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold text-ink-primary transition-transform hover:bg-brand-soft active:scale-[0.98] disabled:opacity-60"
        >
          <Archive aria-hidden="true" className="h-4 w-4" />
          <span>
            {arquivarInativosMutation.isPending
              ? 'Verificando...'
              : 'Arquivar inativos (3+ anos)'}
          </span>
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

      {/* Busca e ordenação */}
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
              placeholder="Buscar cliente por nome ou telefone..."
              className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-elevated pl-9 pr-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
            />
          </div>

          {tab === 'ativos' ? (
            <select
              aria-label="Ordenar clientes ativos"
              value={sortAtivo}
              onChange={(event) => setSortAtivo(event.target.value as SortAtivo)}
              className="min-h-[44px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-medium text-ink-primary focus:border-focus focus:outline-none sm:w-52"
            >
              <option value="alfabetica">Alfabética (A–Z)</option>
              <option value="debitos_pendentes">Débitos pendentes</option>
              <option value="pedido_pendente">Pedido pendente</option>
            </select>
          ) : (
            <select
              aria-label="Ordenar clientes arquivados"
              value={sortArquivado}
              onChange={(event) => setSortArquivado(event.target.value as SortArquivado)}
              className="min-h-[44px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-medium text-ink-primary focus:border-focus focus:outline-none sm:w-52"
            >
              <option value="alfabetica">Alfabética (A–Z)</option>
              <option value="ano">Ano da movimentação</option>
              <option value="debito_pendente">Débito pendente</option>
            </select>
          )}
        </div>
      </Card>

      {/* Estados obrigatórios */}
      {isLoading ? (
        <SkeletonList count={3} compact />
      ) : isError ? (
        <ErrorState
          title="Não foi possível carregar os clientes"
          onRetry={() => {
            void refetch();
          }}
        />
      ) : filteredAndSorted.length === 0 ? (
        <EmptyState
          title={
            tab === 'ativos'
              ? 'Nenhum cliente ativo encontrado'
              : 'Nenhum cliente arquivado'
          }
          description={
            tab === 'ativos'
              ? 'Cadastre um cliente para acompanhar pedidos, garantias e cobranças pelo WhatsApp.'
              : 'Clientes arquivados manualmente ou inativos há 3+ anos aparecem aqui.'
          }
          icon={<Users aria-hidden="true" className="h-7 w-7" />}
          action={
            tab === 'ativos' && ativosCount === 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98]"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                <span>Cadastrar cliente</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredAndSorted.map((cliente) => {
            const debito = debitosMap.get(cliente.id) ?? 0;
            const qtdPedidos = pedidosMap.get(cliente.id) ?? 0;

            return (
              <Card key={cliente.id} density="compact">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-base font-semibold text-ink-primary">
                        {cliente.nome}
                      </h2>
                      {cliente.arquivado ? (
                        <BadgeStatus variant="neutral" label="Arquivado" />
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                      <span className="tabular-value inline-flex items-center gap-1">
                        <Phone aria-hidden="true" className="h-3.5 w-3.5" />
                        {cliente.telefone || 'Sem telefone'}
                      </span>

                      {debito > 0 ? (
                        <BadgeStatus
                          variant="danger"
                          label={`Débito: ${formatCurrencyBRL(debito)}`}
                        />
                      ) : null}

                      {qtdPedidos > 0 ? (
                        <BadgeStatus
                          variant="warning"
                          label={`${qtdPedidos} pedido(s) pendente(s)`}
                        />
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(cliente)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold text-ink-primary transition-transform hover:bg-brand-soft active:scale-[0.98]"
                    >
                      <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFichaCliente(cliente)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact bg-brand px-3.5 text-xs font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98]"
                    >
                      <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Ficha</span>
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Criar / Editar Cliente */}
      <ModalContainer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar cliente' : 'Novo cliente'}
        subtitle="Nome e telefone obrigatórios • validação única"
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
              form="cliente-form"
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
                <span>{editing ? 'Salvar alterações' : 'Cadastrar cliente'}</span>
              )}
            </button>
          </div>
        }
      >
        <form id="cliente-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          <button
            type="button"
            onClick={() => {
              void handleImportContact();
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-inner border border-rest bg-brand-soft px-4 text-xs font-semibold text-brand-hover transition-transform hover:bg-brand hover:text-white active:scale-[0.98]"
          >
            <Contact aria-hidden="true" className="h-4 w-4" />
            <span>Importar da agenda</span>
          </button>

          {contactHint ? (
            <BadgeStatus
              variant="warning"
              label={contactHint}
              className="w-full justify-start rounded-inner py-1.5"
            />
          ) : null}

          <div>
            <label
              htmlFor="cli-nome"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Nome completo *
            </label>
            <input
              id="cli-nome"
              type="text"
              required
              value={form.nome}
              onBlur={() => setTouched((prev) => ({ ...prev, nome: true }))}
              onChange={(event) => setForm((prev) => ({ ...prev, nome: event.target.value }))}
              placeholder="Nome do cliente"
              className={`min-h-[48px] w-full rounded-inner border bg-elevated px-3.5 text-sm text-ink-primary focus:outline-none ${
                nomeInvalid ? 'border-danger' : 'border-rest focus:border-focus'
              }`}
            />
            {nomeInvalid ? (
              <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-danger">
                <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Informe ao menos 2 caracteres.</span>
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cli-tel"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Telefone / WhatsApp *
              </label>
              <input
                id="cli-tel"
                type="tel"
                required
                value={form.telefone}
                onBlur={() => setTouched((prev) => ({ ...prev, telefone: true }))}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    telefone: formatPhoneBR(event.target.value),
                  }))
                }
                placeholder="(11) 99999-9999"
                className={`tabular-value min-h-[48px] w-full rounded-inner border bg-elevated px-3.5 text-sm text-ink-primary focus:outline-none ${
                  telInvalid ? 'border-danger' : 'border-rest focus:border-focus'
                }`}
              />
              {telInvalid ? (
                <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-danger">
                  <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Informe um telefone válido com DDD.</span>
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="cli-cpf"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                CPF (opcional)
              </label>
              <input
                id="cli-cpf"
                type="text"
                value={form.cpf_cnpj}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, cpf_cnpj: event.target.value }))
                }
                placeholder="000.000.000-00"
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="cli-end"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Endereço (opcional)
            </label>
            <input
              id="cli-end"
              type="text"
              value={form.endereco}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, endereco: event.target.value }))
              }
              placeholder="Rua, número, bairro..."
              className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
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

      <ClienteFichaModal
        cliente={fichaCliente}
        nomeLoja={loja?.nome || 'RAMON BOX STORE'}
        onClose={() => setFichaCliente(null)}
        onChanged={(message) =>
          setFeedback({ variant: 'success', message })
        }
      />
    </div>
  );
}