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
