# RAMON BOX STORE

Sistema de gestão de varejo e assistência técnica.

- **Stack:** React + TypeScript + Vite + Tailwind CSS (PWA online-first) + Supabase (PostgreSQL, Auth, RLS, RPCs)
- **Idioma:** Português do Brasil (`pt-BR`)
- **Status atual:** Fase 0 (Setup do projeto, tokens de design e `AppShell` base)

## Requisitos

- Node.js 18+ (compatível com a configuração atual)
- npm

## Configuração inicial

1. Copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
2. Instale as dependências:
   ```bash
   npm install
   ```
3. Inicie o servidor de desenvolvimento:
   ```bash
   npm run dev
   ```
4. Gere o build de produção:
   ```bash
   npm run build
   ```

## Documentação e regras

- Blueprint oficial: `ramon_box_store_antigravity_plano_e_regras.md`
- Regras permanentes para agentes: `ANTIGRAVITY_RULES.md`
