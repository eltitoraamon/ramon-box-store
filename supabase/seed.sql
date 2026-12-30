-- ============================================================================
-- RAMON BOX STORE — Dados Fictícios para Ambiente de Desenvolvimento (DEV)
-- ============================================================================
-- NUNCA aplicar este arquivo em produção!
-- Requer que as migrations 001, 002 e 003 já tenham sido aplicadas.
-- Observação: para vincular um usuário de login real ao perfil_usuario,
-- substitua o UUID abaixo pelo id criado em Authentication -> Users (dev).
-- ============================================================================

INSERT INTO public.lojas (id, nome, meta_mensal, instagram, telefone, endereco)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  'Ramon Box Store (DEV)',
  25000.00,
  '@ramonboxstore.dev',
  '(11) 90000-0000',
  'Rua Exemplo, 100 — Centro'
)
ON CONFLICT (id) DO NOTHING;

-- Categorias (pai e subcategoria)
INSERT INTO public.categorias (id, loja_id, parent_id, nome)
VALUES
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111111', NULL, 'Acessórios'),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222201', 'Carregadores'),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111111', NULL, 'Peças de Reposição')
ON CONFLICT (id) DO NOTHING;

-- Fornecedor e cartão fictícios
INSERT INTO public.fornecedores (id, loja_id, nome, telefone, contato)
VALUES (
  '33333333-3333-4333-8333-333333333301',
  '11111111-1111-4111-8111-111111111111',
  'Distribuidora Tech Exemplo',
  '(11) 91111-1111',
  'Atendimento Atacado'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.cartoes (id, loja_id, nome, bandeira, funcao, ultimos_4, dia_fechamento, dia_vencimento, limite, saldo_fatura)
VALUES (
  '44444444-4444-4444-8444-444444444401',
  '11111111-1111-4111-8111-111111111111',
  'Cartão Loja Principal',
  'Visa',
  'credito',
  '1234',
  10,
  20,
  10000.00,
  0.00
)
ON CONFLICT (id) DO NOTHING;

-- Produtos (incluindo 1★ com mínimo 0 e 3★ com garantia)
INSERT INTO public.produtos (
  id, loja_id, categoria_id, nome, nome_normalizado, codigo_barras,
  estrelas, estoque_atual, estoque_minimo, custo_medio, preco_venda,
  possui_garantia, dias_garantia, pendente_acerto_entrada
)
VALUES
  (
    '55555555-5555-4555-8555-555555555501',
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222202',
    'Carregador USB-C 20W',
    'carregador usb-c 20w',
    '7890000000011',
    3,
    12,
    5,
    28.50,
    69.90,
    true,
    90,
    false
  ),
  (
    '55555555-5555-4555-8555-555555555502',
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222201',
    'Cabo Auxiliar P2 Simples',
    'cabo auxiliar p2 simples',
    NULL,
    1,
    2,
    0,
    5.00,
    15.00,
    false,
    0,
    false
  )
ON CONFLICT (id) DO NOTHING;

-- Cliente fictício
INSERT INTO public.clientes (id, loja_id, nome, nome_normalizado, telefone, telefone_normalizado, email)
VALUES (
  '66666666-6666-4666-8666-666666666601',
  '11111111-1111-4111-8111-111111111111',
  'Maria Exemplo',
  'maria exemplo',
  '(11) 92222-2222',
  '11922222222',
  'maria.exemplo@invalid.local'
)
ON CONFLICT (id) DO NOTHING;

-- Tarefa fictícia
INSERT INTO public.tarefas (id, loja_id, titulo, descricao, prioridade, status, data_vencimento)
VALUES (
  '77777777-7777-4777-8777-777777777701',
  '11111111-1111-4111-8111-111111111111',
  'Conferir reposição de carregadores',
  'Validar pedido de compra com fornecedor principal.',
  'media',
  'pendente',
  CURRENT_DATE + 2
)
ON CONFLICT (id) DO NOTHING;

-- Exemplo de vínculo manual de usuário Auth (descomentar após criar o usuário em DEV):
-- INSERT INTO public.perfis_usuario (id, loja_id, nome, email, cargo)
-- VALUES (
--   '00000000-0000-0000-0000-000000000000',
--   '11111111-1111-4111-8111-111111111111',
--   'Admin Dev',
--   'admin@ramonbox.dev',
--   'proprietario'
-- );
