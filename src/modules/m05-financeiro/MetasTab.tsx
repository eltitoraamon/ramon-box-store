import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  CheckCircle2,
  Circle,
  History,
  Plus,
  Save,
  Target,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { BadgeStatus, Card, EmptyState, SkeletonList } from '../../components/ui';
import {
  formatCurrencyBRL,
  parseCurrencyInput,
  triggerHaptic,
} from '../../lib/formatters';
import { currentYearMonth, todayIsoDate } from '../../lib/periodFilters';
import { getSupabaseClient } from '../../lib/supabase';
import { formatDateBR } from '../../lib/whatsapp';
import type { Database } from '../../types/database';
import { useAuth } from '../auth/AuthContext';

type Lancamento = Database['public']['Tables']['lancamentos_financeiros']['Row'];

interface MetaMensalRow {
  id: string;
  loja_id: string;
  competencia: string;
  valor_meta: number;
  anotacoes_pessoais: string | null;
  created_at?: string;
  updated_at?: string;
}

interface TarefaMetaRow {
  id: string;
  loja_id: string;
  titulo: string;
  descricao: string | null;
  prioridade: 'baixa' | 'media' | 'alta';
  status: 'pendente' | 'em_andamento' | 'concluida';
  data_vencimento: string | null;
  origem?: string;
  meta_id?: string | null;
}

const MESES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function formatCompetenciaLabel(competencia: string): string {
  const [y, m] = competencia.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return competencia;
  return `${MESES_PT[m - 1]} de ${y}`;
}

function formatInputMoney(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getUntypedClient() {
  return getSupabaseClient() as unknown as {
    from: (table: string) => {
      select: (cols: string) => {
        eq: (col: string, val: unknown) => {
          eq: (col2: string, val2: unknown) => Promise<{
            data: unknown[] | null;
            error: { message: string } | null;
          }>;
          order: (col2: string, opts: { ascending: boolean }) => Promise<{
            data: unknown[] | null;
            error: { message: string } | null;
          }>;
        };
      };
      upsert: (
        payload: Record<string, unknown>,
        opts: { onConflict: string }
      ) => {
        select: (cols: string) => {
          single: () => Promise<{
            data: MetaMensalRow | null;
            error: { message: string } | null;
          }>;
        };
      };
      insert: (payload: Record<string, unknown>) => Promise<{
        error: { message: string } | null;
      }>;
      update: (payload: Record<string, unknown>) => {
        eq: (col: string, val: unknown) => {
          eq: (col2: string, val2: unknown) => Promise<{
            error: { message: string } | null;
          }>;
        };
      };
      delete: () => {
        eq: (col: string, val: unknown) => {
          eq: (col2: string, val2: unknown) => Promise<{
            error: { message: string } | null;
          }>;
        };
      };
    };
  };
}

interface MetasTabProps {
  lancamentos: Lancamento[];
}

export function MetasTab({ lancamentos }: MetasTabProps) {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [competencia, setCompetencia] = useState(currentYearMonth());
  const [valorMetaInput, setValorMetaInput] = useState('');
  const [anotacoes, setAnotacoes] = useState('');

  const [novaAcaoTitulo, setNovaAcaoTitulo] = useState('');
  const [novaAcaoPrazo, setNovaAcaoPrazo] = useState(todayIsoDate());
  const [novaAcaoPrioridade, setNovaAcaoPrioridade] = useState<'baixa' | 'media' | 'alta'>('media');

  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'danger';
    message: string;
  } | null>(null);

  const { data: metas = [], isLoading: loadingMetas } = useQuery<MetaMensalRow[]>({
    queryKey: ['metas_mensais', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const db = getUntypedClient();
      const { data, error } = await db
        .from('metas_mensais')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('competencia', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as MetaMensalRow[];
    },
  });

  const { data: tarefasMeta = [] } = useQuery<TarefaMetaRow[]>({
    queryKey: ['tarefas_meta', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const db = getUntypedClient();
      const { data, error } = await db
        .from('tarefas')
        .select('id, loja_id, titulo, descricao, prioridade, status, data_vencimento, origem, meta_id')
        .eq('loja_id', lojaId as string)
        .eq('origem', 'meta');
      if (error) return [];
      return (data ?? []) as TarefaMetaRow[];
    },
  });

  const metaAtual = useMemo(
    () => metas.find((m) => m.competencia === competencia) ?? null,
    [metas, competencia]
  );

  // Sincroniza campos quando troca de mês
  useEffect(() => {
    if (metaAtual) {
      setValorMetaInput(
        Number(metaAtual.valor_meta) > 0 ? formatInputMoney(Number(metaAtual.valor_meta)) : ''
      );
      setAnotacoes(metaAtual.anotacoes_pessoais ?? '');
    } else {
      setValorMetaInput('');
      setAnotacoes('');
    }
    setFeedback(null);
  }, [metaAtual, competencia]);

  // Receita paga por mês (Regime de Caixa)
  const realizadoPorMes = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lancamentos) {
      if (l.tipo !== 'receita' || l.status !== 'pago' || !l.data_pagamento) continue;
      const ym = l.data_pagamento.slice(0, 7);
      map.set(ym, Math.round(((map.get(ym) ?? 0) + Number(l.valor || 0)) * 100) / 100);
    }
    return map;
  }, [lancamentos]);

  const realizadoMes = realizadoPorMes.get(competencia) ?? 0;
  const valorMetaNumerico = useMemo(() => {
    if (!valorMetaInput.trim()) return 0;
    const parsed = parseCurrencyInput(valorMetaInput);
    return Number.isNaN(parsed) || parsed < 0 ? 0 : Math.round(parsed * 100) / 100;
  }, [valorMetaInput]);

  const progressoPct =
    valorMetaNumerico > 0
      ? Math.min(999, Math.round((realizadoMes / valorMetaNumerico) * 100))
      : 0;

  const acoesDoMes = useMemo(() => {
    if (!metaAtual) return [];
    return tarefasMeta
      .filter((t) => t.meta_id === metaAtual.id)
      .sort((a, b) => {
        if (a.status === 'concluida' && b.status !== 'concluida') return 1;
        if (a.status !== 'concluida' && b.status === 'concluida') return -1;
        return (a.data_vencimento ?? '9999').localeCompare(b.data_vencimento ?? '9999');
      });
  }, [tarefasMeta, metaAtual]);

  const upsertMeta = async (): Promise<MetaMensalRow> => {
    if (!lojaId) throw new Error('Loja não identificada');
    const db = getUntypedClient();
    const { data, error } = await db
      .from('metas_mensais')
      .upsert(
        {
          loja_id: lojaId,
          competencia,
          valor_meta: valorMetaNumerico,
          anotacoes_pessoais: anotacoes.trim() || null,
        },
        { onConflict: 'loja_id,competencia' }
      )
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message || 'Erro ao salvar meta');
    return data;
  };

  const saveMetaMutation = useMutation({
    mutationFn: upsertMeta,
    onSuccess: async () => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey: ['metas_mensais', lojaId] });
      setFeedback({
        variant: 'success',
        message: `Meta de ${formatCompetenciaLabel(competencia)} salva com sucesso.`,
      });
    },
    onError: (err) => {
      setFeedback({
        variant: 'danger',
        message: err instanceof Error ? err.message : 'Não foi possível salvar a meta.',
      });
    },
  });

  const addAcaoMutation = useMutation({
    mutationFn: async () => {
      if (!lojaId || !perfil) throw new Error('Usuário ou loja não identificados');
      const titulo = novaAcaoTitulo.trim();
      if (titulo.length < 2) {
        throw new Error('Descreva a ação para alcançar a meta.');
      }
      if (!novaAcaoPrazo) {
        throw new Error('Informe o prazo para concluir a ação.');
      }
      const metaRow = metaAtual ?? (await upsertMeta());
      const db = getUntypedClient();
      const { error } = await db.from('tarefas').insert({
        loja_id: lojaId,
        titulo,
        descricao: `Ação da meta de ${formatCompetenciaLabel(competencia)}`,
        prioridade: novaAcaoPrioridade,
        status: 'pendente',
        data_vencimento: novaAcaoPrazo,
        criado_por: perfil.id,
        origem: 'meta',
        meta_id: metaRow.id,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      triggerHaptic(15);
      setNovaAcaoTitulo('');
      setFeedback({
        variant: 'success',
        message: 'Ação adicionada e enviada automaticamente para a aba Tarefas.',
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['metas_mensais', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['tarefas_meta', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['tarefas', lojaId] }),
      ]);
    },
    onError: (err) => {
      setFeedback({
        variant: 'danger',
        message: err instanceof Error ? err.message : 'Erro ao adicionar ação.',
      });
    },
  });

  const toggleAcaoMutation = useMutation({
    mutationFn: async (tarefa: TarefaMetaRow) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const db = getUntypedClient();
      const nextStatus = tarefa.status === 'concluida' ? 'pendente' : 'concluida';
      const { error } = await db
        .from('tarefas')
        .update({ status: nextStatus })
        .eq('id', tarefa.id)
        .eq('loja_id', lojaId);
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      triggerHaptic(10);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tarefas_meta', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['tarefas', lojaId] }),
      ]);
    },
  });

  const deleteAcaoMutation = useMutation({
    mutationFn: async (tarefaId: string) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const db = getUntypedClient();
      const { error } = await db
        .from('tarefas')
        .delete()
        .eq('id', tarefaId)
        .eq('loja_id', lojaId);
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      triggerHaptic(10);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tarefas_meta', lojaId] }),
        queryClient.invalidateQueries({ queryKey: ['tarefas', lojaId] }),
      ]);
    },
  });

  const handleSaveMeta = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    saveMetaMutation.mutate();
  };

  const handleAddAcao = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    addAcaoMutation.mutate();
  };

  if (loadingMetas) {
    return <SkeletonList count={3} compact />;
  }

  return (
    <div className="space-y-4">
      {feedback ? (
        <div role="status">
          <BadgeStatus
            variant={feedback.variant}
            label={feedback.message}
            className="w-full justify-start rounded-inner py-2"
          />
        </div>
      ) : null}

      {/* Card principal: Meta do Mês */}
      <Card elevated>
        <form onSubmit={handleSaveMeta} className="space-y-4" noValidate>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="inline-flex items-center gap-1.5 text-lg font-semibold text-ink-primary">
                <Target aria-hidden="true" className="h-5 w-5 text-brand-hover" />
                <span>Meta do mês</span>
              </h2>
              <p className="text-xs text-ink-secondary">
                Defina o valor alvo, acompanhe o progresso e registre suas anotações pessoais.
              </p>
            </div>
            <BadgeStatus
              variant={progressoPct >= 100 ? 'success' : 'brand'}
              label={`${progressoPct}% atingido`}
              className="tabular-value"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="meta-mes" className="mb-1 block text-xs font-semibold">
                Mês da meta *
              </label>
              <input
                id="meta-mes"
                type="month"
                value={competencia}
                onChange={(e) => setCompetencia(e.target.value)}
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="meta-valor" className="mb-1 block text-xs font-semibold">
                Valor da meta (R$) *
              </label>
              <input
                id="meta-valor"
                type="text"
                inputMode="decimal"
                value={valorMetaInput}
                onChange={(e) => setValorMetaInput(e.target.value)}
                placeholder="Ex.: 15.000,00"
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm"
              />
            </div>
          </div>

          {/* Barra de progresso em % */}
          <div className="space-y-1.5 rounded-inner border border-rest bg-elevated p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-ink-secondary">
                Realizado (entradas pagas):{' '}
                <strong className="tabular-value text-success">
                  {formatCurrencyBRL(realizadoMes)}
                </strong>
              </span>
              <span className="tabular-value font-semibold text-ink-primary">
                Meta: {formatCurrencyBRL(valorMetaNumerico)}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-ink-primary/10">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  progressoPct >= 100 ? 'bg-success' : 'bg-brand'
                }`}
                style={{ width: `${Math.min(100, progressoPct)}%` }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="meta-notas" className="mb-1 block text-xs font-semibold">
              Anotações pessoais
            </label>
            <textarea
              id="meta-notas"
              rows={3}
              value={anotacoes}
              onChange={(e) => setAnotacoes(e.target.value)}
              placeholder="Estratégias, ideias, lembretes ou reflexões sobre este mês..."
              className="w-full rounded-inner border border-rest bg-elevated p-3 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saveMetaMutation.isPending}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform active:scale-95 hover:bg-brand-hover disabled:opacity-60 sm:w-auto"
            >
              <Save aria-hidden="true" className="h-4 w-4" />
              <span>
                {saveMetaMutation.isPending
                  ? 'Salvando...'
                  : metaAtual
                    ? 'Atualizar meta do mês'
                    : 'Salvar meta do mês'}
              </span>
            </button>
          </div>
        </form>
      </Card>

      {/* Ações da meta (viram Tarefas automaticamente) */}
      <Card density="compact">
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-semibold text-ink-primary">
              Ações para alcançar a meta ({formatCompetenciaLabel(competencia)})
            </h3>
            <p className="text-xs text-ink-secondary">
              Cada ação adicionada aqui aparece automaticamente como tarefa na aba Tarefas.
            </p>
          </div>

          <form onSubmit={handleAddAcao} className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label htmlFor="acao-titulo" className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                Ação / tarefa *
              </label>
              <input
                id="acao-titulo"
                type="text"
                value={novaAcaoTitulo}
                onChange={(e) => setNovaAcaoTitulo(e.target.value)}
                placeholder="Ex.: Fazer promoção de películas 3D"
                className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-elevated px-3 text-sm"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="acao-prazo" className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                Prazo *
              </label>
              <input
                id="acao-prazo"
                type="date"
                value={novaAcaoPrazo}
                onChange={(e) => setNovaAcaoPrazo(e.target.value)}
                className="tabular-value min-h-[44px] w-full rounded-inner-compact border border-rest bg-elevated px-3 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="acao-prio" className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                Prioridade
              </label>
              <select
                id="acao-prio"
                value={novaAcaoPrioridade}
                onChange={(e) =>
                  setNovaAcaoPrioridade(e.target.value as 'baixa' | 'media' | 'alta')
                }
                className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-elevated px-2.5 text-xs"
              >
                <option value="baixa">Baixa</option>
                <option value="media">Média</option>
                <option value="alta">Alta</option>
              </select>
            </div>

            <div className="flex items-end sm:col-span-2">
              <button
                type="submit"
                disabled={addAcaoMutation.isPending}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-inner-compact bg-brand px-3 text-xs font-semibold text-white transition-transform active:scale-95 hover:bg-brand-hover disabled:opacity-60"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                <span>{addAcaoMutation.isPending ? '...' : 'Adicionar'}</span>
              </button>
            </div>
          </form>

          {acoesDoMes.length === 0 ? (
            <p className="rounded-inner border border-dashed border-rest bg-elevated/60 p-4 text-center text-xs text-ink-secondary">
              Nenhuma ação cadastrada para {formatCompetenciaLabel(competencia)} ainda.
            </p>
          ) : (
            <ul className="space-y-2">
              {acoesDoMes.map((acao) => {
                const concluida = acao.status === 'concluida';
                return (
                  <li
                    key={acao.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-inner-compact border border-rest bg-elevated px-3 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => toggleAcaoMutation.mutate(acao)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      {concluida ? (
                        <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-success" />
                      ) : (
                        <Circle aria-hidden="true" className="h-5 w-5 shrink-0 text-ink-secondary" />
                      )}
                      <div className="min-w-0">
                        <p
                          className={`truncate text-sm font-medium ${
                            concluida
                              ? 'text-ink-secondary line-through'
                              : 'text-ink-primary'
                          }`}
                        >
                          {acao.titulo}
                        </p>
                        <p className="tabular-value inline-flex items-center gap-1 text-[11px] text-ink-secondary">
                          <Calendar aria-hidden="true" className="h-3 w-3" />
                          <span>Prazo: {formatDateBR(acao.data_vencimento)}</span>
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-2">
                      <BadgeStatus
                        variant={
                          acao.prioridade === 'alta'
                            ? 'danger'
                            : acao.prioridade === 'media'
                              ? 'warning'
                              : 'neutral'
                        }
                        label={
                          acao.prioridade === 'alta'
                            ? 'Alta'
                            : acao.prioridade === 'media'
                              ? 'Média'
                              : 'Baixa'
                        }
                      />
                      <button
                        type="button"
                        onClick={() => deleteAcaoMutation.mutate(acao.id)}
                        aria-label={`Excluir ação ${acao.titulo}`}
                        className="flex h-9 w-9 items-center justify-center rounded-inner-compact border border-rest bg-surface text-danger hover:bg-danger-soft"
                      >
                        <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      {/* Histórico de Metas separado por mês */}
      <Card density="compact">
        <div className="space-y-3">
          <h3 className="inline-flex items-center gap-1.5 text-base font-semibold text-ink-primary">
            <History aria-hidden="true" className="h-4 w-4 text-brand-hover" />
            <span>Histórico de metas</span>
          </h3>

          {metas.length === 0 ? (
            <EmptyState
              title="Nenhuma meta registrada ainda"
              description="Salve a meta do mês acima para começar seu histórico mensal."
              icon={<Target aria-hidden="true" className="h-6 w-6" />}
            />
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {metas.map((m) => {
                const real = realizadoPorMes.get(m.competencia) ?? 0;
                const val = Number(m.valor_meta || 0);
                const pct = val > 0 ? Math.round((real / val) * 100) : 0;
                const acoes = tarefasMeta.filter((t) => t.meta_id === m.id);
                const feitas = acoes.filter((t) => t.status === 'concluida').length;
                const selected = m.competencia === competencia;

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      setCompetencia(m.competencia);
                    }}
                    className={`flex flex-col gap-2 rounded-inner border p-3.5 text-left transition-transform active:scale-[0.98] ${
                      selected
                        ? 'border-focus bg-brand-soft/60'
                        : 'border-rest bg-elevated hover:bg-brand-soft/30'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink-primary">
                        {formatCompetenciaLabel(m.competencia)}
                      </span>
                      <BadgeStatus
                        variant={pct >= 100 ? 'success' : 'brand'}
                        label={`${pct}%`}
                        className="tabular-value"
                      />
                    </div>
                    <div className="space-y-0.5 text-xs text-ink-secondary">
                      <p className="tabular-value">
                        Meta: <strong className="text-ink-primary">{formatCurrencyBRL(val)}</strong>
                      </p>
                      <p className="tabular-value">
                        Realizado: <strong className="text-success">{formatCurrencyBRL(real)}</strong>
                      </p>
                      <p>
                        Ações: {feitas}/{acoes.length} concluída(s)
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}