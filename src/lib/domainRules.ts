/**
 * Regras puras de negócio (testáveis sem DOM ou banco).
 * Espelham as regras do PostgreSQL (ANTIGRAVITY_RULES.md).
 */

export type NivelEstoqueStatus = 'normal' | 'alerta' | 'critico' | 'ignorado_1_estrela';

/**
 * RN-001 / D1:
 *   • estoque_minimo = max(0, estrelas - 1)
 *   • Produtos 1★ (mínimo 0) nunca entram no alerta de estoque baixo
 */
export function calcularEstoqueMinimoPorEstrelas(estrelas: number): number {
  const clamped = Math.min(4, Math.max(1, Math.round(estrelas)));
  return clamped - 1;
}

export function classificarNivelEstoque(
  estoqueAtual: number,
  estrelas: number
): NivelEstoqueStatus {
  if (estrelas <= 1) return 'ignorado_1_estrela';
  const minimo = calcularEstoqueMinimoPorEstrelas(estrelas);
  if (estoqueAtual <= minimo) return 'critico';
  if (estoqueAtual === minimo + 1) return 'alerta';
  return 'normal';
}

/**
 * RN-007: Normalização de nome e telefone idêntica às funções SQL
 * public.normalizar_texto e public.normalizar_telefone.
 */
export function normalizarNome(texto: string): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function normalizarTelefone(telefone: string): string {
  return (telefone ?? '').replace(/\D/g, '');
}

/**
 * RN-011 / RN-018: ID global de 12 caracteres
 * Formato: DD + L + D + MM + L + D + L + AA + L
 *   L ∈ RAMONBOXSTORE (conjunto único: RAMONBXSTE)
 *   D ∈ 0-9
 */
export const LETRAS_CODIGO_RAMON_BOX = 'RAMONBXSTE';
export const CODIGO_DOCUMENTO_REGEX =
  /^[0-9]{2}[RAMONBXSTE][0-9][0-9]{2}[RAMONBXSTE][0-9][RAMONBXSTE][0-9]{2}[RAMONBXSTE]$/;

export function isValidCodigoDocumento(codigo: string): boolean {
  return codigo.length === 12 && CODIGO_DOCUMENTO_REGEX.test(codigo);
}

/**
 * RN-005: Custo médio ponderado na entrada de estoque.
 * Quando o estoque anterior é <= 0 (ex.: venda com estoque insuficiente RN-014),
 * o novo custo unitário assume o custo médio para evitar distorção negativa.
 */
export function calcularCustoMedioPonderado(params: {
  estoqueAtual: number;
  custoMedioAtual: number;
  quantidadeEntrada: number;
  custoUnitarioEntrada: number;
}): number {
  const { estoqueAtual, custoMedioAtual, quantidadeEntrada, custoUnitarioEntrada } = params;
  if (quantidadeEntrada <= 0) {
    throw new Error('Quantidade de entrada deve ser maior que zero.');
  }
  if (custoUnitarioEntrada < 0) {
    throw new Error('Custo unitário de entrada não pode ser negativo.');
  }

  if (estoqueAtual <= 0) {
    return Math.round(custoUnitarioEntrada * 100) / 100;
  }

  const novoEstoque = estoqueAtual + quantidadeEntrada;
  const totalValor =
    estoqueAtual * custoMedioAtual + quantidadeEntrada * custoUnitarioEntrada;
  return Math.round((totalValor / novoEstoque) * 100) / 100;
}
