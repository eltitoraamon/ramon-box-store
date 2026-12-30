-- ============================================================================
-- RAMON BOX STORE — Migration 006: Melhorias v1.1 (Metas, Tarefas, OS Pagamento)
-- ============================================================================
-- Migration aditiva e nao destrutiva (sem DROP, TRUNCATE ou FLOAT/DOUBLE).
-- Dica para o SQL Editor web do Supabase: se aparecer "sql parser error" em
-- CREATE OR REPLACE FUNCTION, rode primeiro o BLOCO 1 e depois o BLOCO 2 separado.
-- ============================================================================

-- ============================================================================
-- BLOCO 1 — Tabelas, colunas, indices e RLS
-- ============================================================================

-- 1. Nova tabela: metas_mensais (aba Metas dentro de Financeiro)
CREATE TABLE IF NOT EXISTS public.metas_mensais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  competencia char(7) NOT NULL
    CHECK (competencia ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  valor_meta numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_meta >= 0),
  anotacoes_pessoais text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (loja_id, competencia)
);

CREATE INDEX IF NOT EXISTS idx_metas_mensais_loja_id
  ON public.metas_mensais (loja_id);
CREATE INDEX IF NOT EXISTS idx_metas_mensais_loja_competencia
  ON public.metas_mensais (loja_id, competencia DESC);

DROP TRIGGER IF EXISTS trg_metas_mensais_updated_at ON public.metas_mensais;
CREATE TRIGGER trg_metas_mensais_updated_at
  BEFORE UPDATE ON public.metas_mensais
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.metas_mensais ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.metas_mensais FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.metas_mensais TO authenticated;

CREATE POLICY metas_mensais_select ON public.metas_mensais
  FOR SELECT TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

CREATE POLICY metas_mensais_insert ON public.metas_mensais
  FOR INSERT TO authenticated
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));

CREATE POLICY metas_mensais_update ON public.metas_mensais
  FOR UPDATE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()))
  WITH CHECK (loja_id = (SELECT private.current_loja_id()));

CREATE POLICY metas_mensais_delete ON public.metas_mensais
  FOR DELETE TO authenticated
  USING (loja_id = (SELECT private.current_loja_id()));

-- 2. Pagamento e parcelas na entrega da Ordem de Servico (ordens_servico)
ALTER TABLE public.ordens_servico
  ADD COLUMN IF NOT EXISTS forma_pagamento text
    CHECK (forma_pagamento IS NULL OR forma_pagamento IN (
      'dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'dinheiro_prazo', 'misto'
    )),
  ADD COLUMN IF NOT EXISTS status_pagamento text
    CHECK (status_pagamento IS NULL OR status_pagamento IN (
      'pago', 'pendente', 'parcial'
    )),
  ADD COLUMN IF NOT EXISTS valor_pago numeric(12,2) NOT NULL DEFAULT 0.00
    CHECK (valor_pago >= 0),
  ADD COLUMN IF NOT EXISTS parcelas jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS pagamento_lancado_financeiro boolean NOT NULL DEFAULT false;

-- 3. Vinculos automaticos em tarefas (Meta, OS e Estoque Minimo sem duplicar)
ALTER TABLE public.tarefas
  ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'manual'
    CHECK (origem IN ('manual', 'meta', 'os', 'estoque_minimo')),
  ADD COLUMN IF NOT EXISTS meta_id uuid
    REFERENCES public.metas_mensais(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS os_id uuid
    REFERENCES public.ordens_servico(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS produto_id uuid
    REFERENCES public.produtos(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_tarefas_meta_id
  ON public.tarefas (meta_id) WHERE meta_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tarefas_os_id
  ON public.tarefas (os_id) WHERE os_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tarefas_produto_id
  ON public.tarefas (produto_id) WHERE produto_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tarefas_os_unica
  ON public.tarefas (loja_id, os_id)
  WHERE origem = 'os' AND os_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tarefas_produto_minimo_pendente
  ON public.tarefas (loja_id, produto_id)
  WHERE origem = 'estoque_minimo' AND produto_id IS NOT NULL AND status <> 'concluida';


-- ============================================================================
-- BLOCO 2 — RPC transacional idempotente: entregar_os_com_pagamento
-- (Selecione apenas este bloco e clique em Run se o editor web reclamar)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.entregar_os_com_pagamento(
  p_os_id uuid,
  p_forma_pagamento text,
  p_data_entrega date DEFAULT CURRENT_DATE,
  p_valor_pago numeric(12,2) DEFAULT NULL,
  p_parcelas jsonb DEFAULT '[]'::jsonb,
  p_cartao_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, private
AS $$
DECLARE
  v_loja_id uuid := (SELECT private.current_loja_id());
  v_os public.ordens_servico%ROWTYPE;
  v_data_fim_garantia date;
  v_parcelas jsonb := COALESCE(p_parcelas, '[]'::jsonb);
  v_parcela jsonb;
  v_idx integer := 0;
  v_total_parcelas integer := 0;
  v_valor_pago numeric(12,2) := 0.00;
  v_status_pagamento text := 'pago';
  v_ja_lancado boolean := false;
  v_lancamentos_criados integer := 0;
  v_p_valor numeric(12,2);
  v_p_venc date;
  v_p_pago boolean;
  v_p_data_pgto date;
BEGIN
  IF v_loja_id IS NULL THEN
    RAISE EXCEPTION 'Usuario sem loja ativa vinculada.';
  END IF;

  IF p_forma_pagamento NOT IN (
    'dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'dinheiro_prazo', 'misto'
  ) THEN
    RAISE EXCEPTION 'Forma de pagamento invalida: %', p_forma_pagamento;
  END IF;

  SELECT *
  INTO v_os
  FROM public.ordens_servico
  WHERE id = p_os_id AND loja_id = v_loja_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ordem de servico nao encontrada.';
  END IF;

  -- Garantia conta a partir da data de entrega
  IF v_os.possui_garantia = true AND v_os.dias_garantia > 0 THEN
    v_data_fim_garantia := p_data_entrega + v_os.dias_garantia;
  ELSE
    v_data_fim_garantia := NULL;
  END IF;

  -- Calcula valor_pago e status_pagamento
  IF p_forma_pagamento = 'dinheiro_prazo' THEN
    v_valor_pago := COALESCE(p_valor_pago, 0.00);
    IF v_valor_pago >= v_os.valor_total AND v_os.valor_total > 0 THEN
      v_status_pagamento := 'pago';
    ELSIF v_valor_pago > 0 THEN
      v_status_pagamento := 'parcial';
    ELSE
      v_status_pagamento := 'pendente';
    END IF;
  ELSE
    v_valor_pago := COALESCE(p_valor_pago, v_os.valor_total);
    IF v_valor_pago >= v_os.valor_total THEN
      v_status_pagamento := 'pago';
    ELSIF v_valor_pago > 0 THEN
      v_status_pagamento := 'parcial';
    ELSE
      v_status_pagamento := 'pendente';
    END IF;
  END IF;

  -- Verifica idempotencia antes de inserir no Financeiro
  v_ja_lancado := v_os.pagamento_lancado_financeiro OR EXISTS (
    SELECT 1
    FROM public.lancamentos_financeiros lf
    WHERE lf.loja_id = v_loja_id
      AND lf.ordem_servico_id = p_os_id
      AND lf.origem = 'servico'
      AND lf.tipo = 'receita'
      AND lf.status <> 'cancelado'
  );

  UPDATE public.ordens_servico
  SET
    status = 'entregue',
    data_entrega = p_data_entrega,
    data_fim_garantia = v_data_fim_garantia,
    forma_pagamento = p_forma_pagamento,
    status_pagamento = v_status_pagamento,
    valor_pago = v_valor_pago,
    parcelas = v_parcelas,
    pagamento_lancado_financeiro = true
  WHERE id = p_os_id AND loja_id = v_loja_id;

  IF NOT v_ja_lancado AND v_os.valor_total > 0 THEN
    IF p_forma_pagamento = 'dinheiro_prazo' AND jsonb_typeof(v_parcelas) = 'array' AND jsonb_array_length(v_parcelas) > 0 THEN
      v_total_parcelas := jsonb_array_length(v_parcelas);
      FOR v_parcela IN SELECT * FROM jsonb_array_elements(v_parcelas)
      LOOP
        v_idx := v_idx + 1;
        v_p_valor := COALESCE((v_parcela->>'valor')::numeric(12,2), 0.00);
        v_p_venc := COALESCE((v_parcela->>'data_vencimento')::date, p_data_entrega);
        v_p_pago := COALESCE((v_parcela->>'pago')::boolean, false);
        v_p_data_pgto := CASE WHEN v_p_pago THEN COALESCE((v_parcela->>'data_pagamento')::date, p_data_entrega) ELSE NULL END;

        IF v_p_valor > 0 THEN
          INSERT INTO public.lancamentos_financeiros (
            loja_id, tipo, origem, descricao, valor, status, forma_pagamento,
            data_competencia, data_vencimento, data_pagamento,
            cliente_id, cartao_id, ordem_servico_id, criado_por
          ) VALUES (
            v_loja_id, 'receita', 'servico',
            format('OS %s — Parcela %s/%s', v_os.codigo, v_idx, v_total_parcelas),
            v_p_valor,
            CASE WHEN v_p_pago THEN 'pago' ELSE 'pendente' END,
            p_forma_pagamento,
            p_data_entrega, v_p_venc, v_p_data_pgto,
            v_os.cliente_id, p_cartao_id, p_os_id, (SELECT auth.uid())
          );
          v_lancamentos_criados := v_lancamentos_criados + 1;
        END IF;
      END LOOP;
    ELSE
      INSERT INTO public.lancamentos_financeiros (
        loja_id, tipo, origem, descricao, valor, status, forma_pagamento,
        data_competencia, data_vencimento, data_pagamento,
        cliente_id, cartao_id, ordem_servico_id, criado_por
      ) VALUES (
        v_loja_id, 'receita', 'servico',
        format('OS %s — %s', v_os.codigo, v_os.equipamento),
        v_os.valor_total,
        CASE WHEN p_forma_pagamento = 'dinheiro_prazo' THEN 'pendente' ELSE 'pago' END,
        p_forma_pagamento,
        p_data_entrega,
        p_data_entrega,
        CASE WHEN p_forma_pagamento = 'dinheiro_prazo' THEN NULL ELSE p_data_entrega END,
        v_os.cliente_id, p_cartao_id, p_os_id, (SELECT auth.uid())
      );
      v_lancamentos_criados := 1;
    END IF;
  END IF;

  -- Atualiza ultima movimentacao do cliente
  UPDATE public.clientes
  SET ultima_movimentacao_em = GREATEST(COALESCE(ultima_movimentacao_em, p_data_entrega), p_data_entrega)
  WHERE id = v_os.cliente_id AND loja_id = v_loja_id;

  RETURN jsonb_build_object(
    'os_id', p_os_id,
    'codigo', v_os.codigo,
    'status', 'entregue',
    'data_entrega', p_data_entrega,
    'data_fim_garantia', v_data_fim_garantia,
    'status_pagamento', v_status_pagamento,
    'ja_lancado', v_ja_lancado,
    'lancamentos_criados', v_lancamentos_criados
  );
END;
$$;

REVOKE ALL ON FUNCTION public.entregar_os_com_pagamento(uuid, text, date, numeric, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entregar_os_com_pagamento(uuid, text, date, numeric, jsonb, uuid) TO authenticated;