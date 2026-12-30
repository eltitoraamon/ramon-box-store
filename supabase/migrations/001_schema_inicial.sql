-- ============================================================================
-- RAMON BOX STORE — Migration 001: Schema Inicial
-- ============================================================================
-- Regras aplicadas (ANTIGRAVITY_RULES.md):
--   • Moeda sempre NUMERIC(12,2) — nunca FLOAT/DOUBLE
--   • Datas de negócio em DATE; auditoria em TIMESTAMPTZ
--   • loja_id NOT NULL em todas as tabelas de negócio (RNF-003)
--   • ON DELETE RESTRICT em FKs críticas (RN-003 e RN-017)
--   • Índice único parcial em clientes não anonimizados (RN-007)
--   • produtos: nome único por loja, estrelas 1..4, garantia, pendente_acerto_entrada
--   • os_servicos_itens.lancamento_custo_id UNIQUE (RN-020)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Funções utilitárias imutáveis de normalização (RN-007)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalizar_texto(p_texto text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(
    btrim(
      regexp_replace(
        translate(
          COALESCE(p_texto, ''),
          'ÁÀÃÂÄÉÈÊËÍÌÎÏÓÒÕÔÖÚÙÛÜÇÑáàãâäéèêëíìîïóòõôöúùûüçñ',
          'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn'
        ),
        '\s+',
        ' ',
        'g'
      )
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.normalizar_telefone(p_telefone text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(COALESCE(p_telefone, ''), '[^0-9]', '', 'g');
$$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_produto_normalizado()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.nome := btrim(NEW.nome);
  NEW.nome_normalizado := public.normalizar_texto(NEW.nome);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_cliente_normalizado()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.nome := btrim(NEW.nome);
  NEW.nome_normalizado := public.normalizar_texto(NEW.nome);
  NEW.telefone_normalizado := public.normalizar_telefone(NEW.telefone);
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. lojas (tenant raiz)
-- ----------------------------------------------------------------------------
CREATE TABLE public.lojas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  meta_mensal numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (meta_mensal >= 0),
  instagram text,
  telefone text,
  endereco text,
  cnpj text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_lojas_updated_at
  BEFORE UPDATE ON public.lojas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. perfis_usuario (vínculo auth.users -> loja_id)
-- ----------------------------------------------------------------------------
CREATE TABLE public.perfis_usuario (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  email text,
  telefone text,
  link text,
  cargo text NOT NULL DEFAULT 'operador'
    CHECK (cargo IN ('proprietario', 'gerente', 'operador', 'tecnico')),
  ativo boolean NOT NULL DEFAULT true,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_perfis_usuario_loja_id ON public.perfis_usuario (loja_id);

CREATE TRIGGER trg_perfis_usuario_updated_at
  BEFORE UPDATE ON public.perfis_usuario
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. categorias (suporta subcategorias via parent_id — RN-003)
-- ----------------------------------------------------------------------------
CREATE TABLE public.categorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  parent_id uuid REFERENCES public.categorias(id) ON DELETE RESTRICT,
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  ativa boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (parent_id IS NULL OR parent_id <> id)
);

CREATE INDEX idx_categorias_loja_id ON public.categorias (loja_id);
CREATE INDEX idx_categorias_parent_id ON public.categorias (parent_id);
CREATE UNIQUE INDEX idx_categorias_loja_parent_nome_unico
  ON public.categorias (
    loja_id,
    COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid),
    public.normalizar_texto(nome)
  );

CREATE TRIGGER trg_categorias_updated_at
  BEFORE UPDATE ON public.categorias
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. produtos (RN-001..RN-003, RN-010, RF-005, RF-014, D1)
-- ----------------------------------------------------------------------------
CREATE TABLE public.produtos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  categoria_id uuid NOT NULL REFERENCES public.categorias(id) ON DELETE RESTRICT,
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  nome_normalizado text NOT NULL,
  codigo_barras text,
  descricao text,
  estrelas smallint NOT NULL DEFAULT 2 CHECK (estrelas BETWEEN 1 AND 4),
  estoque_atual integer NOT NULL DEFAULT 0,
  estoque_minimo integer NOT NULL DEFAULT 0 CHECK (estoque_minimo >= 0),
  custo_medio numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (custo_medio >= 0),
  preco_venda numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (preco_venda >= 0),
  possui_garantia boolean NOT NULL DEFAULT false,
  dias_garantia integer NOT NULL DEFAULT 0 CHECK (dias_garantia >= 0),
  pendente_acerto_entrada boolean NOT NULL DEFAULT false,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (possui_garantia = false AND dias_garantia = 0) OR
    (possui_garantia = true AND dias_garantia > 0)
  ),
  UNIQUE (loja_id, nome_normalizado)
);

CREATE INDEX idx_produtos_loja_id ON public.produtos (loja_id);
CREATE INDEX idx_produtos_categoria_id ON public.produtos (categoria_id);
CREATE INDEX idx_produtos_codigo_barras ON public.produtos (loja_id, codigo_barras)
  WHERE codigo_barras IS NOT NULL AND btrim(codigo_barras) <> '';
-- Alerta de estoque baixo (D1: produtos 1★ ficam fora)
CREATE INDEX idx_produtos_estoque_baixo ON public.produtos (loja_id, estrelas, estoque_atual)
  WHERE ativo = true AND estrelas > 1;

CREATE TRIGGER trg_produtos_normalizar_nome
  BEFORE INSERT OR UPDATE OF nome ON public.produtos
  FOR EACH ROW EXECUTE FUNCTION public.sync_produto_normalizado();

CREATE TRIGGER trg_produtos_updated_at
  BEFORE UPDATE ON public.produtos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. fornecedores (RN-017)
-- ----------------------------------------------------------------------------
CREATE TABLE public.fornecedores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  documento text,
  telefone text,
  email text,
  contato text,
  observacoes text,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_fornecedores_loja_id ON public.fornecedores (loja_id);

CREATE TRIGGER trg_fornecedores_updated_at
  BEFORE UPDATE ON public.fornecedores
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. cartoes (RN-017)
-- ----------------------------------------------------------------------------
CREATE TABLE public.cartoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  bandeira text,
  funcao text NOT NULL DEFAULT 'credito' CHECK (funcao IN ('credito', 'debito', 'ambos')),
  ultimos_4 text CHECK (ultimos_4 IS NULL OR ultimos_4 ~ '^[0-9]{4}$'),
  dia_fechamento smallint CHECK (dia_fechamento IS NULL OR dia_fechamento BETWEEN 1 AND 31),
  dia_vencimento smallint CHECK (dia_vencimento IS NULL OR dia_vencimento BETWEEN 1 AND 31),
  limite numeric(12,2) CHECK (limite IS NULL OR limite >= 0),
  saldo_fatura numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (saldo_fatura >= 0),
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_cartoes_loja_id ON public.cartoes (loja_id);

CREATE TRIGGER trg_cartoes_updated_at
  BEFORE UPDATE ON public.cartoes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. entradas_estoque (RN-004, RN-005, RN-017)
-- ----------------------------------------------------------------------------
CREATE TABLE public.entradas_estoque (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  produto_id uuid NOT NULL REFERENCES public.produtos(id) ON DELETE RESTRICT,
  fornecedor_id uuid REFERENCES public.fornecedores(id) ON DELETE RESTRICT,
  cartao_id uuid REFERENCES public.cartoes(id) ON DELETE RESTRICT,
  quantidade integer NOT NULL CHECK (quantidade > 0),
  custo_unitario numeric(12,2) NOT NULL CHECK (custo_unitario >= 0),
  valor_total numeric(12,2) NOT NULL CHECK (valor_total >= 0),
  data_entrada date NOT NULL DEFAULT CURRENT_DATE,
  forma_pagamento text NOT NULL DEFAULT 'dinheiro'
    CHECK (forma_pagamento IN ('dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'boleto', 'a_prazo', 'transferencia')),
  status_pagamento text NOT NULL DEFAULT 'pago'
    CHECK (status_pagamento IN ('pago', 'pendente')),
  data_vencimento date,
  data_pagamento date,
  nota_fiscal text,
  observacoes text,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status_pagamento <> 'pago' OR data_pagamento IS NOT NULL)
);

CREATE INDEX idx_entradas_estoque_loja_id ON public.entradas_estoque (loja_id);
CREATE INDEX idx_entradas_estoque_produto_id ON public.entradas_estoque (produto_id);
CREATE INDEX idx_entradas_estoque_fornecedor_id ON public.entradas_estoque (fornecedor_id);
CREATE INDEX idx_entradas_estoque_cartao_id ON public.entradas_estoque (cartao_id);
CREATE INDEX idx_entradas_estoque_data ON public.entradas_estoque (loja_id, data_entrada DESC);

CREATE TRIGGER trg_entradas_estoque_updated_at
  BEFORE UPDATE ON public.entradas_estoque
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. clientes (RN-006, RN-007, RN-008)
-- ----------------------------------------------------------------------------
CREATE TABLE public.clientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  nome_normalizado text NOT NULL,
  telefone text,
  telefone_normalizado text NOT NULL DEFAULT '',
  cpf_cnpj text,
  email text,
  endereco text,
  anotacoes_internas text,
  arquivado boolean NOT NULL DEFAULT false,
  arquivado_em timestamptz,
  anonimizado boolean NOT NULL DEFAULT false,
  anonimizado_em timestamptz,
  ultima_movimentacao_em date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_clientes_loja_id ON public.clientes (loja_id);
-- Índice único parcial obrigatório (RN-007) — ignora registros anonimizados (RN-008)
CREATE UNIQUE INDEX idx_clientes_loja_nome_tel_unico
  ON public.clientes (loja_id, nome_normalizado, telefone_normalizado)
  WHERE anonimizado = false;
CREATE INDEX idx_clientes_ativos ON public.clientes (loja_id, arquivado, anonimizado);

CREATE TRIGGER trg_clientes_normalizar
  BEFORE INSERT OR UPDATE OF nome, telefone ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION public.sync_cliente_normalizado();

CREATE TRIGGER trg_clientes_updated_at
  BEFORE UPDATE ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. codigos_unicos_documento (ID global de 12 chars — RN-011 / RN-018)
--    Formato: DD + L + D + MM + L + D + L + AA + L  (L ∈ RAMONBOXSTORE, D ∈ 0-9)
-- ----------------------------------------------------------------------------
CREATE TABLE public.codigos_unicos_documento (
  codigo char(12) PRIMARY KEY
    CHECK (codigo ~ '^[0-9]{2}[RAMONBXSTE][0-9][0-9]{2}[RAMONBXSTE][0-9][RAMONBXSTE][0-9]{2}[RAMONBXSTE]$'),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  tipo_documento text NOT NULL CHECK (tipo_documento IN ('venda', 'servico')),
  documento_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_codigos_unicos_loja_id ON public.codigos_unicos_documento (loja_id);
CREATE INDEX idx_codigos_unicos_documento ON public.codigos_unicos_documento (tipo_documento, documento_id);

-- ----------------------------------------------------------------------------
-- 10. vendas (RN-010..RN-016, RF-017)
-- ----------------------------------------------------------------------------
CREATE TABLE public.vendas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  codigo char(12) NOT NULL UNIQUE
    REFERENCES public.codigos_unicos_documento(codigo) ON DELETE RESTRICT,
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE RESTRICT,
  data_venda date NOT NULL DEFAULT CURRENT_DATE,
  forma_pagamento text NOT NULL
    CHECK (forma_pagamento IN ('dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'dinheiro_prazo', 'misto')),
  status text NOT NULL DEFAULT 'concluida'
    CHECK (status IN ('concluida', 'cancelada')),
  subtotal numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0),
  desconto numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (desconto >= 0),
  valor_total numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_total >= 0),
  status_pagamento text NOT NULL DEFAULT 'pago'
    CHECK (status_pagamento IN ('pago', 'pendente', 'parcial')),
  data_vencimento date,
  data_pagamento date,
  possui_estoque_insuficiente boolean NOT NULL DEFAULT false,
  observacoes_cliente text,
  -- Nunca exibir em PDF/JPEG, WhatsApp ou logs (RF-017)
  anotacoes_internas text,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- RN-013: dinheiro a prazo exige cliente identificado
  CHECK (forma_pagamento <> 'dinheiro_prazo' OR cliente_id IS NOT NULL)
);

CREATE INDEX idx_vendas_loja_id ON public.vendas (loja_id);
CREATE INDEX idx_vendas_cliente_id ON public.vendas (cliente_id);
CREATE INDEX idx_vendas_loja_data ON public.vendas (loja_id, data_venda DESC);

CREATE TRIGGER trg_vendas_updated_at
  BEFORE UPDATE ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 11. venda_itens (RN-010, RN-014)
-- ----------------------------------------------------------------------------
CREATE TABLE public.venda_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  venda_id uuid NOT NULL REFERENCES public.vendas(id) ON DELETE CASCADE,
  produto_id uuid NOT NULL REFERENCES public.produtos(id) ON DELETE RESTRICT,
  descricao_produto text NOT NULL CHECK (btrim(descricao_produto) <> ''),
  quantidade integer NOT NULL CHECK (quantidade > 0),
  preco_unitario numeric(12,2) NOT NULL CHECK (preco_unitario >= 0),
  custo_unitario_congelado numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (custo_unitario_congelado >= 0),
  desconto_item numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (desconto_item >= 0),
  valor_total numeric(12,2) NOT NULL CHECK (valor_total >= 0),
  possui_garantia_congelada boolean NOT NULL DEFAULT false,
  dias_garantia_congelados integer NOT NULL DEFAULT 0 CHECK (dias_garantia_congelados >= 0),
  data_fim_garantia date,
  estoque_insuficiente boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_venda_itens_loja_id ON public.venda_itens (loja_id);
CREATE INDEX idx_venda_itens_venda_id ON public.venda_itens (venda_id);
CREATE INDEX idx_venda_itens_produto_id ON public.venda_itens (produto_id);

-- ----------------------------------------------------------------------------
-- 12. ordens_servico (RN-018, RN-019, RF-026, RF-027)
-- ----------------------------------------------------------------------------
CREATE TABLE public.ordens_servico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  codigo char(12) NOT NULL UNIQUE
    REFERENCES public.codigos_unicos_documento(codigo) ON DELETE RESTRICT,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE RESTRICT,
  equipamento text NOT NULL CHECK (btrim(equipamento) <> ''),
  marca_modelo text,
  numero_serie text,
  defeito_relatado text NOT NULL CHECK (btrim(defeito_relatado) <> ''),
  diagnostico_tecnico text,
  checklist_entrada jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'aberta'
    CHECK (status IN (
      'aberta',
      'em_analise',
      'aguardando_peca',
      'aguardando_aprovacao',
      'aprovada',
      'em_reparo',
      'pronta',
      'entregue',
      'cancelada'
    )),
  data_entrada date NOT NULL DEFAULT CURRENT_DATE,
  data_previsao date,
  data_entrega date,
  possui_garantia boolean NOT NULL DEFAULT false,
  dias_garantia integer NOT NULL DEFAULT 0 CHECK (dias_garantia >= 0),
  data_fim_garantia date,
  valor_mao_obra numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_mao_obra >= 0),
  valor_pecas numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_pecas >= 0),
  desconto numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (desconto >= 0),
  valor_total numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_total >= 0),
  observacoes_cliente text,
  -- Nunca exibir em PDF/JPEG, WhatsApp ou logs (RF-027)
  anotacoes_internas text,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (possui_garantia = false AND dias_garantia = 0) OR
    (possui_garantia = true AND dias_garantia > 0)
  )
);

CREATE INDEX idx_ordens_servico_loja_id ON public.ordens_servico (loja_id);
CREATE INDEX idx_ordens_servico_cliente_id ON public.ordens_servico (cliente_id);
CREATE INDEX idx_ordens_servico_loja_status ON public.ordens_servico (loja_id, status);
CREATE INDEX idx_ordens_servico_loja_data ON public.ordens_servico (loja_id, data_entrada DESC);

CREATE TRIGGER trg_ordens_servico_updated_at
  BEFORE UPDATE ON public.ordens_servico
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 13. lancamentos_financeiros (RN-016 Regime de Caixa, RN-017)
-- ----------------------------------------------------------------------------
CREATE TABLE public.lancamentos_financeiros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (tipo IN ('receita', 'despesa')),
  origem text NOT NULL
    CHECK (origem IN ('venda', 'servico', 'entrada_estoque', 'custo_peca_os', 'despesa_avulsa', 'receita_avulsa', 'estorno')),
  descricao text NOT NULL CHECK (btrim(descricao) <> ''),
  categoria_financeira text,
  valor numeric(12,2) NOT NULL CHECK (valor >= 0),
  status text NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'pago', 'cancelado')),
  forma_pagamento text
    CHECK (forma_pagamento IS NULL OR forma_pagamento IN (
      'dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'boleto',
      'dinheiro_prazo', 'a_prazo', 'transferencia', 'misto'
    )),
  data_competencia date NOT NULL DEFAULT CURRENT_DATE,
  data_vencimento date,
  data_pagamento date,
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE RESTRICT,
  fornecedor_id uuid REFERENCES public.fornecedores(id) ON DELETE RESTRICT,
  cartao_id uuid REFERENCES public.cartoes(id) ON DELETE RESTRICT,
  venda_id uuid REFERENCES public.vendas(id) ON DELETE RESTRICT,
  entrada_estoque_id uuid REFERENCES public.entradas_estoque(id) ON DELETE RESTRICT,
  ordem_servico_id uuid REFERENCES public.ordens_servico(id) ON DELETE RESTRICT,
  anotacoes_internas text,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'pago' OR data_pagamento IS NOT NULL)
);

CREATE INDEX idx_lanc_fin_loja_id ON public.lancamentos_financeiros (loja_id);
CREATE INDEX idx_lanc_fin_status_data_pgto ON public.lancamentos_financeiros (loja_id, status, data_pagamento DESC)
  WHERE status = 'pago';
CREATE INDEX idx_lanc_fin_pendentes_venc ON public.lancamentos_financeiros (loja_id, tipo, data_vencimento)
  WHERE status = 'pendente';
CREATE INDEX idx_lanc_fin_cliente_id ON public.lancamentos_financeiros (cliente_id);
CREATE INDEX idx_lanc_fin_fornecedor_id ON public.lancamentos_financeiros (fornecedor_id);
CREATE INDEX idx_lanc_fin_cartao_id ON public.lancamentos_financeiros (cartao_id);
CREATE INDEX idx_lanc_fin_venda_id ON public.lancamentos_financeiros (venda_id);
CREATE INDEX idx_lanc_fin_entrada_estoque_id ON public.lancamentos_financeiros (entrada_estoque_id);
CREATE INDEX idx_lanc_fin_ordem_servico_id ON public.lancamentos_financeiros (ordem_servico_id);

CREATE TRIGGER trg_lancamentos_financeiros_updated_at
  BEFORE UPDATE ON public.lancamentos_financeiros
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 14. os_servicos_itens (RN-017, RN-020 idempotência)
-- ----------------------------------------------------------------------------
CREATE TABLE public.os_servicos_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  ordem_servico_id uuid NOT NULL REFERENCES public.ordens_servico(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('servico', 'peca')),
  descricao text NOT NULL CHECK (btrim(descricao) <> ''),
  fornecedor_id uuid REFERENCES public.fornecedores(id) ON DELETE RESTRICT,
  cartao_id uuid REFERENCES public.cartoes(id) ON DELETE RESTRICT,
  quantidade integer NOT NULL DEFAULT 1 CHECK (quantidade > 0),
  custo_unitario numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (custo_unitario >= 0),
  preco_unitario numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (preco_unitario >= 0),
  valor_total numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (valor_total >= 0),
  -- RN-020: impede lançar o mesmo custo de peça mais de uma vez no financeiro
  lancamento_custo_id uuid UNIQUE REFERENCES public.lancamentos_financeiros(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_os_servicos_itens_loja_id ON public.os_servicos_itens (loja_id);
CREATE INDEX idx_os_servicos_itens_os_id ON public.os_servicos_itens (ordem_servico_id);
CREATE INDEX idx_os_servicos_itens_fornecedor_id ON public.os_servicos_itens (fornecedor_id);
CREATE INDEX idx_os_servicos_itens_cartao_id ON public.os_servicos_itens (cartao_id);

-- ----------------------------------------------------------------------------
-- 15. tarefas (M06 — RF-029, RF-030)
-- ----------------------------------------------------------------------------
CREATE TABLE public.tarefas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id uuid NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  titulo text NOT NULL CHECK (btrim(titulo) <> ''),
  descricao text,
  prioridade text NOT NULL DEFAULT 'media' CHECK (prioridade IN ('baixa', 'media', 'alta')),
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'em_andamento', 'concluida')),
  data_vencimento date,
  concluida_em timestamptz,
  responsavel_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_tarefas_loja_id ON public.tarefas (loja_id);
CREATE INDEX idx_tarefas_loja_status_venc ON public.tarefas (loja_id, status, data_vencimento);

CREATE TRIGGER trg_tarefas_updated_at
  BEFORE UPDATE ON public.tarefas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
