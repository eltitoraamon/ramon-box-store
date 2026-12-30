import { formatCurrencyBRL, normalizeDigits } from './formatters';

export interface DebitoWhatsAppItem {
  descricao: string;
  valor: number;
  dataVencimento?: string | null;
}

/**
 * Formata data ISO (YYYY-MM-DD) para DD/MM/YYYY sem deslocamento de fuso horário.
 */
export function formatDateBR(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function normalizeWhatsAppPhone(phone: string): string {
  const digits = normalizeDigits(phone);
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  return `55${digits}`;
}

function firstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return 'cliente';
  return trimmed.split(/\s+/)[0];
}

/**
 * Gera URL wa.me pronta para revisão humana antes do envio (RN-009).
 * Nunca inclui anotacoes_internas (RF-017 / RF-027 / LGPD).
 */
export function buildWhatsAppUrl(phone: string, message: string): string {
  const waPhone = normalizeWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  return waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

/**
 * Mensagem carinhosa individual para um único débito (RF-012 / RN-009).
 */
export function buildMensagemCobrancaIndividual(params: {
  nomeCliente: string;
  nomeLoja: string;
  item: DebitoWhatsAppItem;
}): string {
  const nome = firstName(params.nomeCliente);
  const vencimento = params.item.dataVencimento
    ? ` (vencimento: ${formatDateBR(params.item.dataVencimento)})`
    : '';

  return [
    `Olá, ${nome}! Tudo bem por aí? 😊`,
    '',
    `Passando com carinho aqui da *${params.nomeLoja}* para lembrar sobre um valor em aberto na sua conta:`,
    `• ${params.item.descricao}: *${formatCurrencyBRL(params.item.valor)}*${vencimento}`,
    '',
    'Se já tiver efetuado o pagamento, é só desconsiderar esta mensagem e nos avisar para atualizarmos aqui. Qualquer dúvida, estamos à disposição! 💛',
  ].join('\n');
}

/**
 * Mensagem carinhosa consolidada com todos os débitos e total (RF-012 / RN-009).
 */
export function buildMensagemCobrancaConsolidada(params: {
  nomeCliente: string;
  nomeLoja: string;
  itens: DebitoWhatsAppItem[];
}): string {
  const nome = firstName(params.nomeCliente);
  const total = params.itens.reduce((acc, item) => acc + item.valor, 0);

  const linhasItens = params.itens.map((item) => {
    const venc = item.dataVencimento ? ` — venc. ${formatDateBR(item.dataVencimento)}` : '';
    return `• ${item.descricao}: *${formatCurrencyBRL(item.valor)}*${venc}`;
  });

  return [
    `Olá, ${nome}! Tudo bem com você? 😊`,
    '',
    `Aqui é da *${params.nomeLoja}*. Passando com carinho para compartilhar o resumo dos valores em aberto na sua conta:`,
    '',
    ...linhasItens,
    '',
    `*Total pendente: ${formatCurrencyBRL(total)}*`,
    '',
    'Se precisar combinar a melhor forma de pagamento ou se já quitou algum item, é só responder por aqui. Obrigado pela confiança de sempre! 💛',
  ].join('\n');
}

/**
 * Saudação simples para abrir conversa com o cliente (RF-011).
 */
export function buildMensagemContatoSimples(nomeCliente: string, nomeLoja: string): string {
  return `Olá, ${firstName(nomeCliente)}! Tudo bem? Aqui é da *${nomeLoja}*. 😊`;
}
