import {
  CheckSquare,
  Home,
  Package,
  Settings,
  ShoppingBag,
  Truck,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export type AppRoute =
  | 'm01'
  | 'm02'
  | 'm03'
  | 'm04'
  | 'm05'
  | 'm06'
  | 'm07'
  | 'm08'
  | 'm09'
  | 'm10';

export interface ModuleDefinition {
  id: AppRoute;
  code: string;
  label: string;
  description: string;
  icon: LucideIcon;
  available: boolean;
  phaseLabel?: string;
}

/**
 * Catálogo de navegação para o menu lateral.
 * Perfil foi incorporado dentro de Configurações.
 */
export const APP_MODULES: readonly ModuleDefinition[] = [
  {
    id: 'm01',
    code: '',
    label: 'Início',
    description: 'Meta mensal, tarefas e contas do dia',
    icon: Home,
    available: true,
  },
  {
    id: 'm02',
    code: '',
    label: 'Estoque',
    description: 'Produtos, categorias e entradas',
    icon: Package,
    available: true,
  },
  {
    id: 'm03',
    code: '',
    label: 'Clientes',
    description: 'Cadastro, histórico e WhatsApp',
    icon: Users,
    available: true,
  },
  {
    id: 'm04',
    code: '',
    label: 'Vendas',
    description: 'Nova venda e comprovantes',
    icon: ShoppingBag,
    available: true,
  },
  {
    id: 'm05',
    code: '',
    label: 'Financeiro',
    description: 'Fluxo de caixa, contas, cartões e metas',
    icon: Wallet,
    available: true,
  },
  {
    id: 'm06',
    code: '',
    label: 'Tarefas',
    description: 'Pendências e lembretes da loja',
    icon: CheckSquare,
    available: true,
  },
  {
    id: 'm07',
    code: '',
    label: 'Serviços / OS',
    description: 'Ordens de serviço e garantias',
    icon: Wrench,
    available: true,
  },
  {
    id: 'm08',
    code: '',
    label: 'Fornecedores',
    description: 'Listar, cadastrar, editar e inativar',
    icon: Truck,
    available: true,
  },
  {
    id: 'm10',
    code: '',
    label: 'Configurações',
    description: 'Dados da loja, perfil e backup',
    icon: Settings,
    available: true,
  },
] as const;

export function getModuleById(id: AppRoute): ModuleDefinition {
  return APP_MODULES.find((item) => item.id === id) ?? APP_MODULES[0];
}