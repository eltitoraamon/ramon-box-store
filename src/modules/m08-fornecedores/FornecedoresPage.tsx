import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  Edit3,
  Loader2,
  Mail,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Truck,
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
  formatPhoneBR,
  isValidEmail,
  isValidPhoneBR,
  triggerHaptic,
} from '../../lib/formatters';
import { getSupabaseClient } from '../../lib/supabase';
import type { Database } from '../../types/database';
import { useAuth } from '../auth/AuthContext';

type Fornecedor = Database['public']['Tables']['fornecedores']['Row'];

interface FornecedorFormState {
  nome: string;
  documento: string;
  telefone: string;
  email: string;
  contato: string;
  observacoes: string;
}

const EMPTY_FORM: FornecedorFormState = {
  nome: '',
  documento: '',
  telefone: '',
  email: '',
  contato: '',
  observacoes: '',
};

export function FornecedoresPage() {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Fornecedor | null>(null);
  const [form, setForm] = useState<FornecedorFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const [targetInativar, setTargetInativar] = useState<Fornecedor | null>(null);
  const [vinculosCount, setVinculosCount] = useState<number | null>(null);
  const [checkingVinculos, setCheckingVinculos] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'danger';
    message: string;
  } | null>(null);

  const queryKey = ['fornecedores', lojaId];

  const {
    data: fornecedores = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey,
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('fornecedores')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('ativo', { ascending: false })
        .order('nome', { ascending: true });

      if (error) {
        throw new Error('Erro ao buscar fornecedores');
      }
      return data ?? [];
    },
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return fornecedores.filter((item) => {
      if (!showInactive && !item.ativo) return false;
      if (!term) return true;
      return (
        item.nome.toLowerCase().includes(term) ||
        (item.contato?.toLowerCase().includes(term) ?? false) ||
        (item.telefone?.toLowerCase().includes(term) ?? false)
      );
    });
  }, [fornecedores, search, showInactive]);

  const saveMutation = useMutation({
    mutationFn: async (payload: FornecedorFormState) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const values = {
        nome: payload.nome.trim(),
        documento: payload.documento.trim() || null,
        telefone: payload.telefone.trim() || null,
        email: payload.email.trim() || null,
        contato: payload.contato.trim() || null,
        observacoes: payload.observacoes.trim() || null,
      };

      if (editing) {
        const { error } = await supabase
          .from('fornecedores')
          .update(values)
          .eq('id', editing.id)
          .eq('loja_id', lojaId);
        if (error) throw new Error('Erro ao atualizar fornecedor');
        return 'updated';
      }

      const { error } = await supabase.from('fornecedores').insert({
        loja_id: lojaId,
        ...values,
      });
      if (error) throw new Error('Erro ao cadastrar fornecedor');
      return 'created';
    },
    onSuccess: async (action) => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey });
      setFormOpen(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      setFormError(null);
      setFeedback({
        variant: 'success',
        message:
          action === 'updated'
            ? 'Fornecedor atualizado com sucesso.'
            : 'Fornecedor cadastrado com sucesso.',
      });
    },
    onError: () => {
      setFormError('Não foi possível salvar o fornecedor. Verifique sua conexão.');
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, ativo }: { id: string; ativo: boolean }) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('fornecedores')
        .update({ ativo })
        .eq('id', id)
        .eq('loja_id', lojaId);
      if (error) throw new Error('Erro ao alterar status do fornecedor');
      return ativo;
    },
    onSuccess: async (ativo) => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey });
      setTargetInativar(null);
      setVinculosCount(null);
      setFeedback({
        variant: 'success',
        message: ativo
          ? 'Fornecedor reativado com sucesso.'
          : 'Fornecedor inativado preservando o histórico vinculado.',
      });
    },
    onError: () => {
      setFeedback({
        variant: 'danger',
        message: 'Não foi possível alterar o status do fornecedor.',
      });
    },
  });

  const openCreateModal = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (item: Fornecedor) => {
    setEditing(item);
    setForm({
      nome: item.nome,
      documento: item.documento ?? '',
      telefone: item.telefone ?? '',
      email: item.email ?? '',
      contato: item.contato ?? '',
      observacoes: item.observacoes ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const openInativarModal = async (item: Fornecedor) => {
    setTargetInativar(item);
    setVinculosCount(null);
    if (!lojaId) return;

    setCheckingVinculos(true);
    try {
      const supabase = getSupabaseClient();
      const [entradasRes, osItensRes, lancRes] = await Promise.all([
        supabase
          .from('entradas_estoque')
          .select('id', { count: 'exact', head: true })
          .eq('loja_id', lojaId)
          .eq('fornecedor_id', item.id),
        supabase
          .from('os_servicos_itens')
          .select('id', { count: 'exact', head: true })
          .eq('loja_id', lojaId)
          .eq('fornecedor_id', item.id),
        supabase
          .from('lancamentos_financeiros')
          .select('id', { count: 'exact', head: true })
          .eq('loja_id', lojaId)
          .eq('fornecedor_id', item.id),
      ]);

      const total =
        (entradasRes.count ?? 0) + (osItensRes.count ?? 0) + (lancRes.count ?? 0);
      setVinculosCount(total);
    } catch {
      setVinculosCount(null);
    } finally {
      setCheckingVinculos(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (form.nome.trim().length < 2) {
      setFormError('Informe o nome do fornecedor (mínimo de 2 caracteres).');
      return;
    }

    if (!isValidPhoneBR(form.telefone)) {
      setFormError('Informe um telefone válido com DDD (10 ou 11 dígitos).');
      return;
    }

    if (!isValidEmail(form.email)) {
      setFormError('Informe um endereço de e-mail válido.');
      return;
    }

    saveMutation.mutate(form);
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho do módulo */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
            Fornecedores
          </h1>
          <p className="text-sm text-ink-secondary">
            Gerencie parceiros de compras e peças
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-transform motion-gpu hover:bg-brand-hover active:scale-[0.98]"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          <span>Novo fornecedor</span>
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

      {/* Filtros */}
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
              placeholder="Buscar por nome, contato ou telefone..."
              className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-elevated pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:border-focus focus:outline-none"
            />
          </div>

          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-medium text-ink-secondary">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(event) => setShowInactive(event.target.checked)}
              className="h-4 w-4 accent-brand"
            />
            <span>Mostrar inativos</span>
          </label>
        </div>
      </Card>

      {/* Estados obrigatórios: Loading / Error / Empty / Lista */}
      {isLoading ? (
        <SkeletonList count={3} compact />
      ) : isError ? (
        <ErrorState
          title="Não foi possível carregar os fornecedores"
          onRetry={() => {
            void refetch();
          }}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={
            fornecedores.length === 0
              ? 'Nenhum fornecedor cadastrado'
              : 'Nenhum fornecedor encontrado'
          }
          description={
            fornecedores.length === 0
              ? 'Cadastre seu primeiro fornecedor para vincular entradas de estoque e custos de peças.'
              : 'Ajuste os termos de busca ou marque "Mostrar inativos".'
          }
          icon={<Truck aria-hidden="true" className="h-7 w-7" />}
          action={
            fornecedores.length === 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98]"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                <span>Cadastrar fornecedor</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <Card
              key={item.id}
              density="compact"
              expandable
              expandLabel="Ver dados e observações"
              expandedContent={
                <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-ink-secondary">Documento (CNPJ/CPF)</dt>
                    <dd className="tabular-value mt-0.5 font-medium text-ink-primary">
                      {item.documento || 'Não informado'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-secondary">Pessoa de contato</dt>
                    <dd className="mt-0.5 font-medium text-ink-primary">
                      {item.contato || 'Não informado'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-ink-secondary">Observações</dt>
                    <dd className="mt-0.5 text-ink-primary">
                      {item.observacoes || 'Sem observações registradas.'}
                    </dd>
                  </div>
                </dl>
              }
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-semibold text-ink-primary">
                      {item.nome}
                    </h2>
                    <BadgeStatus
                      variant={item.ativo ? 'success' : 'neutral'}
                      label={item.ativo ? 'Ativo' : 'Inativo'}
                    />
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
                    {item.telefone ? (
                      <span className="tabular-value inline-flex items-center gap-1">
                        <Phone aria-hidden="true" className="h-3.5 w-3.5" />
                        {item.telefone}
                      </span>
                    ) : null}
                    {item.email ? (
                      <span className="inline-flex items-center gap-1">
                        <Mail aria-hidden="true" className="h-3.5 w-3.5" />
                        {item.email}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Ações */}
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold text-ink-primary transition-transform hover:bg-brand-soft active:scale-[0.98]"
                  >
                    <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Editar</span>
                  </button>

                  {item.ativo ? (
                    <button
                      type="button"
                      onClick={() => {
                        void openInativarModal(item);
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-inner-compact border border-rest bg-surface px-3 text-xs font-semibold text-danger transition-transform hover:bg-danger-soft active:scale-[0.98]"
                    >
                      <Ban aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Inativar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={toggleActiveMutation.isPending}
                      onClick={() =>
                        toggleActiveMutation.mutate({ id: item.id, ativo: true })
                      }
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-inner-compact border border-rest bg-success-soft px-3 text-xs font-semibold text-success transition-transform hover:opacity-90 active:scale-[0.98]"
                    >
                      <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Reativar</span>
                    </button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Modal Novo / Editar Fornecedor */}
      <ModalContainer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar fornecedor' : 'Novo fornecedor'}
        subtitle="Preencha os dados de contato do fornecedor"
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
              form="fornecedor-form"
              disabled={saveMutation.isPending}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98] disabled:opacity-60"
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <span>{editing ? 'Salvar alterações' : 'Cadastrar fornecedor'}</span>
              )}
            </button>
          </div>
        }
      >
        <form id="fornecedor-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="forn-nome"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Nome *
            </label>
            <input
              id="forn-nome"
              type="text"
              required
              value={form.nome}
              onChange={(event) => setForm((prev) => ({ ...prev, nome: event.target.value }))}
              placeholder="Ex.: Distribuidora Tech Ltda"
              className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="forn-doc"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                CNPJ / CPF
              </label>
              <input
                id="forn-doc"
                type="text"
                value={form.documento}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, documento: event.target.value }))
                }
                placeholder="00.000.000/0000-00"
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="forn-tel"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Telefone / WhatsApp
              </label>
              <input
                id="forn-tel"
                type="tel"
                value={form.telefone}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    telefone: formatPhoneBR(event.target.value),
                  }))
                }
                placeholder="(11) 99999-9999"
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="forn-email"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                E-mail
              </label>
              <input
                id="forn-email"
                type="email"
                value={form.email}
                onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
                placeholder="contato@fornecedor.com.br"
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="forn-contato"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Pessoa de contato
              </label>
              <input
                id="forn-contato"
                type="text"
                value={form.contato}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, contato: event.target.value }))
                }
                placeholder="Ex.: Carlos (Atacado)"
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="forn-obs"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Observações
            </label>
            <textarea
              id="forn-obs"
              rows={3}
              value={form.observacoes}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, observacoes: event.target.value }))
              }
              placeholder="Prazo de entrega, pedido mínimo, condições..."
              className="w-full rounded-inner border border-rest bg-elevated p-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
            />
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
        </form>
      </ModalContainer>

      {/* Modal de Inativação Segura com trava de segurança */}
      <ModalContainer
        open={Boolean(targetInativar)}
        onClose={() => {
          setTargetInativar(null);
          setVinculosCount(null);
        }}
        title="Inativar fornecedor"
        subtitle={targetInativar?.nome}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setTargetInativar(null);
                setVinculosCount(null);
              }}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary transition-transform hover:bg-canvas active:scale-[0.98]"
            >
              Cancelar
            </button>
            {targetInativar ? (
              <ActionLockConfirmButton
                key={targetInativar.id}
                label="Confirmar inativação"
                lockedLabel="Liberando em"
                submitting={toggleActiveMutation.isPending}
                onConfirm={() =>
                  toggleActiveMutation.mutate({ id: targetInativar.id, ativo: false })
                }
              />
            ) : null}
          </div>
        }
      >
        <div className="space-y-3 text-sm text-ink-secondary">
          <p>
            Fornecedores nunca são excluídos definitivamente quando possuem histórico. A
            inativação remove o fornecedor das listas padrão preservando todos os registros
            anteriores.
          </p>

          {checkingVinculos ? (
            <BadgeStatus variant="neutral" label="Verificando vínculos no banco..." />
          ) : vinculosCount !== null ? (
            <BadgeStatus
              variant={vinculosCount > 0 ? 'warning' : 'success'}
              label={
                vinculosCount > 0
                  ? `${vinculosCount} registro(s) vinculado(s) — exclusão física bloqueada`
                  : 'Nenhum registro vinculado encontrado'
              }
              className="rounded-inner py-1.5"
            />
          ) : null}

          <p className="text-xs text-ink-secondary">
            Por segurança, aguarde a contagem regressiva de 10 segundos para confirmar.
          </p>
        </div>
      </ModalContainer>
    </div>
  );
}