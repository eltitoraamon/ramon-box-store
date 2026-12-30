import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  CheckSquare,
  Edit3,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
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
import { triggerHaptic } from '../../lib/formatters';
import { todayIsoDate } from '../../lib/periodFilters';
import { getSupabaseClient } from '../../lib/supabase';
import { formatDateBR } from '../../lib/whatsapp';
import type { Database, PrioridadeTarefa } from '../../types/database';
import { useAuth } from '../auth/AuthContext';

type Tarefa = Database['public']['Tables']['tarefas']['Row'];

const PRIORIDADE_ORDER: Record<PrioridadeTarefa, number> = {
  alta: 0,
  media: 1,
  baixa: 2,
};

const PRIORIDADE_META: Record<
  PrioridadeTarefa,
  { label: string; variant: 'danger' | 'warning' | 'neutral' }
> = {
  alta: { label: 'Alta', variant: 'danger' },
  media: { label: 'Média', variant: 'warning' },
  baixa: { label: 'Baixa', variant: 'neutral' },
};

export function TarefasPage() {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [filtro, setFiltro] = useState<'pendentes' | 'concluidas'>('pendentes');
  const [sortBy, setSortBy] = useState<'data' | 'prioridade'>('data');
  const [pulsedId, setPulsedId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Tarefa | null>(null);
  const [titulo, setTitulo] = useState('');
  const [dataVenc, setDataVenc] = useState(todayIsoDate());
  const [prioridade, setPrioridade] = useState<PrioridadeTarefa>('media');
  const [descricao, setDescricao] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Tarefa | null>(null);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'danger';
    message: string;
  } | null>(null);

  const queryKey = ['tarefas', lojaId];

  const {
    data: tarefas = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<Tarefa[]>({
    queryKey,
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('tarefas')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('data_vencimento', { ascending: true });
      if (error) throw new Error('Erro ao carregar tarefas');
      return data ?? [];
    },
  });

  const today = todayIsoDate();

  const filteredAndSorted = useMemo(() => {
    const list = tarefas.filter((t) =>
      filtro === 'pendentes' ? t.status !== 'concluida' : t.status === 'concluida'
    );
    const copy = [...list];
    copy.sort((a, b) => {
      if (sortBy === 'prioridade') {
        const diff = PRIORIDADE_ORDER[a.prioridade] - PRIORIDADE_ORDER[b.prioridade];
        if (diff !== 0) return diff;
      }
      return (a.data_vencimento ?? '9999').localeCompare(b.data_vencimento ?? '9999');
    });
    return copy;
  }, [tarefas, filtro, sortBy]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: ['tarefas_inicial', lojaId] }),
    ]);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!lojaId || !perfil) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const payload = {
        titulo: titulo.trim(),
        data_vencimento: dataVenc,
        prioridade,
        descricao: descricao.trim() || null,
      };
      if (editing) {
        const { error } = await supabase
          .from('tarefas')
          .update(payload)
          .eq('id', editing.id)
          .eq('loja_id', lojaId);
        if (error) throw new Error(error.message);
        return 'updated';
      }
      const { error } = await supabase.from('tarefas').insert({
        loja_id: lojaId,
        status: 'pendente',
        criado_por: perfil.id,
        ...payload,
      });
      if (error) throw new Error(error.message);
      return 'created';
    },
    onSuccess: async (action) => {
      triggerHaptic(15);
      await invalidate();
      setFormOpen(false);
      setEditing(null);
      setFormError(null);
      setFeedback({
        variant: 'success',
        message: action === 'updated' ? 'Tarefa atualizada.' : 'Tarefa criada.',
      });
    },
    onError: () => setFormError('Não foi possível salvar a tarefa.'),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async (tarefa: Tarefa) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const concluir = tarefa.status !== 'concluida';
      const { error } = await supabase
        .from('tarefas')
        .update({
          status: concluir ? 'concluida' : 'pendente',
          concluida_em: concluir ? new Date().toISOString() : null,
        })
        .eq('id', tarefa.id)
        .eq('loja_id', lojaId);
      if (error) throw new Error(error.message);
      return { id: tarefa.id, concluir };
    },
    onSuccess: async ({ id, concluir }) => {
      triggerHaptic(15);
      if (concluir) {
        setPulsedId(id);
        window.setTimeout(() => setPulsedId((p) => (p === id ? null : p)), 700);
      }
      await invalidate();
      setFeedback({
        variant: 'success',
        message: concluir
          ? 'Tarefa concluída!'
          : 'Tarefa reaberta para Pendentes.',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('tarefas')
        .delete()
        .eq('id', id)
        .eq('loja_id', lojaId);
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await invalidate();
      setDeleteTarget(null);
      setFeedback({ variant: 'success', message: 'Tarefa excluída.' });
    },
  });

  const openCreate = () => {
    setEditing(null);
    setTitulo('');
    setDataVenc(todayIsoDate());
    setPrioridade('media');
    setDescricao('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (t: Tarefa) => {
    setEditing(t);
    setTitulo(t.titulo);
    setDataVenc(t.data_vencimento ?? todayIsoDate());
    setPrioridade(t.prioridade);
    setDescricao(t.descricao ?? '');
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (titulo.trim().length < 2) {
      setFormError('Informe o nome da tarefa.');
      return;
    }
    if (!dataVenc) {
      setFormError('Informe a data de realização.');
      return;
    }
    saveMutation.mutate();
  };

  const pendentesCount = tarefas.filter((t) => t.status !== 'concluida').length;
  const concluidasCount = tarefas.filter((t) => t.status === 'concluida').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">Tarefas</h1>
          <p className="text-sm text-ink-secondary">
            Lembretes, prioridades e prazos da loja
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-4 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98]"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          <span>Nova tarefa</span>
        </button>
      </div>

      {/* Filtros e ordenação */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Filtrar tarefas"
          className="flex gap-2 rounded-outer-compact border border-rest bg-elevated p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={filtro === 'pendentes'}
            onClick={() => setFiltro('pendentes')}
            className={`min-h-[44px] flex-1 rounded-inner-compact px-4 text-xs font-semibold transition-transform motion-gpu active:scale-[0.98] sm:flex-none sm:text-sm ${
              filtro === 'pendentes' ? 'bg-brand text-white' : 'text-ink-secondary hover:bg-brand-soft'
            }`}
          >
            Pendentes <span className="tabular-value">({pendentesCount})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filtro === 'concluidas'}
            onClick={() => setFiltro('concluidas')}
            className={`min-h-[44px] flex-1 rounded-inner-compact px-4 text-xs font-semibold transition-transform motion-gpu active:scale-[0.98] sm:flex-none sm:text-sm ${
              filtro === 'concluidas' ? 'bg-brand text-white' : 'text-ink-secondary hover:bg-brand-soft'
            }`}
          >
            Concluídas <span className="tabular-value">({concluidasCount})</span>
          </button>
        </div>

        <select
          aria-label="Ordenar tarefas"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'data' | 'prioridade')}
          className="min-h-[44px] rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-medium"
        >
          <option value="data">Ordenar por Data</option>
          <option value="prioridade">Ordenar por Prioridade</option>
        </select>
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
          title="Não foi possível carregar as tarefas"
          onRetry={() => {
            void refetch();
          }}
        />
      ) : filteredAndSorted.length === 0 ? (
        <EmptyState
          title={filtro === 'pendentes' ? 'Nenhuma tarefa pendente' : 'Nenhuma tarefa concluída'}
          description={
            filtro === 'pendentes'
              ? 'Adicione lembretes e prazos importantes para acompanhar na tela Inicial.'
              : 'Tarefas marcadas como concluídas aparecem aqui.'
          }
          icon={<CheckSquare aria-hidden="true" className="h-7 w-7" />}
          action={
            filtro === 'pendentes' ? (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98]"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                <span>Criar tarefa</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredAndSorted.map((t) => {
            const concluida = t.status === 'concluida';
            const atrasada =
              !concluida && Boolean(t.data_vencimento && t.data_vencimento < today);
            const prioMeta = PRIORIDADE_META[t.prioridade];

            return (
              <Card key={t.id} density="compact">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        className={`text-base font-semibold ${
                          concluida ? 'text-ink-secondary line-through' : 'text-ink-primary'
                        }`}
                      >
                        {t.titulo}
                      </h2>
                      <BadgeStatus
                        variant={prioMeta.variant}
                        label={`Prioridade ${prioMeta.label}`}
                      />
                      {atrasada ? <BadgeStatus variant="danger" label="Atrasada" /> : null}
                      {concluida ? <BadgeStatus variant="success" label="Concluída" /> : null}
                    </div>

                    <p className="tabular-value text-xs text-ink-secondary">
                      Data: {formatDateBR(t.data_vencimento)}
                    </p>
                    {t.descricao ? (
                      <p className="text-xs text-ink-secondary">{t.descricao}</p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={toggleStatusMutation.isPending}
                      onClick={() => toggleStatusMutation.mutate(t)}
                      className={[
                        'inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact px-3 text-xs font-semibold transition-transform motion-gpu active:scale-[0.98]',
                        concluida
                          ? 'border border-rest bg-elevated text-ink-secondary'
                          : 'bg-success text-white hover:opacity-90',
                        pulsedId === t.id ? 'animate-success-pulse' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {concluida ? (
                        <>
                          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                          <span>Desfazer</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                          <span>Concluir</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEdit(t)}
                      aria-label={`Editar ${t.titulo}`}
                      className="flex h-11 w-11 items-center justify-center rounded-inner-compact border border-rest bg-elevated text-ink-primary transition-transform hover:bg-brand-soft active:scale-95"
                    >
                      <Edit3 aria-hidden="true" className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(t)}
                      aria-label={`Excluir ${t.titulo}`}
                      className="flex h-11 w-11 items-center justify-center rounded-inner-compact border border-rest bg-surface text-danger transition-transform hover:bg-danger-soft active:scale-95"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Nova / Editar Tarefa */}
      <ModalContainer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar tarefa' : 'Nova tarefa'}
        subtitle="Nome, data e prioridade obrigatórios"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary transition-transform active:scale-[0.98]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="tarefa-form"
              disabled={saveMutation.isPending}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98] disabled:opacity-60"
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <span>Salvar tarefa</span>
              )}
            </button>
          </div>
        }
      >
        <form id="tarefa-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="tar-nome" className="mb-1 block text-xs font-semibold">
              Nome *
            </label>
            <input
              id="tar-nome"
              type="text"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ex.: Fazer pedido de películas"
              className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm focus:border-focus focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tar-data" className="mb-1 block text-xs font-semibold">
                Data de realização *
              </label>
              <input
                id="tar-data"
                type="date"
                value={dataVenc}
                onChange={(e) => setDataVenc(e.target.value)}
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm focus:border-focus focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="tar-prio" className="mb-1 block text-xs font-semibold">
                Prioridade *
              </label>
              <select
                id="tar-prio"
                value={prioridade}
                onChange={(e) => setPrioridade(e.target.value as PrioridadeTarefa)}
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm focus:border-focus focus:outline-none"
              >
                <option value="alta">Alta</option>
                <option value="media">Média</option>
                <option value="baixa">Baixa</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tar-obj" className="mb-1 block text-xs font-semibold">
              Objetivo (opcional)
            </label>
            <textarea
              id="tar-obj"
              rows={3}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Detalhes adicionais..."
              className="w-full rounded-inner border border-rest bg-elevated p-3 text-sm focus:border-focus focus:outline-none"
            />
          </div>

          {formError ? <BadgeStatus variant="danger" label={formError} /> : null}
        </form>
      </ModalContainer>

      {/* Modal confirmar exclusão */}
      <ModalContainer
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Excluir tarefa"
        subtitle={deleteTarget?.titulo}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary transition-transform active:scale-[0.98]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-danger px-5 text-sm font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  <span>Excluindo...</span>
                </>
              ) : (
                <span>Excluir tarefa</span>
              )}
            </button>
          </div>
        }
      >
        <p className="text-sm text-ink-secondary">
          Tem certeza que deseja excluir esta tarefa definitivamente?
        </p>
      </ModalContainer>
    </div>
  );
}