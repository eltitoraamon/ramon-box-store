RAMON BOX STORESistema de gestão em formato PWA (Progressive Web App) desenvolvido para loja de acessórios e assistência técnica de smartphones, com foco em uso rápido no celular, estabilidade online-first e segurança de dados com Supabase.Aplicação em produção: ramon-box-store.vercel.appPrincipais funcionalidadesDashboard Inicial: visão rápida dos indicadores do mês, atalhos principais e acesso ágil pelo menu flutuante.Estoque:Categorias e subcategorias com ícones e bloqueio de exclusão quando há vínculos.Produtos com prioridade por estrelas (alerta automático de estoque baixo), garantia, histórico de compras/vendas e leitor de código de barras pela câmera.Ajuste manual direto de estoque na edição do produto (sem gerar lançamento financeiro indevido) e exclusão segura (ou inativação automática caso haja histórico vinculado).Registro de entradas com rascunho automático e recálculo de custo médio.Vendas:Venda multi-item com rascunho automático em localStorage, validação em tempo real e controle de estoque.Geração de comprovante em PDF/JPEG com QR Code e compartilhamento direto pelo celular.Ordens de Serviço (OS):Checklist obrigatório de entrada, controle de fluxo de status (Recebido → Aguardando peça → Em manutenção → Pronto → Entregue) e contagem de garantia a partir da entrega.Lançamento de custo de peça no Financeiro em 1 clique e registro automático de pagamento na entrega via RPC transacional (entregar_os_com_pagamento).Anotações internas privadas (nunca expostas em comprovantes, PDFs ou mensagens ao cliente).Clientes:Cadastro com normalização de nome/telefone, ficha completa, pedidos, mensagens prontas para WhatsApp e fluxo de arquivamento/anonimização.Financeiro:Controle em regime de caixa, contas a pagar/receber, cartões, metas mensais e exportação de relatório em PDF.Tarefas, Fornecedores, Perfil e Configurações:Tarefas integradas com alertas de OS e estoque mínimo.Gestão de fornecedores com inativação segura.Exportação de backup em .json com 1 clique (com suporte a compartilhamento nativo no celular).Engenharia, Segurança e UXSegurança no back-end (Supabase): autenticação via Supabase Auth, Row Level Security (RLS) isolando os dados por loja em todas as tabelas e operações críticas encapsuladas em RPCs transacionais no PostgreSQL. Nenhuma chave administrativa é exposta no front-end.Mobile-first & performance: layout responsivo com 100dvh, áreas seguras (env(safe-area-inset-*)), alvos de toque mínimos de 44×44px (48px nas ações principais), tabular-nums para valores monetários e vidro em camadas apenas em navegação/cabeçalhos fixos (cards de listagem permanecem sólidos para rolagem fluida em 60fps).Prevenção de erros:Trava de confirmação destrutiva de 5 segundos com contagem regressiva visível e barra de progresso (ActionLockConfirmButton).Rascunho automático em localStorage com opção de descarte nos formulários longos (OSFormModal, VendaFormModal e EntradasTab).Validação onBlur em tempo real com ícone e mensagem curta logo abaixo do campo.Botões principais com 4 estados (repouso, ativo, carregando com bloqueio de duplo clique e concluído).Compatibilidade local e produção: helper compartilhado generateUUID() com fallback seguro para crypto.randomUUID() em HTTP local no celular.Stack tecnológicaCamadaTecnologiaInterfaceReact, TypeScript, Tailwind CSS, Lucide IconsEstado & CacheTanStack Query (online-first com cache de leitura)Build & PWAVite, vite-plugin-pwaBanco & AuthSupabase (PostgreSQL, Auth, RLS, RPCs)HospedagemVercel (vercel.json com rewrite SPA e headers de PWA)Estrutura do projeto├── public/
│   └── icon.svg
├── scripts/
│   └── run-unit-tests.mjs
├── src/
│   ├── components/
│   │   ├── layout/          # AppShell, FloatingMenu, ShortcutDrawer
│   │   └── ui/              # ActionLockConfirmButton, Card, ModalContainer, etc.
│   ├── lib/                 # Supabase, formatadores, PDF/JPEG, WhatsApp, regras
│   ├── modules/
│   │   ├── auth/            # AuthContext e LoginPage
│   │   ├── m01-inicial/
│   │   ├── m02-estoque/     # Categorias, Produtos, Entradas e Scanner
│   │   ├── m03-clientes/
│   │   ├── m04-vendas/
│   │   ├── m05-financeiro/  # Financeiro, Cartões, Metas e Relatório PDF
│   │   ├── m06-tarefas/
│   │   ├── m07-servicos/    # Ordens de Serviço
│   │   ├── m08-fornecedores/
│   │   ├── m09-perfil/
│   │   ├── m10-configuracoes/
│   │   └── routes.ts
│   ├── styles/
│   │   └── tokens.css       # Design System (grade 8pt, paleta, vidro e escala)
│   ├── types/
│   └── utils/
│       └── uuid.ts          # Helper generateUUID() com fallback
├── supabase/
│   ├── migrations/          # Schema, RLS e RPCs transacionais
│   └── seed.sql
├── tests/
│   └── unit/
└── vercel.json
Como executar localmente1. Instalar dependênciasnpm install
2. Configurar variáveis de ambienteCopie .env.example para .env.local e preencha com as chaves públicas do seu projeto Supabase:VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=SUA_CHAVE_ANON_PUBLICA
Nunca adicione a chave service_role no front-end nem faça commit de arquivos .env ou backups .json.3. Aplicar as migrations no SupabaseExecute os arquivos em supabase/migrations/ em ordem numérica no SQL Editor do Supabase (de 001_schema_inicial.sql até 006_melhorias_v1_1.sql).4. Iniciar o servidor de desenvolvimento# Apenas no computador
npm run dev

# Acessível também pelo celular na mesma rede Wi-Fi
npm run dev -- --host
5. Build de produçãonpx tsc -b && npx vite build
(No Windows, se houver bloqueio de pasta em dist/assets pelo OneDrive/antivírus, use npx vite build --emptyOutDir false.)Deploy na VercelConecte o repositório na Vercel com preset Vite.Cadastre VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY em Environment Variables.No painel do Supabase, em Authentication → URL Configuration, adicione a URL de produção em Site URL e em Redirect URLs (incluindo /**).O arquivo vercel.json já garante o fallback das rotas da SPA e evita cache travado do Service Worker (sw.js).AutorDesenvolvido por Elton Ramon Alves Santos para a operação da Ramon Box Store.
