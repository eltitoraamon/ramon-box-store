# RAMON BOX STORE - Blueprint Oficial para Google Antigravity

**Status:** 🟢 Etapa A concluída e aprovada (pronto para iniciar a Etapa B - Construção)  
**Data:** 20 de dezembro de 2026  
**Stack aprovada:** React + TypeScript + Vite + Tailwind CSS (PWA, online-first com cache de leitura) + Supabase (PostgreSQL, Auth, RLS e RPCs transacionais)  
**Idioma do sistema:** Português do Brasil (pt-BR)

---

## 1. Baseline Consolidada e Decisões Aprovadas

- **Módulos oficiais (M01 a M10):**
  - `M01` Inicial (RF-001 a RF-003, RI-002) - UI-001, UI-012
  - `M02` Estoque (RF-004 a RF-009, RF-014, RN-001 a RN-005, RN-010) - UI-002, UI-003
  - `M03` Clientes (RF-010 a RF-013, RN-006 a RN-009) - UI-004
  - `M04` Vendas (RF-015 a RF-018, RN-011 a RN-015) - UI-005
  - `M05` Financeiro (RF-019 a RF-022, RF-024, RN-016, RN-017) - UI-007, UI-010, UI-013 (Cartões), UI-014 (Relatórios PDF)
  - `M06` Tarefas (RF-029, RF-030) - UI-006, UI-015 (Modal Nova/Editar Tarefa)
  - `M07` Serviços / OS (RF-025 a RF-028, RN-018 a RN-020) - UI-008
  - `M08` Fornecedores (RF-023, RN-017) - UI-016
  - `M09` Perfil do Usuário (RF-031) - UI-017
  - `M10` Configurações da Loja (RF-032, RN-002) - UI-011
- **Decisões D1 a D10 aprovadas:**
  - `D1`: Produtos **1★** (mínimo 0) não aparecem no alerta de estoque baixo.
  - `D2`: Histórico de Entradas (RF-007) mantém gesto de 3s no mobile e exibe ícone de lixeira + modal no desktop.
  - `D3`: Gráfico de Serviços (RF-025) exibe **ambos** (Valor em R$ e Quantidade de OS).
  - `D4`: Dupla codificação de cor (RI-001: cor + ícone SVG + texto) obrigatória no MVP (WCAG AA).
  - `D5`: Sangria de caixa fica para a v2 (usar Despesa Avulsa em RF-021 na v1.0).
  - `D6`: Limite de crédito do cliente fica para a v2.
  - `D7`: Leitor de código de barras na Nova Venda fica para a v2 (no MVP permanece apenas no cadastro de produto - RF-005).
  - `D8`: RF-001 corrigido para barra de progresso em `%`.
  - `D9`: M01, M02 e M03 aprovados como baseline v1.0.
  - `D10` / `RNF-004`: **Online-first com PWA + cache de leitura** na v1.0 (gravações exigem conexão).

---

## 2. Estrutura de Diretórios do Workspace (`RAMON-BOX-STORE/`)

```text
RAMON-BOX-STORE/
├── .env.example                    # VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (sem valores reais)
├── README.md
├── ANTIGRAVITY_RULES.md            # Copiar a Seção 3 deste documento
├── docs/
│   ├── requisitos/                 # Especificação de Requisitos v1.0 (reconciliada)
│   ├── ui-ux/                      # Especificação de UI/UX e Design System v1.0
│   ├── arquitetura/                # Este blueprint + diagramas
│   └── testes/                     # Evidências e checklist de aceitação
├── supabase/
│   ├── migrations/                 # Tabelas, índices, RLS e funções RPC transacionais
│   └── seed.sql                    # Dados fictícios apenas para ambiente dev
├── src/
│   ├── styles/
│   │   └── tokens.css              # DS-001 a DS-011 (cores, Inter, tabular-nums, raios, curvas)
│   ├── lib/
│   │   ├── supabase.ts             # Cliente Supabase tipado
│   │   ├── formatters.ts           # Moeda R$, datas, normalização de nome/telefone
│   │   ├── pdf-jpeg.ts             # Comprovantes PDF/JPEG + QR Code + Web Share API
│   │   └── whatsapp.ts             # Mensagens carinhosas individuais e consolidadas (RN-009)
│   ├── components/
│   │   ├── ui/                     # Primitivas: Card, ModalContainer, ActionLockConfirmButton, BadgeStatus, Skeleton, EmptyState
│   │   └── layout/                 # AppShell (100dvh), FloatingMenu (RI-002), ShortcutDrawer
│   ├── modules/
│   │   ├── m01-inicial/
│   │   ├── m02-estoque/
│   │   ├── m03-clientes/
│   │   ├── m04-vendas/
│   │   ├── m05-financeiro/
│   │   ├── m06-tarefas/
│   │   ├── m07-servicos/
│   │   ├── m08-fornecedores/
│   │   ├── m09-perfil/
│   │   └── m10-configuracoes/
│   ├── App.tsx
│   └── main.tsx
└── tests/
    ├── unit/                       # Custo médio, estoque mínimo, ID 12 chars, normalização
    ├── integration/                # RPCs Supabase e regras RLS
    └── e2e/                        # Fluxos completos (Playwright)
```

---

## 3. Regras Permanentes para Agentes do Google Antigravity (`ANTIGRAVITY_RULES.md`)

> Cole o conteúdo abaixo no arquivo `ANTIGRAVITY_RULES.md` na raiz do projeto.

### Contexto e Stack
- Projeto: **RAMON BOX STORE** (gestão de varejo + assistência técnica).
- Stack fixa: **React + TypeScript + Vite + Tailwind CSS (PWA)** + **Supabase (PostgreSQL, Auth, RLS, RPCs)**.
- Não instalar frameworks paralelos nem trocar o banco de dados sem aprovação explícita do proprietário.
- Modo **online-first**: cache de leitura via TanStack Query; gravações financeiras, de venda, estoque e OS exigem conexão ativa.

### Padrões de UI/UX (Contratos Rígidos DS-001 a DS-011)
- **Cores (DS-001):** marca `#A67153`, hover `#8C5C42`, danger `#822339`, success `#4F7213`, warning `#B87D20`, canvas `#FAF7F4`, surface `#FFFFFF`, elevated `#FFFDFB`, text primary `#2B211C`, text secondary `#6B5B53`.
- **WCAG AA (RI-001):** nunca comunicar status só por cor; usar sempre **cor + ícone SVG + rótulo textual**.
- **Raio concêntrico (DS-002):** `R_externo = R_interno + padding` (padrão: `12 + 16 = 28px`; compacto: `8 + 12 = 20px`).
- **Bordas alfa (DS-003):** usar `1px solid rgba(43, 33, 28, 0.10)` em repouso e `rgba(166, 113, 83, 0.35)` em foco.
- **Tipografia (DS-004):** fonte `Inter` com `font-variant-numeric: tabular-nums` em valores `R$`, percentuais e IDs de 12 caracteres.
- **Animações GPU (DS-005, DS-010):** animar apenas `transform`, `opacity` e `filter`, respeitando `@media (prefers-reduced-motion: reduce)`.
- **Mobile 100dvh (DS-006):** app root, gaveta e modais full-screen usam `100dvh` e `env(safe-area-inset-bottom)`.
- **Trava de 10s (DS-007 / RN-002):** exclusões críticas usam `ActionLockConfirmButton` (10s inativo + pulso `#822339` ao liberar).
- **Estados obrigatórios:** Loading (Skeleton concêntrico, nunca spinner genérico central), Empty State (ilustração + CTA), Error State (mensagem amigável + "Tentar novamente") e Disabled/Locking State.
- **Ergonomia (DS-011):** touch target mínimo de `44x44px` (`48px` para ações primárias mobile); ações destrutivas fora da thumb zone.

### Regras de Banco, Negócio e Segurança
- **Moeda:** sempre `NUMERIC(12,2)` no PostgreSQL; nunca `FLOAT`/`DOUBLE`.
- **Datas de negócio:** `DATE` para vencimentos, pagamentos, entradas e garantias; `TIMESTAMPTZ` para auditoria.
- **Multi-tenant desde o dia 1 (RNF-003):** toda tabela tem `loja_id NOT NULL` e políticas **RLS** ativas derivadas de `perfis_usuario`.
- **Operações multi-tabela apenas via RPC transacional ACID:**
  - `registrar_venda` / `editar_venda` / `excluir_venda` (RN-010, RN-011, RN-012, RN-014, RN-015, RN-018).
  - `registrar_entrada_estoque` / `editar_entrada_estoque` / `excluir_entrada_estoque` (RN-004, RN-005).
  - `lancar_custo_peca_os` com `UNIQUE(lancamento_custo_id)` para idempotência (RN-020).
  - `arquivar_clientes_inativos` (RN-006) e `excluir_cliente_seguro` com anonimização após 5 anos (RN-008).
- **ID global de 12 caracteres (RN-011 / RN-018):** reservado na tabela `codigos_unicos_documento` (`PRIMARY KEY`), compartilhada entre Vendas e Serviços.
- **Regime de Caixa (RN-016):** Meta Mensal e gráfico de Vendas somam `vendas.valor_total` por `data_venda`; Financeiro (Entradas/PDF) soma somente `lancamentos_financeiros` com `status = 'pago'` por `data_pagamento`.
- **Comprovantes (RF-017, RF-027):** `anotacoes_internas` **nunca** aparecem no PDF/JPEG, no compartilhamento WhatsApp ou em logs.
- **Segredos e LGPD:** nunca commitar `.env`, nunca expor `service_role` no front-end e nunca logar CPF, telefone completo ou anotações internas.
- **Bloqueio de edição destrutiva:** nunca executar `DROP`, `TRUNCATE`, migrações destrutivas ou exclusão de arquivos sem aprovação explícita.

### Critério de Conclusão de Qualquer Tarefa
Uma tarefa só muda para `✅ Concluído` quando: (1) código compila sem erros de TypeScript/ESLint, (2) testes relacionados passam, (3) estados loading/empty/error/lock foram validados em viewport mobile (`390px`) e desktop, e (4) documentação afetada foi atualizada.

---

## 4. Plano de Implementação em Fases (`/plano`)

Execute **uma fase por vez** para evitar conflito entre agentes. Só avance quando os critérios de aceitação da fase atual estiverem verificados.

| Fase | Escopo | Agente responsável | Dependências | Entregáveis e Critérios de Aceitação |
| --- | --- | --- | --- | --- |
| **Fase 0** | Setup do projeto + Design Tokens | Agente Front-end / Arquitetura | Nenhuma | Vite + React + TS + Tailwind + PWA configurados; `tokens.css` (DS-001..DS-004); `AppShell` `100dvh`; `.env.example` e `ANTIGRAVITY_RULES.md`. Build passa limpo. |
| **Fase 1** | Banco de Dados, RLS e RPCs | Agente de Banco / Segurança | Fase 0 | Migrations SQL com todas as tabelas do ER, `NUMERIC(12,2)`, `ON DELETE RESTRICT`, índices parciais (`RN-007`), RLS por `loja_id` e RPCs transacionais (`registrar_venda`, `registrar_entrada_estoque`, `lancar_custo_peca_os`, ID 12 chars). Testes SQL de isolamento e rollback passam. |
| **Fase 2** | Primitivas UI, Auth, M08, M09, M10 | Agente Front-end + Back-end | Fase 1 | Login Supabase Auth; `Card`, `ModalContainer`, `BadgeStatus`, `Skeleton`, `EmptyState`, `ActionLockConfirmButton` (10s), `FloatingMenu` (RI-002), `ShortcutDrawer`; telas `M08` Fornecedores, `M09` Perfil e `M10` Configurações (meta, Instagram, telefone). |
| **Fase 3** | M02 Estoque e M03 Clientes | Agente Front-end + Back-end | Fase 2 | Categorias/subcategorias (bloqueio RN-003), Produtos (1★–4★, garantia RF-014, leitor câmera RF-005), Entradas + custo médio (RN-004/005, 3s mobile / lixeira+modal desktop), alerta estoque baixo (1★ fora), 8 ordenações; Clientes (normalização RN-007, ficha, WhatsApp RN-009, arquivamento 3a, anonimização 5a). |
| **Fase 4** | M04 Vendas, M07 Serviços e Comprovantes | Agente Front-end + Integrações | Fase 3 | Nova Venda multi-item (ID 12 chars, alerta estoque insuficiente RN-014, fiado exige cliente RN-013, garantia congelada RN-010, edição/estorno RN-015); OS com checklist obrigatório, status RN-019, garantia na entrega e botão 1-clique idempotente RN-020; PDF/JPEG + QR Code + Web Share API sem `anotacoes_internas`. |
| **Fase 5** | M05 Financeiro, M06 Tarefas, M01 Inicial e QA | Agente Testes + Segurança + Front-end | Fase 4 | Painel Financeiro (Regime de Caixa RN-016), Contas a Receber/Pagar + despesas avulsas, Cartões (RN-017), Relatórios PDF; Tarefas (`RF-029/030`); Dashboard Inicial (`RF-001` em `%`, `RF-002`, `RF-003`); testes unitários, integração e E2E mobile+desktop; auditoria final de segurança e LGPD. |

---

## 5. Checklist Antes de Publicar em Produção

- [ ] Migrations revisadas e aplicadas no projeto Supabase de produção (sem `seed.sql`).
- [ ] Backup automático diário confirmado no painel do Supabase (RNF-002).
- [ ] Variáveis de ambiente configuradas na hospedagem (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) sem `service_role`.
- [ ] Teste manual em smartphone real (iOS Safari e Android Chrome): `100dvh`, teclado virtual, área segura, compartilhamento JPEG no WhatsApp e leitura de código de barras (HTTPS).
- [ ] Teste de bloqueio de exclusão (RN-002, RN-003, RN-008, RN-017) e ausência de `anotacoes_internas` nos comprovantes.
- [ ] Verificação visual de contraste WCAG AA + dupla codificação (cor + ícone + texto).
