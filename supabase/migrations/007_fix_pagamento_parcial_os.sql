-- ============================================================================
-- RAMON BOX STORE — Migration 007: Correção de pagamento parcial na entrega da OS
-- Garante que:
--   1) Em "dinheiro_prazo" com entrada paga, a entrada vira lançamento "pago"
--      (Entrada) e cada parcela vira lançamento próprio ("pendente" ou "pago").
--   2) Em "misto" (ou qualquer outra forma) com valor_pago < valor_total, cria
--      um lançamento "pago" (valor recebido) E um lançamento "pendente" com o
--      saldo restante (ex.: R$ 130 total / R$ 100 pago -> R$ 100 Entrada + R$ 30 A Receber).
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
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_loja_id uuid := public.current_loja_id();
  v_os record;
  v_max_dias integer := 0;
  v_data_fim_garantia date;
  v_parcelas jsonb := COALESCE(p_parcelas, '[]'::jsonb);
  v_parcela jsonb;
  v_idx integer := 0;
  v_total_parcelas integer := 0;
  v_valor_pago numeric(12,2) := 0.00;
  v_saldo_restante numeric(12,2) := 0.00;
  v_status_pagamento text := 'pago';
  v_ja_lancado boolean := false;
  v_lancamentos_criados integer := 0;
  v_p_valor numeric(12,2);
  v_p_venc date;
  v_p_pago boolean;
  v_p_data_pgto date;
  v_soma_parcelas_pagas numeric(12,2) := 0.00;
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

  -- Calcula maior garantia entre itens ativos da OS a partir da data de entrega
  SELECT COALESCE(MAX(dias_garantia), 0)
  INTO v_max_dias
  FROM public.os_servicos_itens
  WHERE ordem_servico_id = p_os_id
    AND loja_id = v_loja_id
    AND possui_garantia = true;

  IF v_max_dias > 0 THEN
    v_data_fim_garantia := p_data_entrega + v_max_dias;
  ELSE
    v_data_fim_garantia := NULL;
  END IF;

  -- Calcula valor_pago, saldo_restante e status_pagamento reais
  IF p_forma_pagamento = 'dinheiro_prazo' THEN
    v_valor_pago := LEAST(GREATEST(COALESCE(p_valor_pago, 0.00), 0.00), v_os.valor_total);

    -- Soma parcelas já marcadas como pagas para compor o status real
    IF jsonb_typeof(v_parcelas) = 'array' THEN
      SELECT COALESCE(SUM(COALESCE((elem->>'valor')::numeric(12,2), 0.00)), 0.00)
      INTO v_soma_parcelas_pagas
      FROM jsonb_array_elements(v_parcelas) elem
      WHERE COALESCE((elem->>'pago')::boolean, false) = true;
    END IF;

    IF (v_valor_pago + v_soma_parcelas_pagas) >= v_os.valor_total - 0.01 AND v_os.valor_total > 0 THEN
      v_status_pagamento := 'pago';
    ELSIF (v_valor_pago + v_soma_parcelas_pagas) > 0 THEN
      v_status_pagamento := 'parcial';
    ELSE
      v_status_pagamento := 'pendente';
    END IF;
  ELSE
    v_valor_pago := LEAST(GREATEST(COALESCE(p_valor_pago, v_os.valor_total), 0.00), v_os.valor_total);
    IF v_valor_pago >= v_os.valor_total - 0.01 THEN
      v_status_pagamento := 'pago';
    ELSIF v_valor_pago > 0 THEN
      v_status_pagamento := 'parcial';
    ELSE
      v_status_pagamento := 'pendente';
    END IF;
  END IF;

  v_saldo_restante := GREATEST(ROUND(v_os.valor_total - v_valor_pago, 2), 0.00);

  -- Verifica idempotencia antes de inserir no Financeiro
  v_ja_lancado := COALESCE(v_os.pagamento_lancado_financeiro, false) OR EXISTS (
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
    -- Caso 1: Dinheiro à prazo (com ou sem entrada paga + parcelas)
    IF p_forma_pagamento = 'dinheiro_prazo' THEN
      -- Lança a entrada paga imediatamente em Entradas
      IF v_valor_pago > 0 THEN
        INSERT INTO public.lancamentos_financeiros (
          loja_id, tipo, origem, descricao, valor, status, forma_pagamento,
          data_competencia, data_vencimento, data_pagamento,
          cliente_id, cartao_id, ordem_servico_id, criado_por
        ) VALUES (
          v_loja_id, 'receita', 'servico',
          format('OS %s — Entrada paga', v_os.codigo),
          v_valor_pago,
          'pago',
          p_forma_pagamento,
          p_data_entrega, p_data_entrega, p_data_entrega,
          v_os.cliente_id, p_cartao_id, p_os_id, (SELECT auth.uid())
        );
        v_lancamentos_criados := v_lancamentos_criados + 1;
      END IF;

      -- Lança cada parcela do saldo restante
      IF jsonb_typeof(v_parcelas) = 'array' AND jsonb_array_length(v_parcelas) > 0 THEN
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
      ELSIF v_saldo_restante > 0 THEN
        -- Sem array de parcelas informado, cria saldo restante pendente
        INSERT INTO public.lancamentos_financeiros (
          loja_id, tipo, origem, descricao, valor, status, forma_pagamento,
          data_competencia, data_vencimento, data_pagamento,
          cliente_id, cartao_id, ordem_servico_id, criado_por
        ) VALUES (
          v_loja_id, 'receita', 'servico',
          format('OS %s — Saldo restante', v_os.codigo),
          v_saldo_restante,
          'pendente',
          p_forma_pagamento,
          p_data_entrega, p_data_entrega, NULL,
          v_os.cliente_id, p_cartao_id, p_os_id, (SELECT auth.uid())
        );
        v_lancamentos_criados := v_lancamentos_criados + 1;
      END IF;

    -- Caso 2: Pagamento parcial em qualquer outra forma (ex.: misto — pagou R$ 100 de R$ 130)
    ELSIF v_saldo_restante > 0.01 THEN
      IF v_valor_pago > 0 THEN
        INSERT INTO public.lancamentos_financeiros (
          loja_id, tipo, origem, descricao, valor, status, forma_pagamento,
          data_competencia, data_vencimento, data_pagamento,
          cliente_id, cartao_id, ordem_servico_id, criado_por
        ) VALUES (
          v_loja_id, 'receita', 'servico',
          format('OS %s — Entrada paga', v_os.codigo),
          v_valor_pago,
          'pago',
          p_forma_pagamento,
          p_data_entrega, p_data_entrega, p_data_entrega,
          v_os.cliente_id, p_cartao_id, p_os_id, (SELECT auth.uid())
        );
        v_lancamentos_criados := v_lancamentos_criados + 1;
      END IF;

      INSERT INTO public.lancamentos_financeiros (
        loja_id, tipo, origem, descricao, valor, status, forma_pagamento,
        data_competencia, data_vencimento, data_pagamento,
        cliente_id, cartao_id, ordem_servico_id, criado_por
      ) VALUES (
        v_loja_id, 'receita', 'servico',
        format('OS %s — Saldo restante', v_os.codigo),
        v_saldo_restante,
        'pendente',
        p_forma_pagamento,
        p_data_entrega, p_data_entrega, NULL,
        v_os.cliente_id, p_cartao_id, p_os_id, (SELECT auth.uid())
      );
      v_lancamentos_criados := v_lancamentos_criados + 1;

    -- Caso 3: Pagamento integral
    ELSE
      INSERT INTO public.lancamentos_financeiros (
        loja_id, tipo, origem, descricao, valor, status, forma_pagamento,
        data_competencia, data_vencimento, data_pagamento,
        cliente_id, cartao_id, ordem_servico_id, criado_por
      ) VALUES (
        v_loja_id, 'receita', 'servico',
        format('OS %s — %s', v_os.codigo, v_os.equipamento),
        v_os.valor_total,
        'pago',
        p_forma_pagamento,
        p_data_entrega, p_data_entrega, p_data_entrega,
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
    'status_pagamento', v_status_pagamento,
    'valor_pago', v_valor_pago,
    'saldo_restante', v_saldo_restante,
    'ja_lancado', v_ja_lancado,
    'lancamentos_criados', v_lancamentos_criados
  );
END;
$$;