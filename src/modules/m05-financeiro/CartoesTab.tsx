import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CreditCard, Edit3, Loader2, Plus, RotateCcw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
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
import type { Database, FuncaoCartao } from '../../types/database';
import { useAuth } from '../auth/AuthContext';

type Cartao = Database['public']['Tables']['cartoes']['Row'];

const FUNCAO_LABELS: Record<FuncaoCartao, string> = {
  credito: 'Crédito',
  debito: 'Débito',
  ambos: 'Crédito e Débito',
};

interface CartaoFormState {
  nome: string;
  bandeira: string;
  funcao: FuncaoCartao;
  ultimos_4: string;
  dia_fechamento: string;
  dia_vencimento: string;
  limite: string;
  saldo_fatura: string;
}

const EMPTY_FORM: CartaoFormState = {
  nome: '',
  bandeira: '',
  funcao: 'credito',
  ultimos_4: '',
  dia_fechamento: '',
  dia_vencimento: '',
  limite: '',
  saldo_fatura: '0,00',
};

export function CartoesTab() {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Cartao | null>(null);
  const [form, setForm] = useState<CartaoFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [inativarTarget, setInativarTarget] = useState<Cartao | null>(null);
  const [vinculos, setVinculos] = useState<number | null>(null);
  const [checkingVinculos, setCheckingVinculos] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'danger';
    message: string;
  } | null>(null);

  const queryKey = ['cartoes', lojaId];

  const {
    data: cartoes = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<Cartao[]>({
    queryKey,
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('cartoes')
        .select('*')
        .eq('loja_id', lojaId as string)
        .order('ativo', { ascending: false })
        .order('nome', { ascending: true });
      if (error) throw new Error('Erro ao carregar cartões');
      return data ?? [];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const limiteVal = form.limite.trim() ? parseCurrencyInput(form.limite) : null;
      const saldoVal = form.saldo_fatura.trim() ? parseCurrencyInput(form.saldo_fatura) : 0;
      const fech = form.dia_fechamento ? Number.parseInt(form.dia_fechamento, 10) : null;
      const venc = form.dia_vencimento ? Number.parseInt(form.dia_vencimento, 10) : null;

      const payload = {
        nome: form.nome.trim(),
        bandeira: form.bandeira.trim() || null,
        funcao: form.funcao,
        ultimos_4: form.ultimos_4.replace(/\D/g, '').slice(0, 4) || null,
        dia_fechamento: form.funcao !== 'debito' ? fech : null,
        dia_vencimento: form.funcao !== 'debito' ? venc : null,
        limite: limiteVal,
        saldo_fatura: Number.isNaN(saldoVal) ? 0 : saldoVal,
      };

      if (editing) {
        const { error } = await supabase
          .from('cartoes')
          .update(payload)
          .eq('id', editing.id)
          .eq('loja_id', lojaId);
        if (error) throw new Error(error.message);
        return 'updated';
      }

      const { error } = await supabase.from('cartoes').insert({
        loja_id: lojaId,
        ...payload,
      });
      if (error) throw new Error(error.message);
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
        message: action === 'updated' ? 'Cartão atualizado.' : 'Cartão cadastrado.',
      });
    },
    onError: () => {
      setFormError('Não foi possível salvar o cartão. Verifique os dados.');
    },
  });

  const toggleAtivoMutation = useMutation({
    mutationFn: async ({ id, ativo }: { id: string; ativo: boolean }) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('cartoes')
        .update({ ativo })
        .eq('id', id)
        .eq('loja_id', lojaId);
      if (error) throw new Error(error.message);
      return ativo;
    },
    onSuccess: async (ativo) => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey });
      setInativarTarget(null);
      setVinculos(null);
      setFeedback({
        variant: 'success',
        message: ativo
          ? 'Cartão reativado.'
          : 'Cartão inativado preservando o histórico vinculado.',
      });
    },
  });

  const openInativar = async (cartao: Cartao) => {
    setInativarTarget(cartao);
    setVinculos(null);
    if (!lojaId) return;
    setCheckingVinculos(true);
    try {
      const supabase = getSupabaseClient();
      const [e, o, l] = await Promise.all([
        supabase
          .from('entradas_estoque')
          .select('id', { count: 'exact', head: true })
          .eq('loja_id', lojaId)
          .eq('cartao_id', cartao.id),
        supabase
          .from('os_servicos_itens')
          .select('id', { count: 'exact', head: true })
          .eq('loja_id', lojaId)
          .eq('cartao_id', cartao.id),
        supabase
          .from('lancamentos_financeiros')
          .select('id', { count: 'exact', head: true })
          .eq('loja_id', lojaId)
          .eq('cartao_id', cartao.id),
      ]);
      setVinculos((e.count ?? 0) + (o.count ?? 0) + (l.count ?? 0));
    } finally {
      setCheckingVinculos(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (form.nome.trim().length < 2) {
      setFormError('Informe o nome/instituição do cartão.');
      return;
    }
    if (form.ultimos_4 && form.ultimos_4.replace(/\D/g, '').length !== 4) {
      setFormError('Últimos 4 dígitos devem conter exatamente 4 números.');
      return;
    }
    saveMutation.mutate();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-ink-primary">Gestão de Cartões</h2>
          <p className="text-xs text-ink-secondary">
            Crédito/débito, vencimento e saldo/fatura
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm(EMPTY_FORM);
            setFormError(null);
            setFormOpen(true);
          }}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-4 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98]"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          <span>Novo cartão</span>
        </button>
      </div>

      {feedback ? (
        <BadgeStatus
          variant={feedback.variant}
          label={feedback.message}
          className="w-full justify-start rounded-inner py-2"
        />
      ) : null}

      {isLoading ? (
        <SkeletonList count={2} compact />
      ) : isError ? (
        <ErrorState
          title="Erro ao carregar cartões"
          onRetry={() => {
            void refetch();
          }}
        />
      ) : cartoes.length === 0 ? (
        <EmptyState
          title="Nenhum cartão cadastrado"
          description="Cadastre os cartões de crédito e débito usados nas compras da loja."
          icon={<CreditCard aria-hidden="true" className="h-7 w-7" />}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {cartoes.map((cartao) => {
            const temFatura = cartao.saldo_fatura > 0;
            return (
              <Card key={cartao.id} density="compact">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-base font-semibold text-ink-primary">
                        {cartao.nome}
                      </h3>
                      <BadgeStatus
                        variant={cartao.ativo ? 'success' : 'neutral'}
                        label={cartao.ativo ? 'Ativo' : 'Inativo'}
                      />
                    </div>
                    <p className="mt-0.5 text-xs text-ink-secondary">
                      {FUNCAO_LABELS[cartao.funcao]}
                      {cartao.bandeira ? ` • ${cartao.bandeira}` : ''}
                      {cartao.ultimos_4 ? ` • final ${cartao.ultimos_4}` : ''}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rest pt-3">
                  <div>
                    <p className="text-[11px] text-ink-secondary">
                      {cartao.funcao === 'debito' ? 'Saldo utilizado' : 'Fatura atual'}
                    </p>
                    <p
                      className={`tabular-value text-base font-bold ${
                        temFatura ? 'text-danger' : 'text-success'
                      }`}
                    >
                      {formatCurrencyBRL(cartao.saldo_fatura)}
                    </p>
                    {cartao.dia_vencimento ? (
                      <p className="tabular-value text-[11px] text-ink-secondary">
                        Vence dia {cartao.dia_vencimento}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(cartao);
                        setForm({
                          nome: cartao.nome,
                          bandeira: cartao.bandeira ?? '',
                          funcao: cartao.funcao,
                          ultimos_4: cartao.ultimos_4 ?? '',
                          dia_fechamento: cartao.dia_fechamento ? String(cartao.dia_fechamento) : '',
                          dia_vencimento: cartao.dia_vencimento ? String(cartao.dia_vencimento) : '',
                          limite:
                            cartao.limite !== null
                              ? Number(cartao.limite).toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                })
                              : '',
                          saldo_fatura: Number(cartao.saldo_fatura).toLocaleString('pt-BR', {
                            minimumFractionDigits: 2,
                          }),
                        });
                        setFormError(null);
                        setFormOpen(true);
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold transition-transform hover:bg-brand-soft active:scale-[0.98]"
                    >
                      <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Editar</span>
                    </button>

                    {cartao.ativo ? (
                      <button
                        type="button"
                        onClick={() => {
                          void openInativar(cartao);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-inner-compact border border-rest bg-surface px-3 text-xs font-semibold text-danger transition-transform hover:bg-danger-soft active:scale-[0.98]"
                      >
                        <Ban aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Inativar</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          toggleAtivoMutation.mutate({ id: cartao.id, ativo: true })
                        }
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-inner-compact border border-rest bg-success-soft px-3 text-xs font-semibold text-success transition-transform active:scale-[0.98]"
                      >
                        <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Reativar</span>
                      </button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ModalContainer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar cartão' : 'Novo cartão'}
        subtitle="Instituição, função e vencimento"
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
              form="cartao-form"
              disabled={saveMutation.isPending}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98] disabled:opacity-60"
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <span>Salvar cartão</span>
              )}
            </button>
          </div>
        }
      >
        <form id="cartao-form" onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="card-nome" className="mb-1 block text-xs font-semibold">
              Instituição / Nome *
            </label>
            <input
              id="card-nome"
              type="text"
              value={form.nome}
              onChange={(e) => setForm((p) => ({ ...p, nome: e.target.value }))}
              placeholder="Ex.: Nubank Empresa"
              className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm focus:border-focus focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="card-funcao" className="mb-1 block text-xs font-semibold">
                Função
              </label>
              <select
                id="card-funcao"
                value={form.funcao}
                onChange={(e) =>
                  setForm((p) => ({ ...p, funcao: e.target.value as FuncaoCartao }))
                }
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm focus:border-focus focus:outline-none"
              >
                <option value="credito">Crédito</option>
                <option value="debito">Débito</option>
                <option value="ambos">Ambos</option>
              </select>
            </div>
            <div>
              <label htmlFor="card-bandeira" className="mb-1 block text-xs font-semibold">
                Bandeira
              </label>
              <input
                id="card-bandeira"
                type="text"
                value={form.bandeira}
                onChange={(e) => setForm((p) => ({ ...p, bandeira: e.target.value }))}
                placeholder="Visa, Master..."
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm focus:border-focus focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="card-last4" className="mb-1 block text-xs font-semibold">
                Últimos 4 dígitos
              </label>
              <input
                id="card-last4"
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={form.ultimos_4}
                onChange={(e) => setForm((p) => ({ ...p, ultimos_4: e.target.value }))}
                placeholder="1234"
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm focus:border-focus focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="card-fatura" className="mb-1 block text-xs font-semibold">
                Saldo / Fatura (R$)
              </label>
              <input
                id="card-fatura"
                type="text"
                inputMode="decimal"
                value={form.saldo_fatura}
                onChange={(e) => setForm((p) => ({ ...p, saldo_fatura: e.target.value }))}
                className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm focus:border-focus focus:outline-none"
              />
            </div>
          </div>
          {form.funcao !== 'debito' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="card-venc" className="mb-1 block text-xs font-semibold">
                  Dia vencimento
                </label>
                <input
                  id="card-venc"
                  type="number"
                  min={1}
                  max={31}
                  value={form.dia_vencimento}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, dia_vencimento: e.target.value }))
                  }
                  className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm focus:border-focus focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="card-lim" className="mb-1 block text-xs font-semibold">
                  Limite (R$)
                </label>
                <input
                  id="card-lim"
                  type="text"
                  inputMode="decimal"
                  value={form.limite}
                  onChange={(e) => setForm((p) => ({ ...p, limite: e.target.value }))}
                  className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm focus:border-focus focus:outline-none"
                />
              </div>
            </div>
          ) : null}
          {formError ? <BadgeStatus variant="danger" label={formError} /> : null}
        </form>
      </ModalContainer>

      <ModalContainer
        open={Boolean(inativarTarget)}
        onClose={() => setInativarTarget(null)}
        title="Inativar cartão"
        subtitle={inativarTarget?.nome}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setInativarTarget(null)}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary transition-transform active:scale-[0.98]"
            >
              Cancelar
            </button>
            {inativarTarget ? (
              <ActionLockConfirmButton
                key={inativarTarget.id}
                label="Confirmar inativação"
                lockedLabel="Liberando em"
                submitting={toggleAtivoMutation.isPending}
                onConfirm={() =>
                  toggleAtivoMutation.mutate({ id: inativarTarget.id, ativo: false })
                }
              />
            ) : null}
          </div>
        }
      >
        <div className="space-y-3 text-sm text-ink-secondary">
          <p>
            Cartões com histórico vinculado não podem ser excluídos fisicamente. Inative
            para remover das opções padrão preservando todos os registros.
          </p>
          {checkingVinculos ? (
            <BadgeStatus variant="neutral" label="Verificando vínculos..." />
          ) : vinculos !== null ? (
            <BadgeStatus
              variant={vinculos > 0 ? 'warning' : 'success'}
              label={
                vinculos > 0
                  ? `${vinculos} registro(s) vinculado(s) — apenas inativação permitida`
                  : 'Nenhum registro vinculado'
              }
            />
          ) : null}
        </div>
      </ModalContainer>
    </div>
  );
}