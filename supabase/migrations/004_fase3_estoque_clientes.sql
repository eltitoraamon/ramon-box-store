-- ============================================================================
-- RAMON BOX STORE — Migration 004: Ajustes Fase 3 (M02 Estoque e M03 Clientes)
-- ============================================================================
-- Migration aditiva e não destrutiva:
--   • categorias: icone (DS-009), mostrar_atalho_inicial, mostrar_atalho_estoque (RF-004)
--   • entradas_estoque: valor_revenda opcional para cálculo de lucro estimado (RF-006)
--   • pedidos_cliente: pedidos pendentes/entregues na Ficha do Cliente (RF-010 / RF-011)
--   • RLS isolada por loja_id em pedidos_cliente (RNF-003)
-- ============================================================================

-- 1. categorias (RF-004)
ALTER TABLE public.categorias
  ADD COLUMN IF NOT EXISTS icone text NOT NULL DEFAULT 'package',
  ADD COLUMN IF NOT EXISTS mostrar_atalho_inicial boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mostrar_atalho_estoque boolean NOT NULL DEFAULT false;

-- 2. entradas_estoque (RF-006: valor de revenda para lucro estimado)
ALTER TABLE public.entradas_estoque
  ADD COLUMN IF NOT EXISTS valor_revenda numeric(12,2)
  CHECK (valor_revenda IS NULL OR valor_revenda >= 0);

-- 3. pedidos_cliente (RF-010 / RF-011: encomendas/pedidos pendentes do cliente)
CREATE TABLE IF NOT EXISTS public.pedidos_cliente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE RESTRICT,
  descricao text NOT NULL CHECK (btrim(descricao) <> ''),
  valor_estimado numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_estimado >= 0),
  data_pedido date NOT NULL DEFAULT CURRENT_DATE,
  data_previsao date,
  data_entrega date,
  status text NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'entregue', 'cancelado')),
  -- Nunca expor anotações internas no WhatsApp/comprovantes (RF-017)
  anotacoes_internas text,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'entregue' OR data_entrega IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_pedidos_cliente_loja_id
  ON public.pedidos_cliente (loja_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_cliente_cliente_id
  ON public.pedidos_cliente (cliente_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_cliente_pendentes
  ON public.pedidos_cliente (loja_id, status, data_previsao)
  WHERE status = 'pendente';

CREATE TRIGGER trg_pedidos_cliente_updated_at
  BEFORE UPDATE ON public.pedidos_cliente
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- RLS em pedidos_cliente (RNF-003)
ALTER TABLE public.pedidos_cliente ENABLE ROW LEVEL SECURITY;

CREATE POLICY pedidos_cliente_select_loja ON public.pedidos_cliente
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

CREATE POLICY pedidos_cliente_insert_loja ON public.pedidos_cliente
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));

CREATE POLICY pedidos_cliente_update_loja ON public.pedidos_cliente
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));

CREATE POLICY pedidos_cliente_delete_loja ON public.pedidos_cliente
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

REVOKE ALL ON public.pedidos_cliente FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pedidos_cliente TO authenticated;
