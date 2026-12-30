import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  Edit3,
  FolderTree,
  Package,
  Plus,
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
import { CATEGORY_ICONS, getCategoryIcon } from '../../lib/categoryIcons';
import { formatCurrencyBRL, triggerHaptic } from '../../lib/formatters';
import { getSupabaseClient } from '../../lib/supabase';
import type { Database } from '../../types/database';
import { useAuth } from '../auth/AuthContext';

type Categoria = Database['public']['Tables']['categorias']['Row'];
type ProdutoItem = Database['public']['Tables']['produtos']['Row'];
type ProdutoResumo = Pick<
  ProdutoItem,
  'id' | 'nome' | 'estoque_atual' | 'estoque_minimo' | 'preco_venda' | 'categoria_id'
>;

interface CategoriaFormState {
  nome: string;
  icone: string;
  parent_id: string;
  mostrar_atalho_inicial: boolean;
  mostrar_atalho_estoque: boolean;
}

const EMPTY_FORM: CategoriaFormState = {
  nome: '',
  icone: 'package',
  parent_id: '',
  mostrar_atalho_inicial: false,
  mostrar_atalho_estoque: false,
};

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function CategoriasTab() {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Categoria | null>(null);
  const [form, setForm] = useState<CategoriaFormState>(EMPTY_FORM);
  const [novasSubs, setNovasSubs] = useState<string[]>([]);
  const [novaSubInput, setNovaSubInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Menus suspensos abertos por categoria pai
  const [expandedCatIds, setExpandedCatIds] = useState<Record<string, boolean>>({});
  // Categoria ou subcategoria selecionada para ver produtos
  const [selectedCatView, setSelectedCatView] = useState<Categoria | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Categoria | null>(null);
  const [linkedProducts, setLinkedProducts] = useState<ProdutoResumo[]>([]);
  const [linkedSubs, setLinkedSubs] = useState<Categoria[]>([]);
  const [checkingLinks, setCheckingLinks] = useState(false);

  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'danger';
    message: string;
  } | null>(null);

  const categoriasKey = ['categorias', lojaId];

  const {
    data: categorias = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: categoriasKey,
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

  const { data: produtos = [] } = useQuery<ProdutoResumo[]>({
    queryKey: ['produtos', lojaId],
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('produtos')
        .select('id, nome, estoque_atual, estoque_minimo, preco_venda, categoria_id')
        .eq('loja_id', lojaId as string)
        .order('nome', { ascending: true });

      if (error) throw new Error('Erro ao carregar produtos');
      return (data ?? []) as ProdutoResumo[];
    },
  });

  const categoriaById = useMemo(
    () => new Map(categorias.map((c) => [c.id, c])),
    [categorias]
  );

  const { rootCategorias, subByParent } = useMemo(() => {
    const roots = categorias
      .filter((cat) => !cat.parent_id)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

    const map = new Map<string, Categoria[]>();
    for (const cat of categorias) {
      if (!cat.parent_id) continue;
      const list = map.get(cat.parent_id) ?? [];
      list.push(cat);
      map.set(cat.parent_id, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    }
    return { rootCategorias: roots, subByParent: map };
  }, [categorias]);

  const produtosByCatId = useMemo(() => {
    const map = new Map<string, ProdutoResumo[]>();
    for (const prod of produtos) {
      if (!prod.categoria_id) continue;
      const list = map.get(prod.categoria_id) ?? [];
      list.push(prod);
      map.set(prod.categoria_id, list);
    }
    return map;
  }, [produtos]);

  const getProdutosDaCategoria = (cat: Categoria): ProdutoResumo[] => {
    const diretos = produtosByCatId.get(cat.id) ?? [];
    if (cat.parent_id) return diretos;
    const subs = subByParent.get(cat.id) ?? [];
    const dosFilhos = subs.flatMap((sub) => produtosByCatId.get(sub.id) ?? []);
    return [...diretos, ...dosFilhos].sort((a, b) =>
      a.nome.localeCompare(b.nome, 'pt-BR')
    );
  };

  // Aviso em tempo real se já existe categoria/subcategoria com o mesmo nome no mesmo nível
  const duplicateWarning = useMemo(() => {
    const target = normalizeText(form.nome);
    if (target.length < 2) return null;
    const targetParent = form.parent_id || null;
    const found = categorias.find(
      (cat) =>
        cat.id !== editing?.id &&
        (cat.parent_id ?? null) === targetParent &&
        normalizeText(cat.nome) === target
    );
    return found
      ? `Já existe "${found.nome}" cadastrada neste mesmo nível.`
      : null;
  }, [categorias, editing?.id, form.nome, form.parent_id]);

  const toggleExpand = (catId: string) => {
    triggerHaptic(8);
    setExpandedCatIds((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const addNovaSubDraft = () => {
    const clean = novaSubInput.trim();
    if (clean.length < 2) return;
    const exists = novasSubs.some(
      (item) => normalizeText(item) === normalizeText(clean)
    );
    if (!exists) {
      triggerHaptic(8);
      setNovasSubs((prev) => [...prev, clean]);
    }
    setNovaSubInput('');
  };

  const removeNovaSubDraft = (nome: string) => {
    setNovasSubs((prev) => prev.filter((item) => item !== nome));
  };

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      form: CategoriaFormState;
      subsToCreate: string[];
    }) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const values = {
        nome: payload.form.nome.trim(),
        icone: payload.form.icone,
        parent_id: payload.form.parent_id || null,
        mostrar_atalho_inicial: payload.form.mostrar_atalho_inicial,
        mostrar_atalho_estoque: payload.form.mostrar_atalho_estoque,
      };

      if (editing) {
        const { error } = await supabase
          .from('categorias')
          .update(values)
          .eq('id', editing.id)
          .eq('loja_id', lojaId);
        if (error) throw new Error(error.message);
        return { action: 'updated' as const, subsCount: 0, parentId: editing.id };
      }

      const { data: created, error } = await supabase
        .from('categorias')
        .insert({
          loja_id: lojaId,
          ...values,
        })
        .select('id')
        .single();
      if (error || !created) throw new Error(error?.message || 'Erro ao criar categoria');

      let subsCount = 0;
      if (!values.parent_id && payload.subsToCreate.length > 0) {
        const uniqueSubs = Array.from(
          new Map(
            payload.subsToCreate
              .map((s) => s.trim())
              .filter((s) => s.length >= 2)
              .map((s) => [normalizeText(s), s])
          ).values()
        );

        if (uniqueSubs.length > 0) {
          const { error: subsErr } = await supabase.from('categorias').insert(
            uniqueSubs.map((nome) => ({
              loja_id: lojaId,
              nome,
              icone: values.icone,
              parent_id: created.id,
              mostrar_atalho_inicial: false,
              mostrar_atalho_estoque: false,
            }))
          );
          if (subsErr) {
            throw new Error(
              `Categoria criada, mas houve erro ao criar subcategorias: ${subsErr.message}`
            );
          }
          subsCount = uniqueSubs.length;
        }
      }

      return { action: 'created' as const, subsCount, parentId: created.id };
    },
    onSuccess: async ({ action, subsCount, parentId }) => {
      triggerHaptic(15);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: categoriasKey }),
        queryClient.invalidateQueries({ queryKey: ['produtos', lojaId] }),
      ]);
      if (action === 'created' && subsCount > 0) {
        setExpandedCatIds((prev) => ({ ...prev, [parentId]: true }));
      }
      if (form.parent_id) {
        setExpandedCatIds((prev) => ({ ...prev, [form.parent_id]: true }));
      }
      setFormOpen(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      setNovasSubs([]);
      setNovaSubInput('');
      setFormError(null);
      setFeedback({
        variant: 'success',
        message:
          action === 'updated'
            ? 'Categoria atualizada e refletida nos produtos vinculados.'
            : subsCount > 0
              ? `Categoria criada com ${subsCount} subcategoria(s).`
              : 'Categoria criada com sucesso.',
      });
    },
    onError: (err) => {
      const msg =
        err instanceof Error && err.message.includes('duplicate')
          ? 'Já existe uma categoria ou subcategoria com esse nome neste nível.'
          : err instanceof Error && err.message.includes('subcategorias:')
            ? err.message
            : 'Não foi possível salvar a categoria. Verifique os dados e sua conexão.';
      setFormError(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('categorias')
        .delete()
        .eq('id', id)
        .eq('loja_id', lojaId);
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey: categoriasKey });
      setDeleteTarget(null);
      setLinkedProducts([]);
      setLinkedSubs([]);
      setFeedback({
        variant: 'success',
        message: 'Categoria excluída com sucesso.',
      });
    },
    onError: () => {
      setFeedback({
        variant: 'danger',
        message: 'Exclusão bloqueada: existem produtos ou subcategorias vinculados.',
      });
    },
  });

  const openCreateModal = (parentId = '') => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, parent_id: parentId });
    setNovasSubs([]);
    setNovaSubInput('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (cat: Categoria) => {
    setEditing(cat);
    setForm({
      nome: cat.nome,
      icone: cat.icone || 'package',
      parent_id: cat.parent_id ?? '',
      mostrar_atalho_inicial: cat.mostrar_atalho_inicial,
      mostrar_atalho_estoque: cat.mostrar_atalho_estoque,
    });
    setNovasSubs([]);
    setNovaSubInput('');
    setFormError(null);
    setFormOpen(true);
  };

  const openDeleteModal = async (cat: Categoria) => {
    setDeleteTarget(cat);
    setLinkedProducts([]);
    setLinkedSubs([]);
    if (!lojaId) return;

    setCheckingLinks(true);
    try {
      const supabase = getSupabaseClient();
      const childIds = (subByParent.get(cat.id) ?? []).map((item) => item.id);
      const idsToCheck = [cat.id, ...childIds];

      const { data: prods } = await supabase
        .from('produtos')
        .select('id, nome, estoque_atual, estoque_minimo, preco_venda, categoria_id')
        .eq('loja_id', lojaId)
        .in('categoria_id', idsToCheck)
        .order('nome', { ascending: true });

      setLinkedProducts((prods ?? []) as ProdutoResumo[]);
      setLinkedSubs(subByParent.get(cat.id) ?? []);
    } finally {
      setCheckingLinks(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (form.nome.trim().length < 2) {
      setFormError('Informe um nome com pelo menos 2 caracteres.');
      return;
    }

    if (!form.icone) {
      setFormError('Selecione um ícone obrigatório.');
      return;
    }

    if (duplicateWarning) {
      setFormError(duplicateWarning);
      return;
    }

    // Inclui também o texto que ficou digitado no campo de subcategoria
    const pendingSub = novaSubInput.trim();
    const subsToCreate =
      !editing && !form.parent_id
        ? pendingSub.length >= 2
          ? [...novasSubs, pendingSub]
          : novasSubs
        : [];

    saveMutation.mutate({ form, subsToCreate });
  };

  const isDeleteBlocked = linkedProducts.length > 0 || linkedSubs.length > 0;
  const produtosSelecionados = selectedCatView
    ? getProdutosDaCategoria(selectedCatView)
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-ink-primary">
            Categorias e Subcategorias
          </h2>
          <p className="text-xs text-ink-secondary">
            Clique em uma categoria ou subcategoria para ver os produtos cadastrados.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal('')}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-4 text-sm font-semibold text-white transition-transform active:scale-95 hover:bg-brand-hover"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          <span>Nova categoria</span>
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
          title="Não foi possível carregar as categorias"
          onRetry={() => {
            void refetch();
          }}
        />
      ) : rootCategorias.length === 0 ? (
        <EmptyState
          title="Nenhuma categoria cadastrada"
          description="Crie categorias e subcategorias para organizar seus produtos e atalhos."
          icon={<FolderTree aria-hidden="true" className="h-7 w-7" />}
          action={
            <button
              type="button"
              onClick={() => openCreateModal('')}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform active:scale-95 hover:bg-brand-hover"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              <span>Criar categoria</span>
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {rootCategorias.map((cat) => {
            const Icon = getCategoryIcon(cat.icone);
            const subs = subByParent.get(cat.id) ?? [];
            const isExpanded = Boolean(expandedCatIds[cat.id]);
            const totalProds = getProdutosDaCategoria(cat).length;

            return (
              <Card key={cat.id} density="compact">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    {/* Menu suspenso se a categoria possuir subcategorias */}
                    {subs.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => toggleExpand(cat.id)}
                        aria-expanded={isExpanded}
                        aria-label={
                          isExpanded
                            ? `Recolher subcategorias de ${cat.nome}`
                            : `Expandir subcategorias de ${cat.nome}`
                        }
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-inner-compact border border-rest bg-elevated text-ink-secondary transition-transform active:scale-95 hover:bg-brand-soft hover:text-brand-hover"
                      >
                        <ChevronDown
                          aria-hidden="true"
                          className={`h-4 w-4 transition-transform duration-200 ${
                            isExpanded ? 'rotate-180' : 'rotate-0'
                          }`}
                        />
                      </button>
                    ) : null}

                    {/* Área clicável para visualizar produtos da categoria */}
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        setSelectedCatView(cat);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-inner-compact p-1 text-left transition-transform active:scale-[0.99] hover:bg-brand-soft/45"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-inner-compact border border-rest bg-brand-soft text-brand-hover">
                        <Icon aria-hidden="true" className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-semibold text-ink-primary">
                          {cat.nome}
                        </h3>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          <BadgeStatus
                            variant="neutral"
                            label={`${totalProds} ${totalProds === 1 ? 'produto' : 'produtos'}`}
                          />
                          {subs.length > 0 ? (
                            <BadgeStatus
                              variant="neutral"
                              label={`${subs.length} ${subs.length === 1 ? 'subcategoria' : 'subcategorias'}`}
                            />
                          ) : null}
                          {cat.mostrar_atalho_inicial ? (
                            <BadgeStatus variant="brand" label="Atalho Inicial" />
                          ) : null}
                          {cat.mostrar_atalho_estoque ? (
                            <BadgeStatus variant="success" label="Atalho Estoque" />
                          ) : null}
                        </div>
                      </div>
                    </button>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openCreateModal(cat.id)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold text-brand-hover transition-transform active:scale-95 hover:bg-brand-soft"
                    >
                      <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Subcategoria</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(cat)}
                      aria-label={`Editar ${cat.nome}`}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-inner-compact border border-rest bg-elevated px-3 text-xs font-semibold text-ink-primary transition-transform active:scale-95 hover:bg-brand-soft"
                    >
                      <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void openDeleteModal(cat);
                      }}
                      aria-label={`Excluir ${cat.nome}`}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-inner-compact border border-rest bg-surface px-3 text-xs font-semibold text-danger transition-transform active:scale-95 hover:bg-danger-soft"
                    >
                      <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Excluir</span>
                    </button>
                  </div>
                </div>

                {/* Menu suspenso de subcategorias */}
                {subs.length > 0 && isExpanded ? (
                  <div className="mt-3 space-y-2 border-t border-rest pt-3 pl-2 sm:pl-6">
                    {subs.map((sub) => {
                      const SubIcon = getCategoryIcon(sub.icone);
                      const subProdsCount = (produtosByCatId.get(sub.id) ?? []).length;
                      return (
                        <div
                          key={sub.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-inner-compact border border-rest bg-elevated px-2.5 py-2"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(10);
                              setSelectedCatView(sub);
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-inner-compact p-1 text-left transition-transform active:scale-[0.99] hover:bg-brand-soft/45"
                          >
                            <SubIcon
                              aria-hidden="true"
                              className="h-4 w-4 shrink-0 text-ink-secondary"
                            />
                            <span className="truncate text-sm font-medium text-ink-primary">
                              {sub.nome}
                            </span>
                            <BadgeStatus
                              variant="neutral"
                              label={`${subProdsCount} ${subProdsCount === 1 ? 'prod.' : 'prods.'}`}
                            />
                            {sub.mostrar_atalho_inicial ? (
                              <BadgeStatus variant="brand" label="Inicial" />
                            ) : null}
                            {sub.mostrar_atalho_estoque ? (
                              <BadgeStatus variant="success" label="Estoque" />
                            ) : null}
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(sub)}
                              aria-label={`Editar ${sub.nome}`}
                              className="flex h-11 w-11 items-center justify-center rounded-inner-compact border border-rest bg-surface text-ink-primary transition-transform active:scale-95 hover:bg-brand-soft"
                            >
                              <Edit3 aria-hidden="true" className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void openDeleteModal(sub);
                              }}
                              aria-label={`Excluir ${sub.nome}`}
                              className="flex h-11 w-11 items-center justify-center rounded-inner-compact border border-rest bg-surface text-danger transition-transform active:scale-95 hover:bg-danger-soft"
                            >
                              <Trash2 aria-hidden="true" className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Produtos da Categoria ou Subcategoria */}
      <ModalContainer
        open={Boolean(selectedCatView)}
        onClose={() => setSelectedCatView(null)}
        title={selectedCatView?.nome ?? 'Produtos'}
        subtitle={
          selectedCatView?.parent_id
            ? `Subcategoria de ${categoriaById.get(selectedCatView.parent_id)?.nome ?? 'categoria'} • ${produtosSelecionados.length} ${produtosSelecionados.length === 1 ? 'produto' : 'produtos'}`
            : `Categoria principal • ${produtosSelecionados.length} ${produtosSelecionados.length === 1 ? 'produto' : 'produtos'}`
        }
        footer={
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setSelectedCatView(null)}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-5 text-sm font-semibold text-ink-primary hover:bg-canvas"
            >
              Fechar
            </button>
          </div>
        }
      >
        {produtosSelecionados.length === 0 ? (
          <EmptyState
            title="Nenhum produto aqui ainda"
            description="Cadastre produtos e selecione esta categoria para listá-los automaticamente."
            icon={<Package aria-hidden="true" className="h-6 w-6" />}
          />
        ) : (
          <ul className="max-h-[55dvh] space-y-2 overflow-y-auto pr-1">
            {produtosSelecionados.map((prod) => {
              const subCat =
                prod.categoria_id && prod.categoria_id !== selectedCatView?.id
                  ? categoriaById.get(prod.categoria_id)
                  : null;
              const estoqueBaixo =
                prod.estoque_minimo > 0 && prod.estoque_atual <= prod.estoque_minimo;

              return (
                <li
                  key={prod.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-inner border border-rest bg-elevated px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink-primary">
                      {prod.nome}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-secondary">
                      {subCat ? (
                        <span className="rounded-full border border-rest bg-surface px-2 py-0.5 font-medium">
                          {subCat.nome}
                        </span>
                      ) : null}
                      <span
                        className={`tabular-value font-semibold ${
                          estoqueBaixo ? 'text-danger' : 'text-ink-secondary'
                        }`}
                      >
                        Estoque: {prod.estoque_atual} un.
                      </span>
                    </div>
                  </div>
                  <span className="tabular-value shrink-0 text-sm font-bold text-ink-primary">
                    {formatCurrencyBRL(Number(prod.preco_venda || 0))}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </ModalContainer>

      {/* Modal Criar / Editar */}
      <ModalContainer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editing
            ? 'Editar categoria'
            : form.parent_id
              ? 'Nova subcategoria'
              : 'Nova categoria'
        }
        subtitle="Nome e ícone são obrigatórios"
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
              form="categoria-form"
              disabled={saveMutation.isPending}
              className="min-h-[48px] rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform active:scale-95 hover:bg-brand-hover disabled:opacity-60"
            >
              {saveMutation.isPending
                ? 'Salvando...'
                : editing
                  ? 'Salvar alterações'
                  : 'Salvar'}
            </button>
          </div>
        }
      >
        <form id="categoria-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="cat-nome"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Nome *
            </label>
            <input
              id="cat-nome"
              type="text"
              required
              value={form.nome}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, nome: event.target.value }))
              }
              placeholder="Ex.: Carregadores, Películas..."
              className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
            />
            {duplicateWarning ? (
              <p role="alert" className="mt-1 text-xs font-medium text-danger">
                {duplicateWarning}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="cat-parent"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Categoria principal (opcional — deixe em branco para categoria raiz)
            </label>
            <select
              id="cat-parent"
              value={form.parent_id}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, parent_id: event.target.value }))
              }
              className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
            >
              <option value="">Nenhuma (Categoria principal)</option>
              {rootCategorias
                .filter((cat) => cat.id !== editing?.id)
                .map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.nome}
                  </option>
                ))}
            </select>
          </div>

          {/* Opção de já criar subcategoria(s) ao cadastrar uma nova categoria principal */}
          {!editing && !form.parent_id ? (
            <div className="space-y-2 rounded-inner border border-rest bg-elevated p-3">
              <label
                htmlFor="cat-nova-sub"
                className="block text-xs font-semibold text-ink-primary"
              >
                Subcategorias (opcional — já crie junto com esta categoria)
              </label>
              <div className="flex gap-2">
                <input
                  id="cat-nova-sub"
                  type="text"
                  value={novaSubInput}
                  onChange={(e) => setNovaSubInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addNovaSubDraft();
                    }
                  }}
                  placeholder="Ex.: Tipo-C, Lightning, 3D..."
                  className="min-h-[44px] flex-1 rounded-inner-compact border border-rest bg-surface px-3 text-sm text-ink-primary focus:border-focus focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addNovaSubDraft}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-inner-compact border border-rest bg-brand-soft px-3 text-xs font-semibold text-brand-hover transition-transform active:scale-95 hover:bg-brand hover:text-white"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  <span>Adicionar</span>
                </button>
              </div>
              {novasSubs.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {novasSubs.map((subNome) => (
                    <span
                      key={subNome}
                      className="inline-flex items-center gap-1 rounded-full border border-rest bg-surface px-2.5 py-1 text-xs font-medium text-ink-primary"
                    >
                      <span>{subNome}</span>
                      <button
                        type="button"
                        onClick={() => removeNovaSubDraft(subNome)}
                        aria-label={`Remover subcategoria ${subNome}`}
                        className="text-ink-secondary hover:text-danger"
                      >
                        <X aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <div>
            <p className="mb-2 text-xs font-semibold text-ink-primary">
              Ícone obrigatório *
            </p>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {CATEGORY_ICONS.map((option) => {
                const Icon = option.icon;
                const selected = form.icone === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, icone: option.key }))}
                    aria-pressed={selected}
                    title={option.label}
                    className={[
                      'flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-inner-compact border px-1 py-2 text-[10px] font-medium motion-gpu transition-transform active:scale-95',
                      selected
                        ? 'border-focus bg-brand text-white'
                        : 'border-rest bg-elevated text-ink-secondary hover:bg-brand-soft hover:text-ink-primary',
                    ].join(' ')}
                  >
                    <Icon aria-hidden="true" className="h-5 w-5" />
                    <span className="max-w-full truncate">
                      {option.label.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-2 rounded-inner border border-rest bg-elevated px-3.5 text-xs font-medium text-ink-primary">
              <span>Atalho na Inicial</span>
              <input
                type="checkbox"
                checked={form.mostrar_atalho_inicial}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    mostrar_atalho_inicial: event.target.checked,
                  }))
                }
                className="h-4 w-4 accent-brand"
              />
            </label>

            <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-2 rounded-inner border border-rest bg-elevated px-3.5 text-xs font-medium text-ink-primary">
              <span>Atalho no Estoque</span>
              <input
                type="checkbox"
                checked={form.mostrar_atalho_estoque}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    mostrar_atalho_estoque: event.target.checked,
                  }))
                }
                className="h-4 w-4 accent-brand"
              />
            </label>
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

      {/* Modal de Exclusão Segura */}
      <ModalContainer
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Excluir categoria"
        subtitle={deleteTarget?.nome}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary hover:bg-canvas"
            >
              Fechar
            </button>
            {deleteTarget && !checkingLinks && !isDeleteBlocked ? (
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
          {checkingLinks ? (
            <BadgeStatus variant="neutral" label="Verificando produtos vinculados..." />
          ) : isDeleteBlocked ? (
            <>
              <BadgeStatus
                variant="danger"
                label="Exclusão bloqueada por vínculo"
                className="w-full justify-start rounded-inner py-2"
              />
              <p>
                Não é permitido excluir esta categoria enquanto houver subcategorias ou
                produtos vinculados (mesmo com estoque 0). Reatribua ou remova os itens
                abaixo primeiro:
              </p>

              {linkedSubs.length > 0 ? (
                <div className="rounded-inner border border-rest bg-elevated p-3">
                  <p className="mb-1.5 text-xs font-semibold text-ink-primary">
                    Subcategorias vinculadas ({linkedSubs.length})
                  </p>
                  <ul className="space-y-1 text-xs text-ink-secondary">
                    {linkedSubs.map((sub) => (
                      <li key={sub.id}>• {sub.nome}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {linkedProducts.length > 0 ? (
                <div className="rounded-inner border border-rest bg-elevated p-3">
                  <p className="mb-1.5 text-xs font-semibold text-ink-primary">
                    Produtos vinculados ({linkedProducts.length})
                  </p>
                  <ul className="max-h-48 space-y-1 overflow-y-auto text-xs text-ink-secondary">
                    {linkedProducts.map((prod) => (
                      <li key={prod.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">• {prod.nome}</span>
                        <span className="tabular-value shrink-0 font-medium text-ink-primary">
                          Estoque: {prod.estoque_atual}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : (
            <p>
              Nenhum produto ou subcategoria está vinculado. Aguarde a trava de segurança
              de 5 segundos para confirmar a exclusão definitiva.
            </p>
          )}
        </div>
      </ModalContainer>
    </div>
  );
}