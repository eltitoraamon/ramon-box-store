-- ============================================================================
-- RAMON BOX STORE — Migration 005: Ajustes Aditivos Fase 4 (M04 Vendas e M07 OS)
-- ============================================================================
-- Migration aditiva e não destrutiva:
--   • vendas: acrescimo, valor_pago, parcelas e servicos_avulsos (RF-016 / RF-017)
--   • ordens_servico: cor_aparelho e estado_fisico (RF-026 / RF-027)
--   • os_servicos_itens: possui_garantia, dias_garantia e data_compra_peca (RF-026)
-- ============================================================================

ALTER TABLE public.vendas
  ADD COLUMN IF NOT EXISTS acrescimo numeric(12,2) NOT NULL DEFAULT 0.00
    CHECK (acrescimo >= 0),
  ADD COLUMN IF NOT EXISTS valor_pago numeric(12,2) NOT NULL DEFAULT 0.00
    CHECK (valor_pago >= 0),
  ADD COLUMN IF NOT EXISTS parcelas jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS servicos_avulsos jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.ordens_servico
  ADD COLUMN IF NOT EXISTS cor_aparelho text,
  ADD COLUMN IF NOT EXISTS estado_fisico text;

ALTER TABLE public.os_servicos_itens
  ADD COLUMN IF NOT EXISTS possui_garantia boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dias_garantia integer NOT NULL DEFAULT 0
    CHECK (dias_garantia >= 0),
  ADD COLUMN IF NOT EXISTS data_compra_peca date;
