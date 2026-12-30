-- ============================================================================
-- RAMON BOX STORE — Migration 003: RPCs Transacionais ACID
-- ============================================================================
-- Operações multi-tabela atômicas:
--   • private.reservar_codigo_unico_documento (DD+L+D+MM+L+D+L+AA+L — RN-011/018)
--   • public.reservar_codigo_servico (atalho para abertura de OS — RN-018)
--   • public.registrar_venda / editar_venda / excluir_venda (RN-010..RN-015)
--   • public.registrar_entrada_estoque / editar_entrada_estoque / excluir_entrada_estoque (RN-004/005)
--   • public.lancar_custo_peca_os (idempotente 1 clique — RN-020)
--   • public.arquivar_clientes_inativos (3 anos sem mov. e sem pendências — RN-006)
--   • public.excluir_cliente_seguro (bloqueia < 5 anos / pendências; anonimiza — RN-008)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Gerador interno de ID global de 12 caracteres (RN-011 / RN-018)
-- Formato: DD + L + D + MM + L + D + L + AA + L
--   DD = dia (2 dígitos), MM = mês (2 dígitos), AA = ano (2 dígitos)
--   L  ∈ RAMONBOXSTORE (conjunto único: 'RAMONBXSTE')
--   D  ∈ 0..9
-- Roda em SECURITY DEFINER (schema privado) apenas para garantir unicidade
-- global entre todas as lojas sem expor códigos de outros tenants.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.reservar_codigo_unico_documento(
  p_loja_id uuid,
  p_tipo_documento text,
  p_documento_id uuid,
  p_data date DEFAULT CURRENT_DATE
)
RETURNS char(12)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_user_loja_id uuid;
  v_letras constant text := 'RAMONBXSTE';
  v_len_letras constant integer := 10;
  v_dd text;
  v_mm text;
  v_aa text;
  v_codigo text;
  v_tentativa integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  SELECT p.loja_id
    INTO v_user_loja_id
  FROM public.perfis_usuario p
  WHERE p.id = v_uid
    AND p.ativo = true
  LIMIT 1;

  IF v_user_loja_id IS NULL OR v_user_loja_id <> p_loja_id THEN
    RAISE EXCEPTION 'Acesso negado para reservar código nesta loja.' USING ERRCODE = '42501';
  END IF;

  IF p_tipo_documento NOT IN ('venda', 'servico') THEN
    RAISE EXCEPTION 'Tipo de documento inválido: %.', p_tipo_documento USING ERRCODE = '22023';
  END IF;

  IF p_documento_id IS NULL THEN
    RAISE EXCEPTION 'documento_id é obrigatório.' USING ERRCODE = '22023';
  END IF;

  v_dd := pg_catalog.to_char(COALESCE(p_data, CURRENT_DATE), 'DD');
  v_mm := pg_catalog.to_char(COALESCE(p_data, CURRENT_DATE), 'MM');
  v_aa := pg_catalog.to_char(COALESCE(p_data, CURRENT_DATE), 'YY');

  LOOP
    v_tentativa := v_tentativa + 1;
    IF v_tentativa > 50 THEN
      RAISE EXCEPTION 'Não foi possível gerar um código único de 12 caracteres após 50 tentativas.';
    END IF;

    v_codigo :=
      v_dd
      || pg_catalog.substr(v_letras, 1 + pg_catalog.floor(pg_catalog.random() * v_len_letras)::integer, 1)
      || pg_catalog.floor(pg_catalog.random() * 10)::integer::text
      || v_mm
      || pg_catalog.substr(v_letras, 1 + pg_catalog.floor(pg_catalog.random() * v_len_letras)::integer, 1)
      || pg_catalog.floor(pg_catalog.random() * 10)::integer::text
      || pg_catalog.substr(v_letras, 1 + pg_catalog.floor(pg_catalog.random() * v_len_letras)::integer, 1)
      || v_aa
      || pg_catalog.substr(v_letras, 1 + pg_catalog.floor(pg_catalog.random() * v_len_letras)::integer, 1);

    BEGIN
      INSERT INTO public.codigos_unicos_documento (codigo, loja_id, tipo_documento, documento_id)
      VALUES (v_codigo::char(12), p_loja_id, p_tipo_documento, p_documento_id);

      RETURN v_codigo::char(12);
    EXCEPTION
      WHEN unique_violation THEN
        -- Tenta novamente com nova combinação aleatória
        CONTINUE;
    END;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.reservar_codigo_unico_documento(uuid, text, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.reservar_codigo_unico_documento(uuid, text, uuid, date) TO authenticated;

-- Helper público para reservar código de OS (M07 — RN-018)
CREATE OR REPLACE FUNCTION public.reservar_codigo_servico(
  p_os_id uuid,
  p_data_entrada date DEFAULT CURRENT_DATE
)
RETURNS char(12)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_loja_id uuid := private.current_loja_id();
BEGIN
  IF v_loja_id IS NULL THEN
    RAISE EXCEPTION 'Perfil de usuário não encontrado ou inativo.' USING ERRCODE = '42501';
  END IF;

  RETURN private.reservar_codigo_unico_documento(v_loja_id, 'servico', p_os_id, p_data_entrada);
END;
$$;

REVOKE ALL ON FUNCTION public.reservar_codigo_servico(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reservar_codigo_servico(uuid, date) TO authenticated;

-- ----------------------------------------------------------------------------
-- VENDAS: registrar_venda (RN-010..RN-015)
-- p_itens: jsonb array de:
--   { "produto_id": uuid, "quantidade": int, "preco_unitario": numeric?, "desconto_item": numeric? }
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_venda(
  p_itens jsonb,
  p_cliente_id uuid DEFAULT NULL,
  p_forma_pagamento text DEFAULT 'dinheiro',
  p_data_venda date DEFAULT CURRENT_DATE,
  p_desconto numeric DEFAULT 0.00,
  p_data_vencimento date DEFAULT NULL,
  p_data_pagamento date DEFAULT NULL,
  p_confirmar_estoque_insuficiente boolean DEFAULT false,
  p_observacoes_cliente text DEFAULT NULL,
  p_anotacoes_internas text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_loja_id uuid := private.current_loja_id();
  v_venda_id uuid := gen_random_uuid();
  v_codigo char(12);
  v_data_venda date := COALESCE(p_data_venda, CURRENT_DATE);
  v_desconto numeric(12,2) := GREATEST(COALESCE(p_desconto, 0.00)::numeric(12,2), 0.00);
  v_subtotal numeric(12,2) := 0.00;
  v_valor_total numeric(12,2) := 0.00;
  v_status_pagamento text;
  v_data_pagamento date;
  v_venda_insuficiente boolean := false;
  v_item record;
  v_produto public.produtos%ROWTYPE;
  v_preco_unit numeric(12,2);
  v_desc_item numeric(12,2);
  v_total_item numeric(12,2);
  v_item_insuficiente boolean;
  v_data_fim_garantia date;
  v_novo_estoque integer;
BEGIN
  IF v_uid IS NULL OR v_loja_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado ou sem loja vinculada.' USING ERRCODE = '42501';
  END IF;

  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'A venda deve conter ao menos um item.' USING ERRCODE = '22023';
  END IF;

  IF p_forma_pagamento NOT IN ('dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'dinheiro_prazo', 'misto') THEN
    RAISE EXCEPTION 'Forma de pagamento inválida: %.', p_forma_pagamento USING ERRCODE = '22023';
  END IF;

  -- RN-013: dinheiro a prazo exige cliente identificado
  IF p_forma_pagamento = 'dinheiro_prazo' AND p_cliente_id IS NULL THEN
    RAISE EXCEPTION 'Vendas em dinheiro a prazo exigem um cliente vinculado (RN-013).' USING ERRCODE = '22023';
  END IF;

  IF p_cliente_id IS NOT NULL THEN
    PERFORM 1
    FROM public.clientes c
    WHERE c.id = p_cliente_id
      AND c.loja_id = v_loja_id
      AND c.anonimizado = false;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cliente inválido ou não pertence à loja.' USING ERRCODE = '23503';
    END IF;
  END IF;

  -- RN-011: reserva ID global de 12 caracteres na mesma transação
  v_codigo := private.reservar_codigo_unico_documento(v_loja_id, 'venda', v_venda_id, v_data_venda);

  IF p_forma_pagamento = 'dinheiro_prazo' THEN
    v_status_pagamento := 'pendente';
    v_data_pagamento := NULL;
  ELSE
    v_status_pagamento := 'pago';
    v_data_pagamento := COALESCE(p_data_pagamento, v_data_venda);
  END IF;

  -- Insere cabeçalho inicialmente com totais zerados (atualizado após processar itens)
  INSERT INTO public.vendas (
    id, loja_id, codigo, cliente_id, data_venda, forma_pagamento, status,
    subtotal, desconto, valor_total, status_pagamento, data_vencimento, data_pagamento,
    possui_estoque_insuficiente, observacoes_cliente, anotacoes_internas, criado_por
  ) VALUES (
    v_venda_id, v_loja_id, v_codigo, p_cliente_id, v_data_venda, p_forma_pagamento, 'concluida',
    0.00, v_desconto, 0.00, v_status_pagamento, p_data_vencimento, v_data_pagamento,
    false, p_observacoes_cliente, p_anotacoes_internas, v_uid
  );

  -- Processa itens ordenados por produto_id para evitar deadlock
  FOR v_item IN
    SELECT
      (elem->>'produto_id')::uuid AS produto_id,
      (elem->>'quantidade')::integer AS quantidade,
      NULLIF(elem->>'preco_unitario', '')::numeric(12,2) AS preco_unitario,
      GREATEST(COALESCE(NULLIF(elem->>'desconto_item', '')::numeric(12,2), 0.00), 0.00) AS desconto_item
    FROM jsonb_array_elements(p_itens) AS elem
    ORDER BY (elem->>'produto_id')::uuid
  LOOP
    IF v_item.produto_id IS NULL OR v_item.quantidade IS NULL OR v_item.quantidade <= 0 THEN
      RAISE EXCEPTION 'Item de venda inválido: produto_id e quantidade > 0 são obrigatórios.' USING ERRCODE = '22023';
    END IF;

    SELECT *
      INTO v_produto
    FROM public.produtos p
    WHERE p.id = v_item.produto_id
      AND p.loja_id = v_loja_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produto % não encontrado na loja.', v_item.produto_id USING ERRCODE = '23503';
    END IF;

    -- RN-014: alerta/bloqueio de estoque insuficiente
    v_item_insuficiente := (v_produto.estoque_atual < v_item.quantidade);
    IF v_item_insuficiente AND NOT COALESCE(p_confirmar_estoque_insuficiente, false) THEN
      RAISE EXCEPTION 'Estoque insuficiente para o produto "%". Disponível: %, solicitado: % (RN-014).',
        v_produto.nome, v_produto.estoque_atual, v_item.quantidade
        USING ERRCODE = 'P0001';
    END IF;

    IF v_item_insuficiente THEN
      v_venda_insuficiente := true;
    END IF;

    v_preco_unit := COALESCE(v_item.preco_unitario, v_produto.preco_venda);
    IF v_preco_unit < 0 THEN
      RAISE EXCEPTION 'Preço unitário não pode ser negativo.' USING ERRCODE = '22023';
    END IF;

    v_desc_item := v_item.desconto_item;
    v_total_item := GREATEST(ROUND((v_item.quantidade * v_preco_unit) - v_desc_item, 2), 0.00);
    v_subtotal := v_subtotal + v_total_item;

    -- RN-010: garantia congelada no ato da venda
    IF v_produto.possui_garantia AND v_produto.dias_garantia > 0 THEN
      v_data_fim_garantia := v_data_venda + v_produto.dias_garantia;
    ELSE
      v_data_fim_garantia := NULL;
    END IF;

    INSERT INTO public.venda_itens (
      loja_id, venda_id, produto_id, descricao_produto, quantidade,
      preco_unitario, custo_unitario_congelado, desconto_item, valor_total,
      possui_garantia_congelada, dias_garantia_congelados, data_fim_garantia,
      estoque_insuficiente
    ) VALUES (
      v_loja_id, v_venda_id, v_produto.id, v_produto.nome, v_item.quantidade,
      v_preco_unit, v_produto.custo_medio, v_desc_item, v_total_item,
      v_produto.possui_garantia, v_produto.dias_garantia, v_data_fim_garantia,
      v_item_insuficiente
    );

    v_novo_estoque := v_produto.estoque_atual - v_item.quantidade;
    UPDATE public.produtos
       SET estoque_atual = v_novo_estoque,
           pendente_acerto_entrada = CASE WHEN v_item_insuficiente OR v_novo_estoque < 0 THEN true ELSE pendente_acerto_entrada END
     WHERE id = v_produto.id;
  END LOOP;

  v_valor_total := GREATEST(ROUND(v_subtotal - v_desconto, 2), 0.00);

  UPDATE public.vendas
     SET subtotal = v_subtotal,
         valor_total = v_valor_total,
         possui_estoque_insuficiente = v_venda_insuficiente
   WHERE id = v_venda_id;

  -- Sincronização com Financeiro (RN-015 / RN-016)
  INSERT INTO public.lancamentos_financeiros (
    loja_id, tipo, origem, descricao, valor, status, forma_pagamento,
    data_competencia, data_vencimento, data_pagamento,
    cliente_id, venda_id, criado_por
  ) VALUES (
    v_loja_id, 'receita', 'venda', 'Venda ' || v_codigo, v_valor_total,
    v_status_pagamento, p_forma_pagamento,
    v_data_venda, COALESCE(p_data_vencimento, v_data_venda), v_data_pagamento,
    p_cliente_id, v_venda_id, v_uid
  );

  IF p_cliente_id IS NOT NULL THEN
    UPDATE public.clientes
       SET ultima_movimentacao_em = GREATEST(COALESCE(ultima_movimentacao_em, v_data_venda), v_data_venda),
           arquivado = false,
           arquivado_em = NULL
     WHERE id = p_cliente_id
       AND loja_id = v_loja_id;
  END IF;

  RETURN jsonb_build_object(
    'venda_id', v_venda_id,
    'codigo', v_codigo,
    'subtotal', v_subtotal,
    'desconto', v_desconto,
    'valor_total', v_valor_total,
    'status_pagamento', v_status_pagamento,
    'possui_estoque_insuficiente', v_venda_insuficiente
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_venda(jsonb, uuid, text, date, numeric, date, date, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_venda(jsonb, uuid, text, date, numeric, date, date, boolean, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- VENDAS: editar_venda (estorno de itens antigos + reaplicação + sync financeiro)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.editar_venda(
  p_venda_id uuid,
  p_itens jsonb,
  p_cliente_id uuid DEFAULT NULL,
  p_forma_pagamento text DEFAULT 'dinheiro',
  p_data_venda date DEFAULT NULL,
  p_desconto numeric DEFAULT 0.00,
  p_data_vencimento date DEFAULT NULL,
  p_data_pagamento date DEFAULT NULL,
  p_confirmar_estoque_insuficiente boolean DEFAULT false,
  p_observacoes_cliente text DEFAULT NULL,
  p_anotacoes_internas text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_loja_id uuid := private.current_loja_id();
  v_venda public.vendas%ROWTYPE;
  v_data_venda date;
  v_desconto numeric(12,2) := GREATEST(COALESCE(p_desconto, 0.00)::numeric(12,2), 0.00);
  v_subtotal numeric(12,2) := 0.00;
  v_valor_total numeric(12,2) := 0.00;
  v_status_pagamento text;
  v_data_pagamento date;
  v_venda_insuficiente boolean := false;
  v_old_item record;
  v_item record;
  v_produto public.produtos%ROWTYPE;
  v_preco_unit numeric(12,2);
  v_desc_item numeric(12,2);
  v_total_item numeric(12,2);
  v_item_insuficiente boolean;
  v_data_fim_garantia date;
  v_novo_estoque integer;
BEGIN
  IF v_uid IS NULL OR v_loja_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado ou sem loja vinculada.' USING ERRCODE = '42501';
  END IF;

  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'A venda deve conter ao menos um item.' USING ERRCODE = '22023';
  END IF;

  IF p_forma_pagamento NOT IN ('dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'dinheiro_prazo', 'misto') THEN
    RAISE EXCEPTION 'Forma de pagamento inválida: %.', p_forma_pagamento USING ERRCODE = '22023';
  END IF;

  IF p_forma_pagamento = 'dinheiro_prazo' AND p_cliente_id IS NULL THEN
    RAISE EXCEPTION 'Vendas em dinheiro a prazo exigem um cliente vinculado (RN-013).' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_venda
  FROM public.vendas v
  WHERE v.id = p_venda_id
    AND v.loja_id = v_loja_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venda não encontrada nesta loja.' USING ERRCODE = 'P0002';
  END IF;

  v_data_venda := COALESCE(p_data_venda, v_venda.data_venda);

  IF p_cliente_id IS NOT NULL THEN
    PERFORM 1
    FROM public.clientes c
    WHERE c.id = p_cliente_id
      AND c.loja_id = v_loja_id
      AND c.anonimizado = false;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cliente inválido ou não pertence à loja.' USING ERRCODE = '23503';
    END IF;
  END IF;

  -- 1. Estorna estoque dos itens anteriores (em ordem determinística)
  FOR v_old_item IN
    SELECT vi.produto_id, SUM(vi.quantidade)::integer AS qtd_total
    FROM public.venda_itens vi
    WHERE vi.venda_id = p_venda_id
      AND vi.loja_id = v_loja_id
    GROUP BY vi.produto_id
    ORDER BY vi.produto_id
  LOOP
    UPDATE public.produtos
       SET estoque_atual = estoque_atual + v_old_item.qtd_total,
           pendente_acerto_entrada = CASE WHEN estoque_atual + v_old_item.qtd_total >= 0 THEN false ELSE pendente_acerto_entrada END
     WHERE id = v_old_item.produto_id
       AND loja_id = v_loja_id;
  END LOOP;

  DELETE FROM public.venda_itens
   WHERE venda_id = p_venda_id
     AND loja_id = v_loja_id;

  -- 2. Reaplica novos itens
  FOR v_item IN
    SELECT
      (elem->>'produto_id')::uuid AS produto_id,
      (elem->>'quantidade')::integer AS quantidade,
      NULLIF(elem->>'preco_unitario', '')::numeric(12,2) AS preco_unitario,
      GREATEST(COALESCE(NULLIF(elem->>'desconto_item', '')::numeric(12,2), 0.00), 0.00) AS desconto_item
    FROM jsonb_array_elements(p_itens) AS elem
    ORDER BY (elem->>'produto_id')::uuid
  LOOP
    IF v_item.produto_id IS NULL OR v_item.quantidade IS NULL OR v_item.quantidade <= 0 THEN
      RAISE EXCEPTION 'Item de venda inválido: produto_id e quantidade > 0 são obrigatórios.' USING ERRCODE = '22023';
    END IF;

    SELECT *
      INTO v_produto
    FROM public.produtos p
    WHERE p.id = v_item.produto_id
      AND p.loja_id = v_loja_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produto % não encontrado na loja.', v_item.produto_id USING ERRCODE = '23503';
    END IF;

    v_item_insuficiente := (v_produto.estoque_atual < v_item.quantidade);
    IF v_item_insuficiente AND NOT COALESCE(p_confirmar_estoque_insuficiente, false) THEN
      RAISE EXCEPTION 'Estoque insuficiente para o produto "%". Disponível: %, solicitado: % (RN-014).',
        v_produto.nome, v_produto.estoque_atual, v_item.quantidade
        USING ERRCODE = 'P0001';
    END IF;

    IF v_item_insuficiente THEN
      v_venda_insuficiente := true;
    END IF;

    v_preco_unit := COALESCE(v_item.preco_unitario, v_produto.preco_venda);
    v_desc_item := v_item.desconto_item;
    v_total_item := GREATEST(ROUND((v_item.quantidade * v_preco_unit) - v_desc_item, 2), 0.00);
    v_subtotal := v_subtotal + v_total_item;

    IF v_produto.possui_garantia AND v_produto.dias_garantia > 0 THEN
      v_data_fim_garantia := v_data_venda + v_produto.dias_garantia;
    ELSE
      v_data_fim_garantia := NULL;
    END IF;

    INSERT INTO public.venda_itens (
      loja_id, venda_id, produto_id, descricao_produto, quantidade,
      preco_unitario, custo_unitario_congelado, desconto_item, valor_total,
      possui_garantia_congelada, dias_garantia_congelados, data_fim_garantia,
      estoque_insuficiente
    ) VALUES (
      v_loja_id, p_venda_id, v_produto.id, v_produto.nome, v_item.quantidade,
      v_preco_unit, v_produto.custo_medio, v_desc_item, v_total_item,
      v_produto.possui_garantia, v_produto.dias_garantia, v_data_fim_garantia,
      v_item_insuficiente
    );

    v_novo_estoque := v_produto.estoque_atual - v_item.quantidade;
    UPDATE public.produtos
       SET estoque_atual = v_novo_estoque,
           pendente_acerto_entrada = CASE WHEN v_item_insuficiente OR v_novo_estoque < 0 THEN true ELSE pendente_acerto_entrada END
     WHERE id = v_produto.id;
  END LOOP;

  v_valor_total := GREATEST(ROUND(v_subtotal - v_desconto, 2), 0.00);

  IF p_forma_pagamento = 'dinheiro_prazo' THEN
    v_status_pagamento := 'pendente';
    v_data_pagamento := NULL;
  ELSE
    v_status_pagamento := 'pago';
    v_data_pagamento := COALESCE(p_data_pagamento, v_venda.data_pagamento, v_data_venda);
  END IF;

  UPDATE public.vendas
     SET cliente_id = p_cliente_id,
         data_venda = v_data_venda,
         forma_pagamento = p_forma_pagamento,
         subtotal = v_subtotal,
         desconto = v_desconto,
         valor_total = v_valor_total,
         status_pagamento = v_status_pagamento,
         data_vencimento = p_data_vencimento,
         data_pagamento = v_data_pagamento,
         possui_estoque_insuficiente = v_venda_insuficiente,
         observacoes_cliente = p_observacoes_cliente,
         anotacoes_internas = p_anotacoes_internas
   WHERE id = p_venda_id;

  -- Sincroniza lançamento financeiro vinculado à venda (RN-015)
  UPDATE public.lancamentos_financeiros
     SET valor = v_valor_total,
         status = v_status_pagamento,
         forma_pagamento = p_forma_pagamento,
         data_competencia = v_data_venda,
         data_vencimento = COALESCE(p_data_vencimento, v_data_venda),
         data_pagamento = v_data_pagamento,
         cliente_id = p_cliente_id
   WHERE venda_id = p_venda_id
     AND origem = 'venda'
     AND loja_id = v_loja_id;

  IF NOT FOUND THEN
    INSERT INTO public.lancamentos_financeiros (
      loja_id, tipo, origem, descricao, valor, status, forma_pagamento,
      data_competencia, data_vencimento, data_pagamento,
      cliente_id, venda_id, criado_por
    ) VALUES (
      v_loja_id, 'receita', 'venda', 'Venda ' || v_venda.codigo, v_valor_total,
      v_status_pagamento, p_forma_pagamento,
      v_data_venda, COALESCE(p_data_vencimento, v_data_venda), v_data_pagamento,
      p_cliente_id, p_venda_id, v_uid
    );
  END IF;

  IF p_cliente_id IS NOT NULL THEN
    UPDATE public.clientes
       SET ultima_movimentacao_em = GREATEST(COALESCE(ultima_movimentacao_em, v_data_venda), v_data_venda)
     WHERE id = p_cliente_id
       AND loja_id = v_loja_id;
  END IF;

  RETURN jsonb_build_object(
    'venda_id', p_venda_id,
    'codigo', v_venda.codigo,
    'subtotal', v_subtotal,
    'desconto', v_desconto,
    'valor_total', v_valor_total,
    'status_pagamento', v_status_pagamento,
    'possui_estoque_insuficiente', v_venda_insuficiente
  );
END;
$$;

REVOKE ALL ON FUNCTION public.editar_venda(uuid, jsonb, uuid, text, date, numeric, date, date, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.editar_venda(uuid, jsonb, uuid, text, date, numeric, date, date, boolean, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- VENDAS: excluir_venda (estorno de estoque e financeiro; código permanece reservado)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.excluir_venda(p_venda_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_loja_id uuid := private.current_loja_id();
  v_venda public.vendas%ROWTYPE;
  v_item record;
BEGIN
  IF v_loja_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado ou sem loja vinculada.' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_venda
  FROM public.vendas v
  WHERE v.id = p_venda_id
    AND v.loja_id = v_loja_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venda não encontrada nesta loja.' USING ERRCODE = 'P0002';
  END IF;

  -- Estorna estoque de cada produto vendido
  FOR v_item IN
    SELECT vi.produto_id, SUM(vi.quantidade)::integer AS qtd_total
    FROM public.venda_itens vi
    WHERE vi.venda_id = p_venda_id
      AND vi.loja_id = v_loja_id
    GROUP BY vi.produto_id
    ORDER BY vi.produto_id
  LOOP
    UPDATE public.produtos
       SET estoque_atual = estoque_atual + v_item.qtd_total,
           pendente_acerto_entrada = CASE WHEN estoque_atual + v_item.qtd_total >= 0 THEN false ELSE pendente_acerto_entrada END
     WHERE id = v_item.produto_id
       AND loja_id = v_loja_id;
  END LOOP;

  -- Estorna lançamentos financeiros vinculados
  DELETE FROM public.lancamentos_financeiros
   WHERE venda_id = p_venda_id
     AND loja_id = v_loja_id;

  -- Remove a venda (venda_itens cai por ON DELETE CASCADE; codigo permanece em codigos_unicos_documento)
  DELETE FROM public.vendas
   WHERE id = p_venda_id
     AND loja_id = v_loja_id;

  RETURN jsonb_build_object(
    'venda_id', p_venda_id,
    'codigo', v_venda.codigo,
    'excluida', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.excluir_venda(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_venda(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- ESTOQUE: registrar_entrada_estoque (custo médio ponderado RN-005 + sync financeiro RN-004)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_entrada_estoque(
  p_produto_id uuid,
  p_quantidade integer,
  p_custo_unitario numeric,
  p_data_entrada date DEFAULT CURRENT_DATE,
  p_fornecedor_id uuid DEFAULT NULL,
  p_cartao_id uuid DEFAULT NULL,
  p_forma_pagamento text DEFAULT 'dinheiro',
  p_status_pagamento text DEFAULT 'pago',
  p_data_vencimento date DEFAULT NULL,
  p_data_pagamento date DEFAULT NULL,
  p_nota_fiscal text DEFAULT NULL,
  p_observacoes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_loja_id uuid := private.current_loja_id();
  v_produto public.produtos%ROWTYPE;
  v_entrada_id uuid;
  v_data_entrada date := COALESCE(p_data_entrada, CURRENT_DATE);
  v_custo_unit numeric(12,2) := ROUND(COALESCE(p_custo_unitario, 0)::numeric, 2);
  v_valor_total numeric(12,2);
  v_status_pgto text := COALESCE(p_status_pagamento, 'pago');
  v_data_pgto date;
  v_novo_estoque integer;
  v_novo_custo_medio numeric(12,2);
BEGIN
  IF v_uid IS NULL OR v_loja_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado ou sem loja vinculada.' USING ERRCODE = '42501';
  END IF;

  IF p_quantidade IS NULL OR p_quantidade <= 0 THEN
    RAISE EXCEPTION 'Quantidade da entrada deve ser maior que zero.' USING ERRCODE = '22023';
  END IF;

  IF v_custo_unit < 0 THEN
    RAISE EXCEPTION 'Custo unitário não pode ser negativo.' USING ERRCODE = '22023';
  END IF;

  IF v_status_pgto NOT IN ('pago', 'pendente') THEN
    RAISE EXCEPTION 'Status de pagamento inválido: %.', v_status_pgto USING ERRCODE = '22023';
  END IF;

  IF p_fornecedor_id IS NOT NULL THEN
    PERFORM 1 FROM public.fornecedores WHERE id = p_fornecedor_id AND loja_id = v_loja_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Fornecedor inválido ou não pertence à loja.' USING ERRCODE = '23503';
    END IF;
  END IF;

  IF p_cartao_id IS NOT NULL THEN
    PERFORM 1 FROM public.cartoes WHERE id = p_cartao_id AND loja_id = v_loja_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cartão inválido ou não pertence à loja.' USING ERRCODE = '23503';
    END IF;
  END IF;

  SELECT *
    INTO v_produto
  FROM public.produtos p
  WHERE p.id = p_produto_id
    AND p.loja_id = v_loja_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto não encontrado nesta loja.' USING ERRCODE = 'P0002';
  END IF;

  v_valor_total := ROUND((p_quantidade * v_custo_unit)::numeric, 2);
  v_data_pgto := CASE WHEN v_status_pgto = 'pago' THEN COALESCE(p_data_pagamento, v_data_entrada) ELSE NULL END;

  INSERT INTO public.entradas_estoque (
    loja_id, produto_id, fornecedor_id, cartao_id, quantidade, custo_unitario,
    valor_total, data_entrada, forma_pagamento, status_pagamento,
    data_vencimento, data_pagamento, nota_fiscal, observacoes, criado_por
  ) VALUES (
    v_loja_id, p_produto_id, p_fornecedor_id, p_cartao_id, p_quantidade, v_custo_unit,
    v_valor_total, v_data_entrada, p_forma_pagamento, v_status_pgto,
    p_data_vencimento, v_data_pgto, p_nota_fiscal, p_observacoes, v_uid
  )
  RETURNING id INTO v_entrada_id;

  -- RN-005: custo médio ponderado
  v_novo_estoque := v_produto.estoque_atual + p_quantidade;
  IF v_produto.estoque_atual <= 0 THEN
    v_novo_custo_medio := v_custo_unit;
  ELSE
    v_novo_custo_medio := ROUND(
      ((v_produto.estoque_atual * v_produto.custo_medio) + (p_quantidade * v_custo_unit))
      / v_novo_estoque,
      2
    );
  END IF;

  UPDATE public.produtos
     SET estoque_atual = v_novo_estoque,
         custo_medio = v_novo_custo_medio,
         pendente_acerto_entrada = CASE WHEN v_novo_estoque >= 0 THEN false ELSE pendente_acerto_entrada END
   WHERE id = v_produto.id;

  -- RN-004: sincronização com contas a pagar / despesas
  INSERT INTO public.lancamentos_financeiros (
    loja_id, tipo, origem, descricao, valor, status, forma_pagamento,
    data_competencia, data_vencimento, data_pagamento,
    fornecedor_id, cartao_id, entrada_estoque_id, criado_por
  ) VALUES (
    v_loja_id, 'despesa', 'entrada_estoque',
    'Entrada estoque: ' || v_produto.nome || ' (' || p_quantidade || ' un.)',
    v_valor_total, v_status_pgto, p_forma_pagamento,
    v_data_entrada, COALESCE(p_data_vencimento, v_data_entrada), v_data_pgto,
    p_fornecedor_id, p_cartao_id, v_entrada_id, v_uid
  );

  RETURN jsonb_build_object(
    'entrada_id', v_entrada_id,
    'produto_id', v_produto.id,
    'estoque_atual', v_novo_estoque,
    'custo_medio', v_novo_custo_medio,
    'valor_total', v_valor_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_entrada_estoque(uuid, integer, numeric, date, uuid, uuid, text, text, date, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_entrada_estoque(uuid, integer, numeric, date, uuid, uuid, text, text, date, date, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- ESTOQUE: editar_entrada_estoque (bloqueia estoque negativo + recalcula custo médio)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.editar_entrada_estoque(
  p_entrada_id uuid,
  p_quantidade integer,
  p_custo_unitario numeric,
  p_data_entrada date DEFAULT NULL,
  p_fornecedor_id uuid DEFAULT NULL,
  p_cartao_id uuid DEFAULT NULL,
  p_forma_pagamento text DEFAULT NULL,
  p_status_pagamento text DEFAULT NULL,
  p_data_vencimento date DEFAULT NULL,
  p_data_pagamento date DEFAULT NULL,
  p_nota_fiscal text DEFAULT NULL,
  p_observacoes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_loja_id uuid := private.current_loja_id();
  v_entrada public.entradas_estoque%ROWTYPE;
  v_produto public.produtos%ROWTYPE;
  v_custo_unit numeric(12,2) := ROUND(COALESCE(p_custo_unitario, 0)::numeric, 2);
  v_valor_total numeric(12,2);
  v_data_entrada date;
  v_forma_pgto text;
  v_status_pgto text;
  v_data_pgto date;
  v_novo_estoque integer;
  v_valor_estoque_ajustado numeric(14,2);
  v_novo_custo_medio numeric(12,2);
BEGIN
  IF v_uid IS NULL OR v_loja_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado ou sem loja vinculada.' USING ERRCODE = '42501';
  END IF;

  IF p_quantidade IS NULL OR p_quantidade <= 0 THEN
    RAISE EXCEPTION 'Quantidade da entrada deve ser maior que zero.' USING ERRCODE = '22023';
  END IF;

  IF v_custo_unit < 0 THEN
    RAISE EXCEPTION 'Custo unitário não pode ser negativo.' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_entrada
  FROM public.entradas_estoque e
  WHERE e.id = p_entrada_id
    AND e.loja_id = v_loja_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entrada de estoque não encontrada nesta loja.' USING ERRCODE = 'P0002';
  END IF;

  IF p_fornecedor_id IS NOT NULL THEN
    PERFORM 1 FROM public.fornecedores WHERE id = p_fornecedor_id AND loja_id = v_loja_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Fornecedor inválido ou não pertence à loja.' USING ERRCODE = '23503';
    END IF;
  END IF;

  IF p_cartao_id IS NOT NULL THEN
    PERFORM 1 FROM public.cartoes WHERE id = p_cartao_id AND loja_id = v_loja_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cartão inválido ou não pertence à loja.' USING ERRCODE = '23503';
    END IF;
  END IF;

  SELECT *
    INTO v_produto
  FROM public.produtos p
  WHERE p.id = v_entrada.produto_id
    AND p.loja_id = v_loja_id
  FOR UPDATE;

  v_novo_estoque := v_produto.estoque_atual - v_entrada.quantidade + p_quantidade;
  IF v_novo_estoque < 0 THEN
    RAISE EXCEPTION 'Edição bloqueada: deixaria o estoque de "%" negativo (%).', v_produto.nome, v_novo_estoque
      USING ERRCODE = 'P0001';
  END IF;

  v_data_entrada := COALESCE(p_data_entrada, v_entrada.data_entrada);
  v_forma_pgto := COALESCE(p_forma_pagamento, v_entrada.forma_pagamento);
  v_status_pgto := COALESCE(p_status_pagamento, v_entrada.status_pagamento);
  v_valor_total := ROUND((p_quantidade * v_custo_unit)::numeric, 2);
  v_data_pgto := CASE WHEN v_status_pgto = 'pago' THEN COALESCE(p_data_pagamento, v_entrada.data_pagamento, v_data_entrada) ELSE NULL END;

  -- Recalcula custo médio ponderado removendo o lote anterior e aplicando o novo
  IF v_novo_estoque = 0 THEN
    v_novo_custo_medio := v_custo_unit;
  ELSE
    v_valor_estoque_ajustado :=
      (v_produto.estoque_atual * v_produto.custo_medio)
      - (v_entrada.quantidade * v_entrada.custo_unitario)
      + (p_quantidade * v_custo_unit);

    IF v_valor_estoque_ajustado < 0 THEN
      v_novo_custo_medio := v_custo_unit;
    ELSE
      v_novo_custo_medio := ROUND(v_valor_estoque_ajustado / v_novo_estoque, 2);
    END IF;
  END IF;

  UPDATE public.entradas_estoque
     SET fornecedor_id = p_fornecedor_id,
         cartao_id = p_cartao_id,
         quantidade = p_quantidade,
         custo_unitario = v_custo_unit,
         valor_total = v_valor_total,
         data_entrada = v_data_entrada,
         forma_pagamento = v_forma_pgto,
         status_pagamento = v_status_pgto,
         data_vencimento = p_data_vencimento,
         data_pagamento = v_data_pgto,
         nota_fiscal = p_nota_fiscal,
         observacoes = p_observacoes
   WHERE id = p_entrada_id;

  UPDATE public.produtos
     SET estoque_atual = v_novo_estoque,
         custo_medio = v_novo_custo_medio,
         pendente_acerto_entrada = false
   WHERE id = v_produto.id;

  -- Sincroniza lançamento financeiro vinculado (RN-004)
  UPDATE public.lancamentos_financeiros
     SET descricao = 'Entrada estoque: ' || v_produto.nome || ' (' || p_quantidade || ' un.)',
         valor = v_valor_total,
         status = v_status_pgto,
         forma_pagamento = v_forma_pgto,
         data_competencia = v_data_entrada,
         data_vencimento = COALESCE(p_data_vencimento, v_data_entrada),
         data_pagamento = v_data_pgto,
         fornecedor_id = p_fornecedor_id,
         cartao_id = p_cartao_id
   WHERE entrada_estoque_id = p_entrada_id
     AND origem = 'entrada_estoque'
     AND loja_id = v_loja_id;

  RETURN jsonb_build_object(
    'entrada_id', p_entrada_id,
    'produto_id', v_produto.id,
    'estoque_atual', v_novo_estoque,
    'custo_medio', v_novo_custo_medio,
    'valor_total', v_valor_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.editar_entrada_estoque(uuid, integer, numeric, date, uuid, uuid, text, text, date, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.editar_entrada_estoque(uuid, integer, numeric, date, uuid, uuid, text, text, date, date, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- ESTOQUE: excluir_entrada_estoque (bloqueia estoque negativo + estorna financeiro)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.excluir_entrada_estoque(p_entrada_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_loja_id uuid := private.current_loja_id();
  v_entrada public.entradas_estoque%ROWTYPE;
  v_produto public.produtos%ROWTYPE;
  v_novo_estoque integer;
  v_valor_restante numeric(14,2);
  v_novo_custo_medio numeric(12,2);
BEGIN
  IF v_loja_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado ou sem loja vinculada.' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_entrada
  FROM public.entradas_estoque e
  WHERE e.id = p_entrada_id
    AND e.loja_id = v_loja_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entrada de estoque não encontrada nesta loja.' USING ERRCODE = 'P0002';
  END IF;

  SELECT *
    INTO v_produto
  FROM public.produtos p
  WHERE p.id = v_entrada.produto_id
    AND p.loja_id = v_loja_id
  FOR UPDATE;

  v_novo_estoque := v_produto.estoque_atual - v_entrada.quantidade;
  IF v_novo_estoque < 0 THEN
    RAISE EXCEPTION 'Exclusão bloqueada: remover esta entrada deixaria o estoque de "%" negativo (%).',
      v_produto.nome, v_novo_estoque
      USING ERRCODE = 'P0001';
  END IF;

  IF v_novo_estoque = 0 THEN
    v_novo_custo_medio := 0.00;
  ELSE
    v_valor_restante := (v_produto.estoque_atual * v_produto.custo_medio) - (v_entrada.quantidade * v_entrada.custo_unitario);
    IF v_valor_restante < 0 THEN
      v_novo_custo_medio := v_produto.custo_medio;
    ELSE
      v_novo_custo_medio := ROUND(v_valor_restante / v_novo_estoque, 2);
    END IF;
  END IF;

  -- Estorna despesa financeira vinculada (RN-004)
  DELETE FROM public.lancamentos_financeiros
   WHERE entrada_estoque_id = p_entrada_id
     AND loja_id = v_loja_id;

  DELETE FROM public.entradas_estoque
   WHERE id = p_entrada_id
     AND loja_id = v_loja_id;

  UPDATE public.produtos
     SET estoque_atual = v_novo_estoque,
         custo_medio = v_novo_custo_medio
   WHERE id = v_produto.id;

  RETURN jsonb_build_object(
    'entrada_id', p_entrada_id,
    'produto_id', v_produto.id,
    'estoque_atual', v_novo_estoque,
    'custo_medio', v_novo_custo_medio,
    'excluida', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.excluir_entrada_estoque(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_entrada_estoque(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- SERVIÇOS / OS: lancar_custo_peca_os (idempotente 1 clique — RN-020)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.lancar_custo_peca_os(
  p_os_servico_item_id uuid,
  p_status_pagamento text DEFAULT 'pendente',
  p_data_vencimento date DEFAULT CURRENT_DATE,
  p_data_pagamento date DEFAULT NULL,
  p_forma_pagamento text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_loja_id uuid := private.current_loja_id();
  v_item public.os_servicos_itens%ROWTYPE;
  v_os_codigo char(12);
  v_valor numeric(12,2);
  v_status_pgto text := COALESCE(p_status_pagamento, 'pendente');
  v_data_pgto date;
  v_lancamento_id uuid;
BEGIN
  IF v_uid IS NULL OR v_loja_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado ou sem loja vinculada.' USING ERRCODE = '42501';
  END IF;

  IF v_status_pgto NOT IN ('pendente', 'pago') THEN
    RAISE EXCEPTION 'Status de pagamento inválido: %.', v_status_pgto USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_item
  FROM public.os_servicos_itens osi
  WHERE osi.id = p_os_servico_item_id
    AND osi.loja_id = v_loja_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item de OS não encontrado nesta loja.' USING ERRCODE = 'P0002';
  END IF;

  -- Idempotência (RN-020): se já foi lançado, retorna o registro existente sem duplicar
  IF v_item.lancamento_custo_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'lancamento_id', v_item.lancamento_custo_id,
      'ja_lancado', true
    );
  END IF;

  IF v_item.tipo <> 'peca' THEN
    RAISE EXCEPTION 'Apenas itens do tipo "peca" podem gerar lançamento de custo de peça (RN-020).' USING ERRCODE = '22023';
  END IF;

  v_valor := ROUND((v_item.quantidade * v_item.custo_unitario)::numeric, 2);
  IF v_valor <= 0 THEN
    RAISE EXCEPTION 'O custo total da peça deve ser maior que zero para lançar no financeiro.' USING ERRCODE = '22023';
  END IF;

  SELECT os.codigo
    INTO v_os_codigo
  FROM public.ordens_servico os
  WHERE os.id = v_item.ordem_servico_id
    AND os.loja_id = v_loja_id;

  v_data_pgto := CASE WHEN v_status_pgto = 'pago' THEN COALESCE(p_data_pagamento, CURRENT_DATE) ELSE NULL END;

  INSERT INTO public.lancamentos_financeiros (
    loja_id, tipo, origem, descricao, valor, status, forma_pagamento,
    data_competencia, data_vencimento, data_pagamento,
    fornecedor_id, cartao_id, ordem_servico_id, criado_por
  ) VALUES (
    v_loja_id, 'despesa', 'custo_peca_os',
    'Peça OS ' || COALESCE(v_os_codigo, '') || ': ' || v_item.descricao,
    v_valor, v_status_pgto, p_forma_pagamento,
    CURRENT_DATE, COALESCE(p_data_vencimento, CURRENT_DATE), v_data_pgto,
    v_item.fornecedor_id, v_item.cartao_id, v_item.ordem_servico_id, v_uid
  )
  RETURNING id INTO v_lancamento_id;

  UPDATE public.os_servicos_itens
     SET lancamento_custo_id = v_lancamento_id
   WHERE id = v_item.id;

  RETURN jsonb_build_object(
    'lancamento_id', v_lancamento_id,
    'ja_lancado', false,
    'valor', v_valor
  );
END;
$$;

REVOKE ALL ON FUNCTION public.lancar_custo_peca_os(uuid, text, date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lancar_custo_peca_os(uuid, text, date, date, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- CLIENTES: arquivar_clientes_inativos (3 anos sem mov. e sem pendências — RN-006)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.arquivar_clientes_inativos(
  p_referencia date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_loja_id uuid := private.current_loja_id();
  v_limite date := (COALESCE(p_referencia, CURRENT_DATE) - INTERVAL '3 years')::date;
  v_arquivados integer := 0;
BEGIN
  IF v_loja_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado ou sem loja vinculada.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.clientes c
     SET arquivado = true,
         arquivado_em = now()
   WHERE c.loja_id = v_loja_id
     AND c.arquivado = false
     AND c.anonimizado = false
     AND COALESCE(c.ultima_movimentacao_em, c.created_at::date) <= v_limite
     AND NOT EXISTS (
       SELECT 1 FROM public.vendas v
       WHERE v.cliente_id = c.id
         AND v.loja_id = v_loja_id
         AND v.data_venda > v_limite
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.ordens_servico os
       WHERE os.cliente_id = c.id
         AND os.loja_id = v_loja_id
         AND (os.data_entrada > v_limite OR os.status NOT IN ('entregue', 'cancelada'))
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.lancamentos_financeiros lf
       WHERE lf.cliente_id = c.id
         AND lf.loja_id = v_loja_id
         AND lf.status = 'pendente'
     );

  GET DIAGNOSTICS v_arquivados = ROW_COUNT;

  RETURN jsonb_build_object(
    'arquivados', v_arquivados,
    'data_corte', v_limite
  );
END;
$$;

REVOKE ALL ON FUNCTION public.arquivar_clientes_inativos(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.arquivar_clientes_inativos(date) TO authenticated;

-- ----------------------------------------------------------------------------
-- CLIENTES: excluir_cliente_seguro (RN-008: bloqueia < 5 anos ou pendências; anonimiza)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.excluir_cliente_seguro(
  p_cliente_id uuid,
  p_referencia date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_loja_id uuid := private.current_loja_id();
  v_limite date := (COALESCE(p_referencia, CURRENT_DATE) - INTERVAL '5 years')::date;
  v_cliente public.clientes%ROWTYPE;
  v_ultima_mov date;
  v_max_venda date;
  v_max_os date;
BEGIN
  IF v_loja_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado ou sem loja vinculada.' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_cliente
  FROM public.clientes c
  WHERE c.id = p_cliente_id
    AND c.loja_id = v_loja_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente não encontrado nesta loja.' USING ERRCODE = 'P0002';
  END IF;

  IF v_cliente.anonimizado THEN
    RETURN jsonb_build_object(
      'cliente_id', p_cliente_id,
      'anonimizado', true,
      'ja_anonimizado', true
    );
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.lancamentos_financeiros lf
    WHERE lf.cliente_id = p_cliente_id
      AND lf.loja_id = v_loja_id
      AND lf.status = 'pendente'
  ) THEN
    RAISE EXCEPTION 'Exclusão bloqueada: cliente possui lançamentos financeiros pendentes (RN-008).'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ordens_servico os
    WHERE os.cliente_id = p_cliente_id
      AND os.loja_id = v_loja_id
      AND os.status NOT IN ('entregue', 'cancelada')
  ) THEN
    RAISE EXCEPTION 'Exclusão bloqueada: cliente possui ordens de serviço em aberto (RN-008).'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT MAX(v.data_venda) INTO v_max_venda
  FROM public.vendas v
  WHERE v.cliente_id = p_cliente_id
    AND v.loja_id = v_loja_id;

  SELECT MAX(os.data_entrada) INTO v_max_os
  FROM public.ordens_servico os
  WHERE os.cliente_id = p_cliente_id
    AND os.loja_id = v_loja_id;

  v_ultima_mov := GREATEST(
    COALESCE(v_cliente.ultima_movimentacao_em, v_cliente.created_at::date),
    COALESCE(v_max_venda, v_cliente.created_at::date),
    COALESCE(v_max_os, v_cliente.created_at::date)
  );

  IF v_ultima_mov > v_limite THEN
    RAISE EXCEPTION 'Exclusão bloqueada: cliente possui menos de 5 anos sem movimentação (última: %, corte: %) (RN-008).',
      v_ultima_mov, v_limite
      USING ERRCODE = 'P0001';
  END IF;

  -- Anonimização preservando integridade histórica/fiscal (RN-008 / LGPD)
  UPDATE public.clientes
     SET nome = 'Cliente excluído',
         telefone = NULL,
         cpf_cnpj = NULL,
         email = NULL,
         endereco = NULL,
         anotacoes_internas = NULL,
         arquivado = true,
         arquivado_em = COALESCE(arquivado_em, now()),
         anonimizado = true,
         anonimizado_em = now()
   WHERE id = p_cliente_id
     AND loja_id = v_loja_id;

  RETURN jsonb_build_object(
    'cliente_id', p_cliente_id,
    'anonimizado', true,
    'ja_anonimizado', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.excluir_cliente_seguro(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_cliente_seguro(uuid, date) TO authenticated;
