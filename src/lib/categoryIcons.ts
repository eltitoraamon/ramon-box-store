import {
  BatteryCharging,
  Cable,
  Camera,
  Cpu,
  Headphones,
  Monitor,
  Package,
  ShieldCheck,
  Smartphone,
  Speaker,
  Tag,
  Watch,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export interface CategoryIconOption {
  key: string;
  label: string;
  icon: LucideIcon;
}

/**
 * Conjunto de ícones padronizados DS-009 para Categorias e Subcategorias (RF-004).
 */
export const CATEGORY_ICONS: readonly CategoryIconOption[] = [
  { key: 'package', label: 'Caixa / Geral', icon: Package },
  { key: 'smartphone', label: 'Celulares', icon: Smartphone },
  { key: 'headphones', label: 'Fones', icon: Headphones },
  { key: 'cable', label: 'Cabos', icon: Cable },
  { key: 'battery', label: 'Baterias / Fontes', icon: BatteryCharging },
  { key: 'shield', label: 'Películas / Capas', icon: ShieldCheck },
  { key: 'cpu', label: 'Componentes', icon: Cpu },
  { key: 'wrench', label: 'Peças / Reparo', icon: Wrench },
  { key: 'speaker', label: 'Áudio / Caixas', icon: Speaker },
  { key: 'watch', label: 'Smartwatch', icon: Watch },
  { key: 'camera', label: 'Câmeras', icon: Camera },
  { key: 'monitor', label: 'Telas', icon: Monitor },
  { key: 'tag', label: 'Promoções / Outros', icon: Tag },
] as const;

export function getCategoryIcon(key?: string | null): LucideIcon {
  const found = CATEGORY_ICONS.find((item) => item.key === key);
  return found?.icon ?? Package;
}

/**
 * RN-001 / D1:
 *   • estoque_minimo = max(0, estrelas - 1)
 *   • 1★ (mínimo 0) nunca entra no alerta de estoque baixo
 *   • 2★–4★: crítico em <= mínimo; alerta em mínimo + 1
 */
export function calcularEstoqueMinimoPorEstrelas(estrelas: number): number {
  const clamped = Math.min(4, Math.max(1, Math.round(estrelas)));
  return clamped - 1;
}

export type NivelEstoqueStatus = 'normal' | 'alerta' | 'critico' | 'ignorado_1_estrela';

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
