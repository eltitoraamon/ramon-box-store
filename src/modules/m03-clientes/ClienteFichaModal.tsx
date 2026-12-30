import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Plus,
  ShieldCheck,
  FileText,
  Trash2,
  UserX,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  ActionLockConfirmButton,
  BadgeStatus,
  Card,
  ModalContainer,
  SkeletonList,
} from '../../components/ui';
import { ComprovantePreviewModal } from '../../components/ui/ComprovantePreviewModal';
import {
  formatCurrencyBRL,
  parseCurrencyInput,
  triggerHaptic,
} from '../../lib/formatters';
import type { ComprovanteData } from '../../lib/pdf-jpeg';
import { getSupabaseClient } from '../../lib/supabase';
import {
  buildMensagemCobrancaConsolidada,
  buildMensagemCobrancaIndividual,
  buildMensagemContatoSimples,
  buildWhatsAppUrl,
  formatDateBR,
} from '../../lib/whatsapp';
import type { Database } from '../../types/database';
import { useAuth } from '../auth/AuthContext';

type Cliente = Database['public']['Tables']['clientes']['Row'];
type Pedido = Database['public']['Tables']['pedidos_cliente']['Row'];
type Lancamento = Database['public']['Tables']['lancamentos_financeiros']['Row'];

interface ClienteFichaModalProps {
  cliente: Cliente | null;
  nomeLoja: string;
  onClose: () => void;
  onChanged: (message: string) => void;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function ClienteFichaModal({
  cliente,
  nomeLoja,
  onClose,
  onChanged,
}: ClienteFichaModalProps) {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [novoPedidoOpen, setNovoPedidoOpen] = useState(false);
  const [pedidoDesc, setPedidoDesc] = useState('');
  const [pedidoValor, setPedidoValor] = useState('');
  const [pedidoPrev, setPedidoPrev] = useState('');
  const [pedidoError, setPedidoError] = useState<string | null>(null);

  const [deletePedidoTarget, setDeletePedidoTarget] = useState<Pedido | null>(null);
  const [confirmArquivar, setConfirmArquivar] = useState(false);
  const [confirmExcluir, setConfirmExcluir] = useState(false);
  const [relatorioDebitosData, setRelatorioDebitosData] = useState<ComprovanteData | null>(null);
  const [loadingRelatorio, setLoadingRelatorio] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const enabled = Boolean(cliente && lojaId);

  const { data: pedidos = [], isLoading: loadingPedidos } = useQuery<Pedido[]>({
    queryKey: ['pedidos_cliente', lojaId, cliente?.id],
    enabled,
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('pedidos_cliente')
        .select('*')
        .eq('loja_id', lojaId as string)
        .eq('cliente_id', (cliente as Cliente).id)
        .order('data_pedido', { ascending: false });
      if (error) throw new Error('Erro ao carregar pedidos');
      return data ?? [];
    },
  });

  const { data: lancamentos = [], isLoading: loadingLanc } = useQuery<Lancamento[]>({
    queryKey: ['lancamentos_cliente', lojaId, cliente?.id],
    enabled,
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('lancamentos_financeiros')
        .select('*')
        .eq('loja_id', lojaId as string)
        .eq('cliente_id', (cliente as Cliente).id)
        .eq('tipo', 'receita')
        .order('data_competencia', { ascending: false });
      if (error) throw new Error('Erro ao carregar histórico financeiro');
      return data ?? [];
    },
  });

  const { data: loja } = useQuery({
    queryKey: ['loja', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('lojas')
        .select('nome, telefone, instagram, endereco')
        .eq('id', lojaId as string)
        .maybeSingle();
      return data ?? null;
    },
  });

  // Garantias das vendas do cliente
  const { data: garantias = [] } = useQuery({
    queryKey: ['garantias_cliente', lojaId, cliente?.id],
    enabled,
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data: vendas } = await supabase
        .from('vendas')
        .select('id, codigo, data_venda')
        .eq('loja_id', lojaId as string)
        .eq('cliente_id', (cliente as Cliente).id);

      const vendaIds = (vendas ?? []).map((v) => v.id);
      if (vendaIds.length === 0) return [];

      const { data: itens } = await supabase
        .from('venda_itens')
        .select('id, venda_id, descricao_produto, possui_garantia_congelada, dias_garantia_congelados, data_fim_garantia')
        .eq('loja_id', lojaId as string)
        .in('venda_id', vendaIds)
        .eq('possui_garantia_congelada', true)
        .order('data_fim_garantia', { ascending: false });

      const vendaMap = new Map((vendas ?? []).map((v) => [v.id, v]));
      return (itens ?? []).map((item) => ({
        ...item,
        codigoVenda: vendaMap.get(item.venda_id)?.codigo ?? '',
      }));
    },
  });

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['pedidos_cliente', lojaId, cliente?.id] }),
      queryClient.invalidateQueries({ queryKey: ['clientes', lojaId] }),
      queryClient.invalidateQueries({ queryKey: ['clientes_resumo', lojaId] }),
    ]);
  };

  const createPedidoMutation = useMutation({
    mutationFn: async () => {
      if (!cliente || !lojaId) throw new Error('Cliente inválido');
      const supabase = getSupabaseClient();
      const valor = pedidoValor.trim() ? parseCurrencyInput(pedidoValor) : 0;
      if (Number.isNaN(valor) || valor < 0) throw new Error('Valor inválido');

      const { error } = await supabase.from('pedidos_cliente').insert({
        loja_id: lojaId,
        cliente_id: cliente.id,
        descricao: pedidoDesc.trim(),
        valor_estimado: valor,
        data_pedido: todayIso(),
        data_previsao: pedidoPrev || null,
        status: 'pendente',
        criado_por: perfil?.id ?? null,
      });
      if (error) throw new Error('Erro ao criar pedido');
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await invalidateAll();
      setNovoPedidoOpen(false);
      setPedidoDesc('');
      setPedidoValor('');
      setPedidoPrev('');
      setPedidoError(null);
    },
    onError: () => {
      setPedidoError('Não foi possível registrar o pedido. Tente novamente.');
    },
  });

  const entregarPedidoMutation = useMutation({
    mutationFn: async (pedidoId: string) => {
      if (!lojaId) throw new Error('Loja inválida');
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('pedidos_cliente')
        .update({ status: 'entregue', data_entrega: todayIso() })
        .eq('id', pedidoId)
        .eq('loja_id', lojaId);
      if (error) throw new Error('Erro ao confirmar entrega');
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await invalidateAll();
    },
  });

  const deletePedidoMutation = useMutation({
    mutationFn: async (pedidoId: string) => {
      if (!lojaId) throw new Error('Loja inválida');
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('pedidos_cliente')
        .delete()
        .eq('id', pedidoId)
        .eq('loja_id', lojaId);
      if (error) throw new Error('Erro ao excluir pedido');
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await invalidateAll();
      setDeletePedidoTarget(null);
    },
  });

  const arquivarMutation = useMutation({
    mutationFn: async (arquivar: boolean) => {
      if (!cliente || !lojaId) throw new Error('Cliente inválido');
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('clientes')
        .update({
          arquivado: arquivar,
          arquivado_em: arquivar ? new Date().toISOString() : null,
        })
        .eq('id', cliente.id)
        .eq('loja_id', lojaId);
      if (error) throw new Error('Erro ao atualizar arquivamento');
      return arquivar;
    },
    onSuccess: async (arquivar) => {
      triggerHaptic(15);
      await invalidateAll();
      setConfirmArquivar(false);
      onChanged(
        arquivar
          ? 'Cliente arquivado com sucesso.'
          : 'Cliente reativado para a lista principal.'
      );
      onClose();
    },
    onError: () => {
      setActionError('Não foi possível alterar o status de arquivamento.');
    },
  });

  const excluirSeguroMutation = useMutation({
    mutationFn: async () => {
      if (!cliente) throw new Error('Cliente inválido');
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc('excluir_cliente_seguro', {
        p_cliente_id: cliente.id,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await invalidateAll();
      setConfirmExcluir(false);
      onChanged('Cliente anonimizado com segurança.');
      onClose();
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('5 anos')) {
        setActionError('Exclusão bloqueada: cliente possui menos de 5 anos sem movimentação.');
      } else if (msg.toLowerCase().includes('pendente') || msg.toLowerCase().includes('aberto')) {
        setActionError('Exclusão bloqueada: cliente possui débitos pendentes ou OS aberta.');
      } else {
        setActionError('Não foi possível excluir/anonimizar este cliente.');
      }
    },
  });

  if (!cliente) return null;

  const today = todayIso();
  const pedidosPendentes = pedidos.filter((p) => p.status === 'pendente');
  const debitosPendentes = lancamentos.filter((l) => l.status === 'pendente');

  const handleGerarRelatorioDebitos = async () => {
    if (!cliente || !lojaId || debitosPendentes.length === 0) return;
    setLoadingRelatorio(true);
    setActionError(null);
    try {
      const supabase = getSupabaseClient();
      const vendaIds = Array.from(
        new Set(debitosPendentes.map((d) => d.venda_id).filter((id): id is string => Boolean(id)))
      );
      const osIds = Array.from(
        new Set(
          debitosPendentes
            .map((d) => d.ordem_servico_id)
            .filter((id): id is string => Boolean(id))
        )
      );

      const [vendaItensRes, osItensRes] = await Promise.all([
        vendaIds.length > 0
          ? supabase
              .from('venda_itens')
              .select('venda_id, descricao_produto, quantidade')
              .eq('loja_id', lojaId)
              .in('venda_id', vendaIds)
          : Promise.resolve({ data: [] as Array<{ venda_id: string; descricao_produto: string; quantidade: number }> }),
        osIds.length > 0
          ? supabase
              .from('os_servicos_itens')
              .select('ordem_servico_id, descricao, quantidade')
              .eq('loja_id', lojaId)
              .in('ordem_servico_id', osIds)
          : Promise.resolve({ data: [] as Array<{ ordem_servico_id: string; descricao: string; quantidade: number }> }),
      ]);

      const vendaItensMap = new Map<string, string[]>();
      for (const it of vendaItensRes.data ?? []) {
        const list = vendaItensMap.get(it.venda_id) ?? [];
        list.push(`${it.quantidade}x ${it.descricao_produto}`);
        vendaItensMap.set(it.venda_id, list);
      }

      const osItensMap = new Map<string, string[]>();
      for (const it of osItensRes.data ?? []) {
        const list = osItensMap.get(it.ordem_servico_id) ?? [];
        list.push(`${it.quantidade}x ${it.descricao}`);
        osItensMap.set(it.ordem_servico_id, list);
      }

      const hoje = new Date().toISOString().slice(0, 10);
      const codigoCurto = `DEB-${hoje.replace(/-/g, '').slice(2)}`;

      const totalPagoCliente = lancamentos
        .filter((l) => l.status === 'pago' && l.tipo === 'receita')
        .reduce((acc, item) => acc + item.valor, 0);

      setRelatorioDebitosData({
        tipo: 'debitos',
        codigo: codigoCurto,
        dataEmissao: hoje,
        loja: {
          nome: loja?.nome || 'RAMON BOX STORE',
          telefone: loja?.telefone,
          instagram: loja?.instagram,
          endereco: loja?.endereco,
        },
        cliente: {
          nome: cliente.nome,
          telefone: cliente.telefone,
          cpfCnpj: cliente.cpf_cnpj,
        },
        itens: debitosPendentes.map((deb) => {
          const itensRelacionados = deb.venda_id
            ? vendaItensMap.get(deb.venda_id) ?? []
            : deb.ordem_servico_id
              ? osItensMap.get(deb.ordem_servico_id) ?? []
              : [];

          // Separa badge de código (ex.: "OS 20B912S3T26B") e subtítulo (ex.: "Parcela 1/1")
          const partesDesc = deb.descricao.split(/\s*[—–-]\s*/);
          const codigoBadge = partesDesc.length > 1 ? partesDesc[0].trim() : null;
          const subtituloDesc =
            partesDesc.length > 1
              ? partesDesc.slice(1).join(' — ').trim()
              : deb.venda_id
                ? 'Item de venda'
                : deb.ordem_servico_id
                  ? 'Ordem de serviço'
                  : 'Saldo pendente';

          const tituloPrincipal =
            itensRelacionados.length > 0 ? itensRelacionados.join(', ') : deb.descricao;

          const statusItem: 'pendente' | 'vencido' =
            deb.data_vencimento && deb.data_vencimento < hoje ? 'vencido' : 'pendente';

          return {
            codigo: codigoBadge,
            titulo: tituloPrincipal,
            subtitulo: subtituloDesc,
            dataCompra: deb.data_competencia || hoje,
            dataVencimento: deb.data_vencimento,
            quantidade: 1,
            valorUnitario: deb.valor,
            valorTotal: deb.valor,
            status: statusItem,
          };
        }),
        totalPendente: totalDebito,
        valorPago: totalPagoCliente,
        observacaoCliente:
          'Em caso de dúvidas sobre algum item, valor ou data de vencimento, fale com a RAMON BOX STORE pelo WhatsApp.',
      });
    } catch {
      setActionError('Não foi possível gerar o relatório de débitos.');
    } finally {
      setLoadingRelatorio(false);
    }
  };
  const totalDebito = debitosPendentes.reduce((acc, item) => acc + item.valor, 0);

  const waContatoUrl = buildWhatsAppUrl(
    cliente.telefone ?? '',
    buildMensagemContatoSimples(cliente.nome, nomeLoja)
  );

  const waConsolidadoUrl = buildWhatsAppUrl(
    cliente.telefone ?? '',
    buildMensagemCobrancaConsolidada({
      nomeCliente: cliente.nome,
      nomeLoja,
      itens: debitosPendentes.map((d) => ({
        descricao: d.descricao,
        valor: d.valor,
        dataVencimento: d.data_vencimento,
      })),
    })
  );

  const handleCreatePedido = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPedidoError(null);
    if (pedidoDesc.trim().length < 2) {
      setPedidoError('Descreva o pedido do cliente.');
      return;
    }
    createPedidoMutation.mutate();
  };

  return (
    <>
    <ModalContainer
      open={Boolean(cliente)}
      onClose={onClose}
      title={cliente.nome}
      subtitle="Ficha do cliente, pedidos, débitos e garantias"
      size="lg"
    >
      <div className="space-y-5">
        {/* Dados cadastrais + atalho WhatsApp */}
        <Card density="compact">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-ink-secondary">Telefone</dt>
                <dd className="tabular-value font-semibold text-ink-primary">
                  {cliente.telefone || 'Não informado'}
                </dd>
              </div>
              {cliente.cpf_cnpj ? (
                <div>
                  <dt className="text-ink-secondary">CPF / CNPJ</dt>
                  <dd className="tabular-value font-medium text-ink-primary">
                    {cliente.cpf_cnpj}
                  </dd>
                </div>
              ) : null}
              {cliente.endereco ? (
                <div className="sm:col-span-2">
                  <dt className="text-ink-secondary">Endereço</dt>
                  <dd className="font-medium text-ink-primary">{cliente.endereco}</dd>
                </div>
              ) : null}
            </dl>

            <a
              href={waContatoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-inner border border-rest bg-success-soft px-4 text-xs font-semibold text-success transition-transform hover:opacity-90 active:scale-[0.98]"
            >
              <MessageCircle aria-hidden="true" className="h-4 w-4" />
              <span>Abrir WhatsApp</span>
            </a>
          </div>
        </Card>

        {actionError ? (
          <div role="alert">
            <BadgeStatus
              variant="danger"
              label={actionError}
              className="w-full justify-start rounded-inner py-2"
            />
          </div>
        ) : null}

        {/* Débitos pendentes e cobrança WhatsApp consolidada/individual */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink-primary">
              Débitos pendentes ({debitosPendentes.length})
            </h3>
            {debitosPendentes.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={loadingRelatorio}
                  onClick={() => {
                    void handleGerarRelatorioDebitos();
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact border border-rest bg-brand-soft px-3.5 text-xs font-semibold text-brand-hover transition-transform hover:bg-brand hover:text-white active:scale-[0.98] disabled:opacity-60"
                >
                  {loadingRelatorio ? (
                    <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileText aria-hidden="true" className="h-3.5 w-3.5" />
                  )}
                  <span>{loadingRelatorio ? 'Gerando...' : 'Relatório de débitos'}</span>
                </button>
                <a
                  href={waConsolidadoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact bg-success px-3.5 text-xs font-semibold text-white transition-transform hover:opacity-90 active:scale-[0.98]"
                >
                  <MessageCircle aria-hidden="true" className="h-3.5 w-3.5" />
                  <span className="tabular-value">
                    Cobrar tudo ({formatCurrencyBRL(totalDebito)})
                  </span>
                </a>
              </div>
            ) : null}
          </div>

          {loadingLanc ? (
            <SkeletonList count={1} compact />
          ) : debitosPendentes.length === 0 ? (
            <BadgeStatus variant="success" label="Sem débitos pendentes" />
          ) : (
            <div className="space-y-2">
              {debitosPendentes.map((deb) => {
                const vencido = Boolean(deb.data_vencimento && deb.data_vencimento < today);
                const waItemUrl = buildWhatsAppUrl(
                  cliente.telefone ?? '',
                  buildMensagemCobrancaIndividual({
                    nomeCliente: cliente.nome,
                    nomeLoja,
                    item: {
                      descricao: deb.descricao,
                      valor: deb.valor,
                      dataVencimento: deb.data_vencimento,
                    },
                  })
                );

                return (
                  <div
                    key={deb.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-inner border border-rest bg-elevated p-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-sm font-medium text-ink-primary">
                        {deb.descricao}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="tabular-value font-semibold text-ink-primary">
                          {formatCurrencyBRL(deb.valor)}
                        </span>
                        <BadgeStatus
                          variant={vencido ? 'danger' : 'brand'}
                          label={
                            vencido
                              ? `Vencido (${formatDateBR(deb.data_vencimento)})`
                              : `Pendente (${formatDateBR(deb.data_vencimento)})`
                          }
                        />
                      </div>
                    </div>

                    <a
                      href={waItemUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-inner-compact border border-rest bg-surface px-3 text-xs font-semibold text-success transition-transform hover:bg-success-soft active:scale-[0.98]"
                    >
                      <MessageCircle aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Cobrar item</span>
                    </a>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Pedidos pendentes */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink-primary">
              Pedidos pendentes ({pedidosPendentes.length})
            </h3>
            <button
              type="button"
              onClick={() => setNovoPedidoOpen((prev) => !prev)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact border border-rest bg-brand-soft px-3 text-xs font-semibold text-brand-hover transition-transform hover:bg-brand hover:text-white active:scale-[0.98]"
            >
              <Plus aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Novo pedido</span>
            </button>
          </div>

          {novoPedidoOpen ? (
            <form
              onSubmit={handleCreatePedido}
              className="space-y-3 rounded-inner border border-rest bg-elevated p-3"
              noValidate
            >
              <input
                type="text"
                value={pedidoDesc}
                onChange={(event) => setPedidoDesc(event.target.value)}
                placeholder="Descrição do pedido/encomenda *"
                className="min-h-[44px] w-full rounded-inner-compact border border-rest bg-surface px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={pedidoValor}
                  onChange={(event) => setPedidoValor(event.target.value)}
                  placeholder="Valor estimado (R$)"
                  className="tabular-value min-h-[44px] rounded-inner-compact border border-rest bg-surface px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
                />
                <input
                  type="date"
                  value={pedidoPrev}
                  onChange={(event) => setPedidoPrev(event.target.value)}
                  className="tabular-value min-h-[44px] rounded-inner-compact border border-rest bg-surface px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
                />
              </div>
              {pedidoError ? <BadgeStatus variant="danger" label={pedidoError} /> : null}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNovoPedidoOpen(false)}
                  className="min-h-[44px] rounded-inner-compact border border-rest bg-surface px-3.5 text-xs font-semibold text-ink-secondary transition-transform active:scale-[0.98]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={createPedidoMutation.isPending}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact bg-brand px-4 text-xs font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98] disabled:opacity-60"
                >
                  {createPedidoMutation.isPending ? (
                    <>
                      <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                      <span>Salvando...</span>
                    </>
                  ) : (
                    <span>Salvar pedido</span>
                  )}
                </button>
              </div>
            </form>
          ) : null}

          {loadingPedidos ? (
            <SkeletonList count={1} compact />
          ) : pedidosPendentes.length === 0 ? (
            <p className="text-xs text-ink-secondary">Nenhum pedido pendente.</p>
          ) : (
            <div className="space-y-2">
              {pedidosPendentes.map((ped) => {
                const atrasado = Boolean(ped.data_previsao && ped.data_previsao < today);
                return (
                  <div
                    key={ped.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-inner border border-rest bg-elevated p-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-sm font-medium text-ink-primary">
                        {ped.descricao}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {ped.valor_estimado > 0 ? (
                          <span className="tabular-value font-semibold text-ink-primary">
                            {formatCurrencyBRL(ped.valor_estimado)}
                          </span>
                        ) : null}
                        <BadgeStatus
                          variant={atrasado ? 'danger' : 'warning'}
                          label={
                            atrasado
                              ? `Atrasado (${formatDateBR(ped.data_previsao)})`
                              : ped.data_previsao
                                ? `Prev.: ${formatDateBR(ped.data_previsao)}`
                                : 'Pendente'
                          }
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={entregarPedidoMutation.isPending}
                        onClick={() => entregarPedidoMutation.mutate(ped.id)}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-inner-compact border border-rest bg-success-soft px-3 text-xs font-semibold text-success transition-transform active:scale-[0.98]"
                      >
                        <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Entregue</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletePedidoTarget(ped)}
                        aria-label={`Excluir pedido ${ped.descricao}`}
                        className="flex h-11 w-11 items-center justify-center rounded-inner-compact border border-rest bg-surface text-danger transition-transform hover:bg-danger-soft active:scale-95"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {deletePedidoTarget ? (
            <div className="rounded-inner border border-rest bg-danger-soft p-3 text-xs">
              <p className="font-semibold text-danger">
                Confirmar exclusão do pedido &ldquo;{deletePedidoTarget.descricao}&rdquo;?
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setDeletePedidoTarget(null)}
                  className="min-h-[40px] rounded-inner-compact border border-rest bg-surface px-3 font-semibold text-ink-secondary"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deletePedidoMutation.isPending}
                  onClick={() => deletePedidoMutation.mutate(deletePedidoTarget.id)}
                  className="min-h-[40px] rounded-inner-compact bg-danger px-3 font-semibold text-white"
                >
                  Excluir pedido
                </button>
              </div>
            </div>
          ) : null}
        </section>

        {/* Histórico financeiro colorido */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-ink-primary">
            Histórico financeiro ({lancamentos.length})
          </h3>
          {lancamentos.length === 0 ? (
            <p className="text-xs text-ink-secondary">Nenhuma movimentação registrada.</p>
          ) : (
            <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {lancamentos.map((lanc) => {
                const vencido =
                  lanc.status === 'pendente' &&
                  Boolean(lanc.data_vencimento && lanc.data_vencimento < today);
                const variant =
                  lanc.status === 'pago' ? 'success' : vencido ? 'danger' : 'brand';
                const statusLabel =
                  lanc.status === 'pago' ? 'Pago' : vencido ? 'Vencido' : 'Pendente';

                return (
                  <div
                    key={lanc.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-inner-compact border border-rest bg-surface px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink-primary">
                        {lanc.descricao}
                      </p>
                      <p className="tabular-value text-[11px] text-ink-secondary">
                        {formatDateBR(lanc.data_pagamento ?? lanc.data_vencimento ?? lanc.data_competencia)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tabular-value font-semibold text-ink-primary">
                        {formatCurrencyBRL(lanc.valor)}
                      </span>
                      <BadgeStatus variant={variant} label={statusLabel} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Garantias */}
        {garantias.length > 0 ? (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-ink-primary">
              Validade de garantias ({garantias.length})
            </h3>
            <div className="space-y-1.5">
              {garantias.map((g) => {
                const expirada = Boolean(g.data_fim_garantia && g.data_fim_garantia < today);
                return (
                  <div
                    key={g.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-inner-compact border border-rest bg-elevated px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink-primary">
                        {g.descricao_produto}
                      </p>
                      <p className="tabular-value text-[11px] text-ink-secondary">
                        Venda {g.codigoVenda} • {g.dias_garantia_congelados} dias
                      </p>
                    </div>
                    <BadgeStatus
                      variant={expirada ? 'neutral' : 'success'}
                      label={
                        expirada
                          ? `Venceu ${formatDateBR(g.data_fim_garantia)}`
                          : `Até ${formatDateBR(g.data_fim_garantia)}`
                      }
                      icon={<ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Ações de arquivamento e exclusão segura */}
        <section className="space-y-3 border-t border-rest pt-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setConfirmExcluir(false);
                setConfirmArquivar((prev) => !prev);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact border border-rest bg-elevated px-3.5 text-xs font-semibold text-ink-primary transition-transform hover:bg-brand-soft active:scale-[0.98]"
            >
              <Archive aria-hidden="true" className="h-4 w-4" />
              <span>{cliente.arquivado ? 'Desarquivar cliente' : 'Arquivar cliente'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setConfirmArquivar(false);
                setConfirmExcluir((prev) => !prev);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact border border-rest bg-surface px-3.5 text-xs font-semibold text-danger transition-transform hover:bg-danger-soft active:scale-[0.98]"
            >
              <UserX aria-hidden="true" className="h-4 w-4" />
              <span>Excluir / anonimizar</span>
            </button>
          </div>

          {confirmArquivar ? (
            <div className="rounded-inner border border-rest bg-elevated p-3 text-xs">
              <p className="text-ink-secondary">
                {cliente.arquivado
                  ? 'Deseja reativar este cliente na aba de Ativos?'
                  : 'Deseja arquivar este cliente manualmente? O histórico financeiro será mantido.'}
              </p>
              <div className="mt-2 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmArquivar(false)}
                  className="min-h-[44px] rounded-inner-compact border border-rest bg-surface px-3 font-semibold text-ink-secondary transition-transform active:scale-[0.98]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={arquivarMutation.isPending}
                  onClick={() => arquivarMutation.mutate(!cliente.arquivado)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-inner-compact bg-brand px-4 font-semibold text-white transition-transform hover:bg-brand-hover active:scale-[0.98] disabled:opacity-60"
                >
                  {arquivarMutation.isPending ? (
                    <>
                      <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                      <span>Salvando...</span>
                    </>
                  ) : (
                    <span>Confirmar</span>
                  )}
                </button>
              </div>
            </div>
          ) : null}

          {confirmExcluir ? (
            <div className="space-y-3 rounded-inner border border-rest bg-danger-soft p-3 text-xs">
              <p className="text-ink-primary">
                A exclusão segura bloqueia clientes com menos de 5 anos sem movimentação,
                débitos pendentes ou OS em aberto. Quando liberada, anonimiza os dados
                pessoais para <em>&ldquo;Cliente excluído&rdquo;</em>.
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmExcluir(false)}
                  className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 font-semibold text-ink-secondary transition-transform active:scale-[0.98]"
                >
                  Cancelar
                </button>
                <ActionLockConfirmButton
                  key={cliente.id}
                  label="Confirmar anonimização"
                  lockedLabel="Liberando em"
                  submitting={excluirSeguroMutation.isPending}
                  onConfirm={() => excluirSeguroMutation.mutate()}
                />
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </ModalContainer>
    <ComprovantePreviewModal
      data={relatorioDebitosData}
      onClose={() => setRelatorioDebitosData(null)}
    />
    </>
  );
}