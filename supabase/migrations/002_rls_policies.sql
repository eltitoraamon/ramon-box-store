-- ============================================================================
-- RAMON BOX STORE — Migration 002: Políticas RLS Multi-Tenant (RNF-003)
-- ============================================================================
-- Princípios aplicados:
--   • RLS habilitada em todas as 15 tabelas do schema public
--   • Isolamento estrito por loja_id derivado de perfis_usuario (auth.uid())
--   • Uso de TO authenticated (nunca auth.role())
--   • Subselect (select ...) para cache initPlan no PostgreSQL
--   • UPDATE sempre possui USING e WITH CHECK (evita troca de loja_id)
--   • Função auxiliar em schema privado (não exposto na Data API)
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Helper SECURITY DEFINER em schema não exposto: evita recursão ao consultar
-- perfis_usuario dentro das políticas RLS e garante lookup por auth.uid().
CREATE OR REPLACE FUNCTION private.current_loja_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.loja_id
  FROM public.perfis_usuario p
  WHERE p.id = (SELECT auth.uid())
    AND p.ativo = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION private.current_loja_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.current_loja_id() TO authenticated;

-- ----------------------------------------------------------------------------
-- Habilitar RLS em todas as tabelas
-- ----------------------------------------------------------------------------
ALTER TABLE public.lojas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perfis_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fornecedores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cartoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entradas_estoque ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codigos_unicos_documento ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venda_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ordens_servico ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_servicos_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lancamentos_financeiros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tarefas ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 1. lojas (somente leitura e atualização da própria loja)
-- ----------------------------------------------------------------------------
CREATE POLICY lojas_select_own ON public.lojas
  FOR SELECT TO authenticated
  USING (id = (SELECT private.current_loja_id()));

CREATE POLICY lojas_update_own ON public.lojas
  FOR UPDATE TO authenticated
  USING (id = (SELECT private.current_loja_id()))
  WITH CHECK (id = (SELECT private.current_loja_id()));

-- ----------------------------------------------------------------------------
-- 2. perfis_usuario
-- ----------------------------------------------------------------------------
CREATE POLICY perfis_select_loja ON public.perfis_usuario
  FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR loja_id = (SELECT private.current_loja_id())
  );

-- Usuário só edita o próprio perfil e não pode alterar loja_id nem cargo
CREATE POLICY perfis_update_self ON public.perfis_usuario
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (
    id = (SELECT auth.uid())
    AND loja_id = (SELECT private.current_loja_id())
  );

-- ----------------------------------------------------------------------------
-- 9. codigos_unicos_documento (leitura da própria loja; escrita apenas via RPC)
-- ----------------------------------------------------------------------------
CREATE POLICY codigos_unicos_select_loja ON public.codigos_unicos_documento
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- ----------------------------------------------------------------------------
-- Macro conceitual de isolamento para as demais tabelas de negócio
-- ----------------------------------------------------------------------------

-- 3. categorias
CREATE POLICY categorias_select_loja ON public.categorias
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY categorias_insert_loja ON public.categorias
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY categorias_update_loja ON public.categorias
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY categorias_delete_loja ON public.categorias
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 4. produtos
CREATE POLICY produtos_select_loja ON public.produtos
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY produtos_insert_loja ON public.produtos
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY produtos_update_loja ON public.produtos
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY produtos_delete_loja ON public.produtos
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 5. fornecedores
CREATE POLICY fornecedores_select_loja ON public.fornecedores
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY fornecedores_insert_loja ON public.fornecedores
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY fornecedores_update_loja ON public.fornecedores
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY fornecedores_delete_loja ON public.fornecedores
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 6. cartoes
CREATE POLICY cartoes_select_loja ON public.cartoes
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY cartoes_insert_loja ON public.cartoes
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY cartoes_update_loja ON public.cartoes
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY cartoes_delete_loja ON public.cartoes
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 7. entradas_estoque
CREATE POLICY entradas_estoque_select_loja ON public.entradas_estoque
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY entradas_estoque_insert_loja ON public.entradas_estoque
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY entradas_estoque_update_loja ON public.entradas_estoque
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY entradas_estoque_delete_loja ON public.entradas_estoque
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 8. clientes
CREATE POLICY clientes_select_loja ON public.clientes
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY clientes_insert_loja ON public.clientes
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY clientes_update_loja ON public.clientes
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY clientes_delete_loja ON public.clientes
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 10. vendas
CREATE POLICY vendas_select_loja ON public.vendas
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY vendas_insert_loja ON public.vendas
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY vendas_update_loja ON public.vendas
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY vendas_delete_loja ON public.vendas
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 11. venda_itens
CREATE POLICY venda_itens_select_loja ON public.venda_itens
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY venda_itens_insert_loja ON public.venda_itens
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY venda_itens_update_loja ON public.venda_itens
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY venda_itens_delete_loja ON public.venda_itens
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 12. ordens_servico
CREATE POLICY ordens_servico_select_loja ON public.ordens_servico
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY ordens_servico_insert_loja ON public.ordens_servico
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY ordens_servico_update_loja ON public.ordens_servico
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY ordens_servico_delete_loja ON public.ordens_servico
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 13. os_servicos_itens
CREATE POLICY os_servicos_itens_select_loja ON public.os_servicos_itens
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY os_servicos_itens_insert_loja ON public.os_servicos_itens
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY os_servicos_itens_update_loja ON public.os_servicos_itens
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY os_servicos_itens_delete_loja ON public.os_servicos_itens
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 14. lancamentos_financeiros
CREATE POLICY lanc_fin_select_loja ON public.lancamentos_financeiros
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY lanc_fin_insert_loja ON public.lancamentos_financeiros
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY lanc_fin_update_loja ON public.lancamentos_financeiros
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY lanc_fin_delete_loja ON public.lancamentos_financeiros
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 15. tarefas
CREATE POLICY tarefas_select_loja ON public.tarefas
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY tarefas_insert_loja ON public.tarefas
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY tarefas_update_loja ON public.tarefas
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));
CREATE POLICY tarefas_delete_loja ON public.tarefas
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- ----------------------------------------------------------------------------
-- Privilégios explícitos (Data API / menor privilégio)
-- ----------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
-- Tabelas protegidas contra mutação direta indevida via Data API
REVOKE INSERT, UPDATE, DELETE ON public.perfis_usuario FROM authenticated;
GRANT UPDATE (nome, email, telefone, link, avatar_url) ON public.perfis_usuario TO authenticated;
REVOKE INSERT, DELETE ON public.lojas FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.codigos_unicos_documento FROM authenticated;
