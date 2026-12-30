import { formatCurrencyBRL, normalizeInstagramUrl } from './formatters';
import { buildWhatsAppUrl, formatDateBR } from './whatsapp';

export interface LojaComprovanteInfo {
  nome: string;
  telefone?: string | null;
  instagram?: string | null;
  endereco?: string | null;
}

export interface ClienteComprovanteInfo {
  nome: string;
  telefone?: string | null;
  cpfCnpj?: string | null;
}

export interface ComprovanteVendaItem {
  descricao: string;
  quantidade: number;
  precoUnitario: number;
  valorTotal: number;
  possuiGarantia: boolean;
  diasGarantia: number;
  dataFimGarantia?: string | null;
}

export interface ComprovanteParcela {
  numero: number;
  valor: number;
  vencimento: string;
  pago?: boolean;
}

/**
 * Contrato estrito: anotações internas NUNCA fazem parte deste tipo.
 * Apenas observacaoCliente é permitida nos documentos enviados ao cliente.
 */
export interface ComprovanteVendaData {
  tipo: 'venda';
  codigo: string;
  dataEmissao: string;
  loja: LojaComprovanteInfo;
  cliente?: ClienteComprovanteInfo | null;
  itens: ComprovanteVendaItem[];
  subtotal: number;
  desconto: number;
  acrescimo: number;
  valorTotal: number;
  formaPagamentoLabel: string;
  valorPago: number;
  saldoRestante: number;
  parcelas?: ComprovanteParcela[];
  observacaoCliente?: string | null;
}

export interface ComprovanteDebitoItem {
  codigo?: string | null;
  titulo: string;
  subtitulo?: string | null;
  dataCompra: string;
  dataVencimento?: string | null;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  status: 'pendente' | 'vencido';
}

export interface ComprovanteDebitosData {
  tipo: 'debitos';
  codigo: string;
  dataEmissao: string;
  loja: LojaComprovanteInfo;
  cliente: ClienteComprovanteInfo;
  itens: ComprovanteDebitoItem[];
  totalPendente: number;
  valorPago?: number;
  observacaoCliente?: string | null;
}

export interface ComprovanteOSItem {
  descricao: string;
  tipoLabel: string;
  quantidade: number;
  valorTotal: number;
  possuiGarantia: boolean;
  diasGarantia: number;
}

export interface ComprovanteOSData {
  tipo: 'os';
  codigo: string;
  dataEmissao: string;
  loja: LojaComprovanteInfo;
  cliente: ClienteComprovanteInfo;
  statusLabel: string;
  dataPrevisao?: string | null;
  dataEntrega?: string | null;
  aparelho: {
    modelo: string;
    cor?: string | null;
    estadoFisico?: string | null;
    numeroSerie?: string | null;
    checklist: {
      chip: boolean;
      cartaoMemoria: boolean;
      capa: boolean;
    };
    relatoCliente: string;
  };
  itens: ComprovanteOSItem[];
  subtotal: number;
  desconto: number;
  valorTotal: number;
  garantiaGlobalDias?: number;
  dataFimGarantiaGlobal?: string | null;
  observacaoCliente?: string | null;
}

export type ComprovanteData =
  | ComprovanteVendaData
  | ComprovanteOSData
  | ComprovanteDebitosData;

// Proporção vertical 9:16 em alta nitidez para WhatsApp (540x960 * 2 = 1080x1920px)
const BASE_WIDTH = 540;
const BASE_MIN_HEIGHT = 960;
const SCALE = 2;
const OUTER_PAD = 20;
const CARD_PAD = 16;
const CONTENT_W = BASE_WIDTH - OUTER_PAD * 2; // 500
const INNER_W = CONTENT_W - CARD_PAD * 2; // 468
const CARD_RADIUS = 20;
const INNER_RADIUS = 10;

const COLORS = {
  canvas: '#FAF7F4',
  surface: '#FFFFFF',
  subtle: '#F6F1EC',
  brand: '#A67153',
  brandSoft: 'rgba(166, 113, 83, 0.12)',
  brandHover: '#8C5C42',
  textPrimary: '#2B211C',
  textSecondary: '#6B5B53',
  border: 'rgba(43, 33, 28, 0.10)',
  borderStrong: 'rgba(43, 33, 28, 0.16)',
  success: '#4F7213',
  successSoft: 'rgba(79, 114, 19, 0.10)',
  danger: '#822339',
  dangerSoft: 'rgba(130, 35, 57, 0.10)',
  white: '#FFFFFF',
};

const FONT = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const paragraphs = cleaned.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fillCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = CARD_RADIUS,
  bg = COLORS.surface,
  borderColor = COLORS.border
) {
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawBoxLogo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  drawRoundedRect(ctx, x, y, size, size, 12);
  ctx.fillStyle = COLORS.brand;
  ctx.fill();

  // Cubo simples vetorial centralizado
  const cx = x + size / 2;
  const cy = y + size / 2;
  const s = size * 0.28;
  ctx.strokeStyle = COLORS.white;
  ctx.lineWidth = 1.9;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Topo (losango)
  ctx.beginPath();
  ctx.moveTo(cx, cy - s);
  ctx.lineTo(cx + s, cy - s * 0.45);
  ctx.lineTo(cx, cy + s * 0.1);
  ctx.lineTo(cx - s, cy - s * 0.45);
  ctx.closePath();
  ctx.stroke();

  // Laterais
  ctx.beginPath();
  ctx.moveTo(cx - s, cy - s * 0.45);
  ctx.lineTo(cx - s, cy + s * 0.48);
  ctx.lineTo(cx, cy + s);
  ctx.lineTo(cx + s, cy + s * 0.48);
  ctx.lineTo(cx + s, cy - s * 0.45);
  ctx.moveTo(cx, cy + s * 0.1);
  ctx.lineTo(cx, cy + s);
  ctx.stroke();
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  label: string,
  rightX: number,
  topY: number,
  bg: string,
  fg: string,
  align: 'left' | 'right' = 'right',
  icon: 'check' | 'alert' | 'clock' | 'none' = 'none'
): number {
  ctx.font = `600 9.5px ${FONT}`;
  const textW = ctx.measureText(label).width;
  const iconSpace = icon === 'none' ? 0 : 12;
  const padX = 8;
  const h = 20;
  const w = textW + iconSpace + padX * 2;
  const x = align === 'right' ? rightX - w : rightX;

  drawRoundedRect(ctx, x, topY, w, h, 8);
  ctx.fillStyle = bg;
  ctx.fill();

  let tx = x + padX;
  const cy = topY + h / 2;

  if (icon === 'check') {
    ctx.strokeStyle = fg;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(tx, cy);
    ctx.lineTo(tx + 2.8, cy + 2.8);
    ctx.lineTo(tx + 7.5, cy - 2.8);
    ctx.stroke();
    tx += iconSpace;
  } else if (icon === 'alert') {
    ctx.strokeStyle = fg;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(tx + 4, cy, 4.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tx + 4, cy - 2);
    ctx.lineTo(tx + 4, cy + 0.5);
    ctx.moveTo(tx + 4, cy + 2.1);
    ctx.lineTo(tx + 4, cy + 2.3);
    ctx.stroke();
    tx += iconSpace;
  } else if (icon === 'clock') {
    ctx.strokeStyle = fg;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(tx + 4, cy, 4.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tx + 4, cy - 2.2);
    ctx.lineTo(tx + 4, cy);
    ctx.lineTo(tx + 5.8, cy + 1);
    ctx.stroke();
    tx += iconSpace;
  }

  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, tx, cy + 0.5);

  return w;
}

function drawSmallText(
  ctx: CanvasRenderingContext2D,
  str: string,
  x: number,
  y: number,
  font: string,
  color: string,
  align: CanvasTextAlign = 'left',
  baseline: CanvasTextBaseline = 'top'
) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
}

async function loadQrImage(instagram?: string | null): Promise<HTMLImageElement | null> {
  const url = instagram ? normalizeInstagramUrl(instagram) : '';
  if (!url) return null;

  try {
    const { default: QRCode } = await import('qrcode');
    const dataUrl = await QRCode.toDataURL(url, {
      margin: 1,
      width: 240,
      color: {
        dark: COLORS.textPrimary,
        light: COLORS.surface,
      },
    });
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  } catch {
    return null;
  }
}

function getEmissaoDateTimeLabel(dataEmissao: string): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${formatDateBR(dataEmissao)} às ${hh}:${mm}`;
}

/**
 * Renderiza o comprovante/relatório em formato vertical 9:16 (1080x1920px).
 * Se houver muitos itens, a altura se expande proporcionalmente para evitar cortes.
 * Nunca inclui anotações internas.
 */
export async function renderComprovanteCanvas(
  data: ComprovanteData
): Promise<HTMLCanvasElement> {
  const qrImg = await loadQrImage(data.loja.instagram);

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) {
    throw new Error('Canvas 2D indisponível neste navegador.');
  }

  const runDraw = (ctx: CanvasRenderingContext2D, draw: boolean, totalH: number): number => {
    const gap = 12;
    let y = OUTER_PAD;

    // 1. Cabeçalho principal (logo + loja à esquerda | título + badge à direita)
    const headerH = 74;
    if (draw) {
      fillCard(ctx, OUTER_PAD, y, CONTENT_W, headerH, CARD_RADIUS, COLORS.surface);
      drawBoxLogo(ctx, OUTER_PAD + 14, y + 17, 40);
      drawSmallText(
        ctx,
        (data.loja.nome || 'RAMON BOX STORE').toUpperCase(),
        OUTER_PAD + 64,
        y + 19,
        `700 14.5px ${FONT}`,
        COLORS.textPrimary
      );
      drawSmallText(
        ctx,
        'Gestão & Assistência Técnica • Atendimento',
        OUTER_PAD + 64,
        y + 40,
        `400 10px ${FONT}`,
        COLORS.textSecondary
      );

      const docTitle =
        data.tipo === 'venda'
          ? 'COMPROVANTE DE VENDA'
          : data.tipo === 'debitos'
            ? 'RELATÓRIO DE DÉBITOS'
            : 'ORDEM DE SERVIÇO';
      drawSmallText(
        ctx,
        docTitle,
        OUTER_PAD + CONTENT_W - 14,
        y + 19,
        `700 11px ${FONT}`,
        COLORS.brand,
        'right'
      );

      if (data.tipo === 'venda') {
        const quitado = data.saldoRestante <= 0.01;
        drawBadge(
          ctx,
          quitado ? 'Venda Realizada' : 'Pagamento Parcial',
          OUTER_PAD + CONTENT_W - 14,
          y + 39,
          quitado ? COLORS.successSoft : COLORS.dangerSoft,
          quitado ? COLORS.success : COLORS.danger,
          'right',
          quitado ? 'check' : 'alert'
        );
      } else if (data.tipo === 'debitos') {
        const hasVencido = data.itens.some((i) => i.status === 'vencido');
        drawBadge(
          ctx,
          hasVencido ? 'Contém Vencido' : 'Em Aberto',
          OUTER_PAD + CONTENT_W - 14,
          y + 39,
          hasVencido ? COLORS.dangerSoft : COLORS.brandSoft,
          hasVencido ? COLORS.danger : COLORS.brand,
          'right',
          hasVencido ? 'alert' : 'clock'
        );
      } else {
        drawBadge(
          ctx,
          data.statusLabel,
          OUTER_PAD + CONTENT_W - 14,
          y + 39,
          COLORS.brandSoft,
          COLORS.brand,
          'right',
          'clock'
        );
      }
    }
    y += headerH + 8;

    // 2. Faixa de metadados (ID • Data • Status)
    const metaH = 34;
    if (draw) {
      fillCard(ctx, OUTER_PAD, y, CONTENT_W, metaH, 12, COLORS.subtle, COLORS.border);
      const statusText =
        data.tipo === 'venda'
          ? data.saldoRestante <= 0.01
            ? 'Pago'
            : 'Parcial'
          : data.tipo === 'debitos'
            ? data.itens.some((i) => i.status === 'vencido')
              ? 'Vencido'
              : 'Pendente'
            : data.statusLabel;

      const metaLine = `ID: ${data.codigo}   •   Data: ${formatDateBR(data.dataEmissao)}   •   Status: ${statusText}`;
      drawSmallText(
        ctx,
        metaLine,
        BASE_WIDTH / 2,
        y + metaH / 2 + 0.5,
        `600 10.5px ${FONT}`,
        COLORS.textPrimary,
        'center',
        'middle'
      );
    }
    y += metaH + gap;

    // 3. Card Cliente
    const cliNome = data.cliente?.nome || 'Consumidor não identificado';
    const cliExtra = [
      data.cliente?.telefone ? `Tel: ${data.cliente.telefone}` : null,
      data.cliente?.cpfCnpj ? `CPF/CNPJ: ${data.cliente.cpfCnpj}` : null,
    ]
      .filter(Boolean)
      .join('  •  ');
    const cliCardH = cliExtra ? 72 : 56;
    if (draw) {
      fillCard(ctx, OUTER_PAD, y, CONTENT_W, cliCardH, CARD_RADIUS, COLORS.surface);
      drawSmallText(
        ctx,
        'CLIENTE',
        OUTER_PAD + CARD_PAD,
        y + 13,
        `700 9.5px ${FONT}`,
        COLORS.brand
      );
      drawSmallText(
        ctx,
        cliNome,
        OUTER_PAD + CARD_PAD,
        y + 28,
        `700 13.5px ${FONT}`,
        COLORS.textPrimary
      );
      if (cliExtra) {
        drawSmallText(
          ctx,
          cliExtra,
          OUTER_PAD + CARD_PAD,
          y + 48,
          `400 10.5px ${FONT}`,
          COLORS.textSecondary
        );
      }

      if (data.tipo === 'debitos') {
        const countLabel = `Total: ${data.itens.length} ${data.itens.length === 1 ? 'débito' : 'débitos'} em aberto`;
        const hasVencido = data.itens.some((i) => i.status === 'vencido');
        drawBadge(
          ctx,
          countLabel,
          OUTER_PAD + CONTENT_W - CARD_PAD,
          y + 14,
          hasVencido ? COLORS.dangerSoft : COLORS.brandSoft,
          hasVencido ? COLORS.danger : COLORS.brand,
          'right',
          hasVencido ? 'alert' : 'clock'
        );
      } else {
        drawBadge(
          ctx,
          'Atendimento Presencial',
          OUTER_PAD + CONTENT_W - CARD_PAD,
          y + 14,
          COLORS.subtle,
          COLORS.textSecondary,
          'right',
          'none'
        );
      }
    }
    y += cliCardH + gap;

    // 4. Conteúdo principal por tipo
    if (data.tipo === 'venda') {
      // Calcula altura interna do card de itens
      const startItemsCardY = y;
      let iy = y + CARD_PAD;
      iy += 20; // título DETALHAMENTO DOS ITENS
      iy += 22; // cabeçalho tabela

      // Colunas na largura útil de 468px:
      // ITEM (0..186) | QTD (208) | UNIT (280) | TOTAL (365) | STATUS (468)
      const colItemX = OUTER_PAD + CARD_PAD;
      const colQtdX = colItemX + 204;
      const colUnitX = colItemX + 276;
      const colTotX = colItemX + 356;
      const colStatusRight = OUTER_PAD + CONTENT_W - CARD_PAD;

      const measuredItems: Array<{
        item: ComprovanteVendaItem;
        descLines: string[];
        rowH: number;
      }> = [];

      ctx.font = `600 11px ${FONT}`;
      for (const item of data.itens) {
        const descLines = wrapText(ctx, item.descricao, 184);
        const hasG = item.possuiGarantia && item.diasGarantia > 0;
        const rowH = Math.max(30, descLines.length * 14 + (hasG ? 15 : 0) + 12);
        measuredItems.push({ item, descLines, rowH });
        iy += rowH;
      }

      iy += 10; // divisor
      iy += 18; // subtotal
      if (data.desconto > 0) iy += 18;
      if (data.acrescimo > 0) iy += 18;
      iy += 28; // TOTAL DA VENDA
      const itemsCardH = iy - startItemsCardY + 12;

      if (draw) {
        fillCard(ctx, OUTER_PAD, startItemsCardY, CONTENT_W, itemsCardH, CARD_RADIUS, COLORS.surface);
        let dy = startItemsCardY + CARD_PAD;
        drawSmallText(ctx, 'DETALHAMENTO DOS ITENS', colItemX, dy, `700 10px ${FONT}`, COLORS.brand);
        dy += 20;

        // Cabeçalho tabela
        drawRoundedRect(ctx, colItemX - 4, dy - 3, INNER_W + 8, 20, 6);
        ctx.fillStyle = COLORS.subtle;
        ctx.fill();
        drawSmallText(ctx, 'ITEM / GARANTIA', colItemX, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary);
        drawSmallText(ctx, 'QTD', colQtdX, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary, 'center');
        drawSmallText(ctx, 'UNIT.', colUnitX, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary, 'right');
        drawSmallText(ctx, 'TOTAL', colTotX, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary, 'right');
        drawSmallText(ctx, 'STATUS', colStatusRight, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary, 'right');
        dy += 22;

        const quitado = data.saldoRestante <= 0.01;
        for (let idx = 0; idx < measuredItems.length; idx += 1) {
          const { item, descLines, rowH } = measuredItems[idx];
          const ry = dy + 5;

          let lineY = ry;
          for (const dl of descLines) {
            drawSmallText(ctx, dl, colItemX, lineY, `600 11px ${FONT}`, COLORS.textPrimary);
            lineY += 14;
          }
          if (item.possuiGarantia && item.diasGarantia > 0) {
            const gTxt = item.dataFimGarantia
              ? `Garantia: ${item.diasGarantia} dias (até ${formatDateBR(item.dataFimGarantia)})`
              : `Garantia: ${item.diasGarantia} dias`;
            drawSmallText(ctx, gTxt, colItemX, lineY + 1, `500 9.5px ${FONT}`, COLORS.success);
          }

          drawSmallText(ctx, String(item.quantidade), colQtdX, ry, `500 10.5px ${FONT}`, COLORS.textSecondary, 'center');
          drawSmallText(ctx, formatCurrencyBRL(item.precoUnitario), colUnitX, ry, `500 10px ${FONT}`, COLORS.textSecondary, 'right');
          drawSmallText(ctx, formatCurrencyBRL(item.valorTotal), colTotX, ry, `700 10.5px ${FONT}`, COLORS.textPrimary, 'right');
          drawBadge(
            ctx,
            quitado ? 'Pago' : 'Parcial',
            colStatusRight,
            ry - 2,
            quitado ? COLORS.successSoft : COLORS.brandSoft,
            quitado ? COLORS.success : COLORS.brand,
            'right',
            quitado ? 'check' : 'clock'
          );

          dy += rowH;
          if (idx < measuredItems.length - 1) {
            ctx.strokeStyle = COLORS.border;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(colItemX, dy);
            ctx.lineTo(colStatusRight, dy);
            ctx.stroke();
          }
        }

        // Linha divisória antes do resumo
        ctx.strokeStyle = COLORS.borderStrong;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(colItemX, dy + 4);
        ctx.lineTo(colStatusRight, dy + 4);
        ctx.stroke();
        dy += 12;

        const sumRow = (label: string, val: string, bold = false, color = COLORS.textPrimary) => {
          drawSmallText(
            ctx,
            label,
            colTotX - 110,
            dy,
            `${bold ? 700 : 500} ${bold ? 12 : 10.5}px ${FONT}`,
            bold ? color : COLORS.textSecondary
          );
          drawSmallText(
            ctx,
            val,
            colStatusRight,
            dy,
            `${bold ? 700 : 600} ${bold ? 14 : 10.5}px ${FONT}`,
            color,
            'right'
          );
          dy += bold ? 24 : 18;
        };

        sumRow('Subtotal', formatCurrencyBRL(data.subtotal));
        if (data.desconto > 0) {
          sumRow('Desconto', `- ${formatCurrencyBRL(data.desconto)}`, false, COLORS.success);
        }
        if (data.acrescimo > 0) {
          sumRow('Acréscimo', `+ ${formatCurrencyBRL(data.acrescimo)}`, false, COLORS.brandHover);
        }
        sumRow('TOTAL DA VENDA', formatCurrencyBRL(data.valorTotal), true, COLORS.textPrimary);
      }

      y += itemsCardH + gap;

      // 5. Seção SITUAÇÃO DO PAGAMENTO (3 cards lado a lado)
      const payLabelH = 18;
      const payCardH = 68;
      if (draw) {
        drawSmallText(
          ctx,
          'SITUAÇÃO DO PAGAMENTO',
          OUTER_PAD + 4,
          y,
          `700 10px ${FONT}`,
          COLORS.brand
        );
        const py = y + payLabelH;
        const cGap = 8;
        const cw = (CONTENT_W - cGap * 2) / 3;
        const quitado = data.saldoRestante <= 0.01;

        // Card 1: Forma de pagamento
        fillCard(ctx, OUTER_PAD, py, cw, payCardH, 14, COLORS.surface);
        drawSmallText(ctx, 'Forma de pagamento', OUTER_PAD + 10, py + 14, `500 9.5px ${FONT}`, COLORS.textSecondary);
        const fpLines = wrapText(ctx, data.formaPagamentoLabel, cw - 20);
        drawSmallText(ctx, fpLines[0] || data.formaPagamentoLabel, OUTER_PAD + 10, py + 34, `700 12px ${FONT}`, COLORS.textPrimary);

        // Card 2: Valor pago
        const c2x = OUTER_PAD + cw + cGap;
        fillCard(ctx, c2x, py, cw, payCardH, 14, COLORS.surface);
        drawSmallText(ctx, 'Valor Pago', c2x + 10, py + 14, `500 9.5px ${FONT}`, COLORS.textSecondary);
        drawSmallText(ctx, formatCurrencyBRL(data.valorPago), c2x + 10, py + 34, `700 13.5px ${FONT}`, COLORS.success);

        // Card 3: Destaque (TOTAL PAGO ou SALDO RESTANTE)
        const c3x = c2x + cw + cGap;
        const destBg = quitado ? COLORS.success : COLORS.danger;
        drawRoundedRect(ctx, c3x, py, cw, payCardH, 14);
        ctx.fillStyle = destBg;
        ctx.fill();
        drawSmallText(
          ctx,
          quitado ? 'TOTAL PAGO' : 'SALDO RESTANTE',
          c3x + 10,
          py + 14,
          `700 9px ${FONT}`,
          'rgba(255,255,255,0.88)'
        );
        drawSmallText(
          ctx,
          formatCurrencyBRL(quitado ? data.valorPago : data.saldoRestante),
          c3x + 10,
          py + 34,
          `700 14px ${FONT}`,
          COLORS.white
        );
      }
      y += payLabelH + payCardH + gap;
    } else if (data.tipo === 'debitos') {
      // Relatório de Débitos Pendentes
      const startItemsCardY = y;
      let iy = y + CARD_PAD;
      iy += 20; // título
      iy += 22; // cabeçalho tabela

      // Colunas na largura útil de 468px:
      // ITEM/CÓDIGO (0..210) | DATAS (220..326) | QTD (344) | TOTAL (405) | STATUS (468)
      const colItemX = OUTER_PAD + CARD_PAD;
      const colDatasX = colItemX + 214;
      const colQtdX = colItemX + 332;
      const colTotX = colItemX + 392;
      const colStatusRight = OUTER_PAD + CONTENT_W - CARD_PAD;

      const measuredDebitos: Array<{
        item: ComprovanteDebitoItem;
        titleLines: string[];
        rowH: number;
      }> = [];

      ctx.font = `700 10.5px ${FONT}`;
      for (const item of data.itens) {
        const titleLines = wrapText(ctx, item.titulo, 200);
        const badgeH = item.codigo ? 19 : 0;
        const subH = item.subtitulo ? 13 : 0;
        const leftH = badgeH + titleLines.length * 13.5 + subH;
        const rightH = 34; // 2 linhas de datas
        const rowH = Math.max(leftH, rightH) + 14;
        measuredDebitos.push({ item, titleLines, rowH });
        iy += rowH;
      }

      iy += 8;
      iy += 26; // total pendente dentro do card
      const itemsCardH = iy - startItemsCardY + 10;

      if (draw) {
        fillCard(ctx, OUTER_PAD, startItemsCardY, CONTENT_W, itemsCardH, CARD_RADIUS, COLORS.surface);
        let dy = startItemsCardY + CARD_PAD;
        drawSmallText(ctx, 'DETALHAMENTO DOS DÉBITOS', colItemX, dy, `700 10px ${FONT}`, COLORS.brand);
        dy += 20;

        // Cabeçalho tabela
        drawRoundedRect(ctx, colItemX - 4, dy - 3, INNER_W + 8, 20, 6);
        ctx.fillStyle = COLORS.subtle;
        ctx.fill();
        drawSmallText(ctx, 'ITEM / CÓDIGO', colItemX, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary);
        drawSmallText(ctx, 'DATAS', colDatasX, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary);
        drawSmallText(ctx, 'QTD', colQtdX, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary, 'center');
        drawSmallText(ctx, 'TOTAL', colTotX, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary, 'right');
        drawSmallText(ctx, 'STATUS', colStatusRight, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary, 'right');
        dy += 22;

        for (let idx = 0; idx < measuredDebitos.length; idx += 1) {
          const { item, titleLines, rowH } = measuredDebitos[idx];
          const ry = dy + 6;
          let ly = ry;

          if (item.codigo) {
            ctx.font = `700 8.5px ${FONT}`;
            const cw = ctx.measureText(item.codigo).width + 10;
            drawRoundedRect(ctx, colItemX, ly, cw, 15, 5);
            ctx.fillStyle = COLORS.subtle;
            ctx.fill();
            drawSmallText(ctx, item.codigo, colItemX + 5, ly + 3.5, `700 8.5px ${FONT}`, COLORS.brandHover);
            ly += 19;
          }

          for (const tl of titleLines) {
            drawSmallText(ctx, tl, colItemX, ly, `700 10.5px ${FONT}`, COLORS.textPrimary);
            ly += 13.5;
          }
          if (item.subtitulo) {
            drawSmallText(ctx, item.subtitulo, colItemX, ly + 1, `400 9.5px ${FONT}`, COLORS.textSecondary);
          }

          // Datas empilhadas
          drawSmallText(
            ctx,
            `Compra: ${formatDateBR(item.dataCompra)}`,
            colDatasX,
            ry + 2,
            `500 9px ${FONT}`,
            COLORS.textSecondary
          );
          drawSmallText(
            ctx,
            `Venc.: ${item.dataVencimento ? formatDateBR(item.dataVencimento) : 'A combinar'}`,
            colDatasX,
            ry + 16,
            `600 9px ${FONT}`,
            item.status === 'vencido' ? COLORS.danger : COLORS.textPrimary
          );

          drawSmallText(ctx, String(item.quantidade), colQtdX, ry + 6, `500 10px ${FONT}`, COLORS.textSecondary, 'center');
          drawSmallText(
            ctx,
            formatCurrencyBRL(item.valorTotal),
            colTotX,
            ry + 6,
            `700 10.5px ${FONT}`,
            COLORS.textPrimary,
            'right'
          );

          const isVenc = item.status === 'vencido';
          drawBadge(
            ctx,
            isVenc ? 'Vencido' : 'Pendente',
            colStatusRight,
            ry + 3,
            isVenc ? COLORS.dangerSoft : COLORS.brandSoft,
            isVenc ? COLORS.danger : COLORS.brand,
            'right',
            isVenc ? 'alert' : 'clock'
          );

          dy += rowH;
          if (idx < measuredDebitos.length - 1) {
            ctx.strokeStyle = COLORS.border;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(colItemX, dy);
            ctx.lineTo(colStatusRight, dy);
            ctx.stroke();
          }
        }

        // Resumo do total pendente no final do card
        ctx.strokeStyle = COLORS.borderStrong;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(colItemX, dy + 4);
        ctx.lineTo(colStatusRight, dy + 4);
        ctx.stroke();
        dy += 12;

        drawSmallText(
          ctx,
          'TOTAL EM ABERTO',
          colTotX - 110,
          dy + 1,
          `700 11.5px ${FONT}`,
          COLORS.danger
        );
        drawSmallText(
          ctx,
          formatCurrencyBRL(data.totalPendente),
          colStatusRight,
          dy - 1,
          `700 14px ${FONT}`,
          COLORS.danger,
          'right'
        );
      }

      y += itemsCardH + gap;

      // 5. Seção SITUAÇÃO FINANCEIRA (3 cards lado a lado)
      const payLabelH = 18;
      const payCardH = 68;
      if (draw) {
        drawSmallText(
          ctx,
          'SITUAÇÃO FINANCEIRA',
          OUTER_PAD + 4,
          y,
          `700 10px ${FONT}`,
          COLORS.brand
        );
        const py = y + payLabelH;
        const cGap = 8;
        const cw = (CONTENT_W - cGap * 2) / 3;

        fillCard(ctx, OUTER_PAD, py, cw, payCardH, 14, COLORS.surface);
        drawSmallText(ctx, 'Forma de pagamento', OUTER_PAD + 10, py + 13, `500 9px ${FONT}`, COLORS.textSecondary);
        drawSmallText(ctx, 'Débito Pendente', OUTER_PAD + 10, py + 31, `700 11px ${FONT}`, COLORS.textPrimary);
        drawSmallText(ctx, '/ Fiado', OUTER_PAD + 10, py + 45, `500 10px ${FONT}`, COLORS.textSecondary);

        const c2x = OUTER_PAD + cw + cGap;
        fillCard(ctx, c2x, py, cw, payCardH, 14, COLORS.surface);
        drawSmallText(ctx, 'Valor Pago', c2x + 10, py + 13, `500 9.5px ${FONT}`, COLORS.textSecondary);
        drawSmallText(
          ctx,
          formatCurrencyBRL(data.valorPago ?? 0),
          c2x + 10,
          py + 34,
          `700 13.5px ${FONT}`,
          COLORS.success
        );

        const c3x = c2x + cw + cGap;
        drawRoundedRect(ctx, c3x, py, cw, payCardH, 14);
        ctx.fillStyle = COLORS.danger;
        ctx.fill();
        drawSmallText(ctx, 'SALDO PENDENTE', c3x + 10, py + 13, `700 9px ${FONT}`, 'rgba(255,255,255,0.88)');
        drawSmallText(ctx, formatCurrencyBRL(data.totalPendente), c3x + 10, py + 34, `700 14px ${FONT}`, COLORS.white);
      }
      y += payLabelH + payCardH + gap;
    } else {
      // Ordem de Serviço (compacto e consistente no 9:16)
      const ck = data.aparelho.checklist;
      const ckStr = `Chip [${ck.chip ? 'SIM' : 'NÃO'}] • Cartão [${ck.cartaoMemoria ? 'SIM' : 'NÃO'}] • Capa [${ck.capa ? 'SIM' : 'NÃO'}]`;
      ctx.font = `400 10px ${FONT}`;
      const relatoLines = wrapText(ctx, `Relato: ${data.aparelho.relatoCliente}`, INNER_W);
      const apCardH = 84 + relatoLines.length * 13 + (data.aparelho.estadoFisico ? 14 : 0);

      if (draw) {
        fillCard(ctx, OUTER_PAD, y, CONTENT_W, apCardH, CARD_RADIUS, COLORS.surface);
        let ay = y + 13;
        drawSmallText(ctx, 'APARELHO E CHECKLIST', OUTER_PAD + CARD_PAD, ay, `700 9.5px ${FONT}`, COLORS.brand);
        ay += 16;
        drawSmallText(ctx, data.aparelho.modelo, OUTER_PAD + CARD_PAD, ay, `700 12.5px ${FONT}`, COLORS.textPrimary);
        ay += 17;
        const details = [
          data.aparelho.cor ? `Cor: ${data.aparelho.cor}` : null,
          data.aparelho.numeroSerie ? `Série/IMEI: ${data.aparelho.numeroSerie}` : null,
        ].filter(Boolean).join(' • ');
        if (details) {
          drawSmallText(ctx, details, OUTER_PAD + CARD_PAD, ay, `400 10px ${FONT}`, COLORS.textSecondary);
          ay += 14;
        }
        if (data.aparelho.estadoFisico) {
          drawSmallText(ctx, `Estado: ${data.aparelho.estadoFisico}`, OUTER_PAD + CARD_PAD, ay, `400 10px ${FONT}`, COLORS.textSecondary);
          ay += 14;
        }
        drawSmallText(ctx, ckStr, OUTER_PAD + CARD_PAD, ay, `600 10px ${FONT}`, COLORS.textPrimary);
        ay += 15;
        for (const rl of relatoLines) {
          drawSmallText(ctx, rl, OUTER_PAD + CARD_PAD, ay, `400 10px ${FONT}`, COLORS.textSecondary);
          ay += 13;
        }
      }
      y += apCardH + gap;

      // Card serviços
      const osItemsStartY = y;
      let oy = y + CARD_PAD + 20 + 22;
      const colX = OUTER_PAD + CARD_PAD;
      const colRight = OUTER_PAD + CONTENT_W - CARD_PAD;
      for (const item of data.itens) {
        ctx.font = `600 11px ${FONT}`;
        const dl = wrapText(ctx, `${item.descricao} (${item.tipoLabel})`, 300);
        oy += Math.max(28, dl.length * 14 + (item.possuiGarantia && item.diasGarantia > 0 ? 14 : 0) + 10);
      }
      oy += 10 + 18 + (data.desconto > 0 ? 18 : 0) + 26;
      const osCardH = oy - osItemsStartY + 10;

      if (draw) {
        fillCard(ctx, OUTER_PAD, osItemsStartY, CONTENT_W, osCardH, CARD_RADIUS, COLORS.surface);
        let dy = osItemsStartY + CARD_PAD;
        drawSmallText(ctx, 'SERVIÇOS / PEÇAS', colX, dy, `700 10px ${FONT}`, COLORS.brand);
        dy += 20;
        drawRoundedRect(ctx, colX - 4, dy - 3, INNER_W + 8, 20, 6);
        ctx.fillStyle = COLORS.subtle;
        ctx.fill();
        drawSmallText(ctx, 'DESCRIÇÃO', colX, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary);
        drawSmallText(ctx, 'QTD', colX + 335, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary, 'center');
        drawSmallText(ctx, 'TOTAL', colRight, dy + 2, `700 8.5px ${FONT}`, COLORS.textSecondary, 'right');
        dy += 22;

        for (const item of data.itens) {
          const ry = dy + 4;
          ctx.font = `600 11px ${FONT}`;
          const dl = wrapText(ctx, `${item.descricao} (${item.tipoLabel})`, 300);
          let ly = ry;
          for (const lineTxt of dl) {
            drawSmallText(ctx, lineTxt, colX, ly, `600 11px ${FONT}`, COLORS.textPrimary);
            ly += 14;
          }
          if (item.possuiGarantia && item.diasGarantia > 0) {
            drawSmallText(
              ctx,
              `Garantia: ${item.diasGarantia} dia(s) a partir da entrega`,
              colX,
              ly,
              `500 9.5px ${FONT}`,
              COLORS.success
            );
          }
          drawSmallText(ctx, String(item.quantidade), colX + 335, ry, `500 10.5px ${FONT}`, COLORS.textSecondary, 'center');
          drawSmallText(ctx, formatCurrencyBRL(item.valorTotal), colRight, ry, `700 10.5px ${FONT}`, COLORS.textPrimary, 'right');
          dy += Math.max(28, dl.length * 14 + (item.possuiGarantia && item.diasGarantia > 0 ? 14 : 0) + 10);
        }

        ctx.strokeStyle = COLORS.borderStrong;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(colX, dy + 4);
        ctx.lineTo(colRight, dy + 4);
        ctx.stroke();
        dy += 12;

        drawSmallText(ctx, 'Subtotal', colRight - 160, dy, `500 10.5px ${FONT}`, COLORS.textSecondary);
        drawSmallText(ctx, formatCurrencyBRL(data.subtotal), colRight, dy, `600 10.5px ${FONT}`, COLORS.textPrimary, 'right');
        dy += 18;
        if (data.desconto > 0) {
          drawSmallText(ctx, 'Desconto', colRight - 160, dy, `500 10.5px ${FONT}`, COLORS.textSecondary);
          drawSmallText(ctx, `- ${formatCurrencyBRL(data.desconto)}`, colRight, dy, `600 10.5px ${FONT}`, COLORS.success, 'right');
          dy += 18;
        }
        drawSmallText(ctx, 'TOTAL DA OS', colRight - 160, dy, `700 12px ${FONT}`, COLORS.textPrimary);
        drawSmallText(ctx, formatCurrencyBRL(data.valorTotal), colRight, dy, `700 14px ${FONT}`, COLORS.textPrimary, 'right');
      }
      y += osCardH + gap;
    }

    // 6. Card OBSERVAÇÕES (somente pública — nunca anotações internas!)
    if (data.observacaoCliente && data.observacaoCliente.trim()) {
      ctx.font = `400 10.5px ${FONT}`;
      const obsLines = wrapText(ctx, data.observacaoCliente, INNER_W);
      const obsH = 38 + obsLines.length * 15;
      if (draw) {
        fillCard(ctx, OUTER_PAD, y, CONTENT_W, obsH, CARD_RADIUS, COLORS.surface);
        let oy = y + 12;
        drawSmallText(ctx, 'OBSERVAÇÕES', OUTER_PAD + CARD_PAD, oy, `700 9.5px ${FONT}`, COLORS.brand);
        oy += 16;
        for (const ol of obsLines) {
          drawSmallText(ctx, ol, OUTER_PAD + CARD_PAD, oy, `400 10.5px ${FONT}`, COLORS.textPrimary);
          oy += 15;
        }
      }
      y += obsH + gap;
    }

    // 7. Card Instagram + QR Code
    if (qrImg) {
      const igH = 98;
      if (draw) {
        fillCard(ctx, OUTER_PAD, y, CONTENT_W, igH, CARD_RADIUS, COLORS.surface);
        drawRoundedRect(ctx, OUTER_PAD + 14, y + 11, 76, 76, INNER_RADIUS);
        ctx.fillStyle = COLORS.subtle;
        ctx.fill();
        ctx.drawImage(qrImg, OUTER_PAD + 16, y + 13, 72, 72);

        const tx = OUTER_PAD + 106;
        drawSmallText(ctx, 'SIGA NO INSTAGRAM', tx, y + 20, `700 10.5px ${FONT}`, COLORS.brand);
        drawSmallText(ctx, 'Aponte a câmera para o QR Code', tx, y + 38, `400 10.5px ${FONT}`, COLORS.textSecondary);
        const igLabel = (data.loja.instagram ?? '').replace(/^https?:\/\/(www\.)?/i, '');
        if (igLabel) {
          drawSmallText(ctx, igLabel, tx, y + 57, `600 11.5px ${FONT}`, COLORS.textPrimary);
        }
      }
      y += igH + gap;
    }

    // 8. Rodapé fixo na base (quando houver espaço sobrando no 9:16)
    const footerH = 44;
    const footerY = draw ? Math.max(y, totalH - footerH - 18) : y;
    if (draw) {
      drawSmallText(
        ctx,
        'Obrigado pela preferência!',
        BASE_WIDTH / 2,
        footerY,
        `700 11.5px ${FONT}`,
        COLORS.textPrimary,
        'center'
      );
      const footParts = [
        `Emitido em ${getEmissaoDateTimeLabel(data.dataEmissao)}`,
        `Código: ${data.codigo}`,
        data.loja.telefone ? `Tel: ${data.loja.telefone}` : null,
      ].filter(Boolean);
      drawSmallText(
        ctx,
        footParts.join('  •  '),
        BASE_WIDTH / 2,
        footerY + 19,
        `400 9.5px ${FONT}`,
        COLORS.textSecondary,
        'center'
      );
    }

    return Math.max(BASE_MIN_HEIGHT, footerY + footerH + 18);
  };

  const neededHeight = runDraw(mctx, false, BASE_MIN_HEIGHT);

  const canvas = document.createElement('canvas');
  canvas.width = BASE_WIDTH * SCALE;
  canvas.height = neededHeight * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D indisponível neste navegador.');
  }

  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = COLORS.canvas;
  ctx.fillRect(0, 0, BASE_WIDTH, neededHeight);
  runDraw(ctx, true, neededHeight);

  return canvas;
}

export async function gerarComprovanteJPEG(data: ComprovanteData): Promise<{
  blob: Blob;
  dataUrl: string;
  filename: string;
}> {
  const canvas = await renderComprovanteCanvas(data);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('Falha ao gerar imagem JPEG.'));
      },
      'image/jpeg',
      0.94
    );
  });
  const prefix =
    data.tipo === 'venda' ? 'venda' : data.tipo === 'debitos' ? 'debitos' : 'os';
  return { blob, dataUrl, filename: `comprovante-${prefix}-${data.codigo}.jpg` };
}

export async function gerarComprovantePDF(data: ComprovanteData): Promise<{
  blob: Blob;
  dataUrl: string;
  filename: string;
}> {
  const canvas = await renderComprovanteCanvas(data);
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.94);

  const pdfWidthMm = 108;
  const pdfHeightMm = Math.max(192, (canvas.height / canvas.width) * pdfWidthMm);

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pdfWidthMm, pdfHeightMm],
  });

  pdf.addImage(jpegDataUrl, 'JPEG', 0, 0, pdfWidthMm, pdfHeightMm, undefined, 'FAST');
  const blob = pdf.output('blob');
  const prefix =
    data.tipo === 'venda' ? 'venda' : data.tipo === 'debitos' ? 'debitos' : 'os';
  return {
    blob,
    dataUrl: pdf.output('datauristring'),
    filename: `comprovante-${prefix}-${data.codigo}.pdf`,
  };
}

export function baixarBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function imprimirComprovante(data: ComprovanteData): Promise<boolean> {
  const { dataUrl } = await gerarComprovanteJPEG(data);
  const win = window.open('', '_blank', 'width=640,height=920');
  if (!win) return false;

  win.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Comprovante ${data.codigo}</title>
  <style>
    body { margin: 0; padding: 16px; display: flex; justify-content: center; background: #faf7f4; }
    img { max-width: 100%; height: auto; }
    @media print { body { padding: 0; background: #fff; } }
  </style>
</head>
<body>
  <img src="${dataUrl}" alt="Comprovante ${data.codigo}" onload="window.print()" />
</body>
</html>`);
  win.document.close();
  return true;
}

/**
 * Monta texto público para WhatsApp (NUNCA inclui anotações internas).
 */
function buildResumoTextoWhatsApp(data: ComprovanteData): string {
  if (data.tipo === 'venda') {
    const linhas = [
      `*${data.loja.nome}* — Comprovante de Venda`,
      `ID: *${data.codigo}* | Data: ${formatDateBR(data.dataEmissao)}`,
      data.cliente?.nome ? `Cliente: ${data.cliente.nome}` : null,
      '',
      ...data.itens.map(
        (i) => `• ${i.quantidade}x ${i.descricao}: ${formatCurrencyBRL(i.valorTotal)}`
      ),
      '',
      `*Total: ${formatCurrencyBRL(data.valorTotal)}*`,
      `Pagamento: ${data.formaPagamentoLabel}`,
      data.saldoRestante > 0
        ? `Saldo pendente: ${formatCurrencyBRL(data.saldoRestante)}`
        : 'Status: Pago',
      data.observacaoCliente ? `Obs.: ${data.observacaoCliente}` : null,
    ];
    return linhas.filter((l) => l !== null).join('\n');
  }

  if (data.tipo === 'debitos') {
    const linhas = [
      `*${data.loja.nome}* — Relatório de Débitos Pendentes`,
      `Código: *${data.codigo}* | Data: ${formatDateBR(data.dataEmissao)}`,
      `Cliente: ${data.cliente.nome}`,
      '',
      ...data.itens.map((i) => {
        const venc = i.dataVencimento ? formatDateBR(i.dataVencimento) : 'A combinar';
        const status = i.status === 'vencido' ? 'Vencido' : 'Pendente';
        return `• ${i.codigo ? `[${i.codigo}] ` : ''}${i.titulo} — ${formatCurrencyBRL(i.valorTotal)} (Venc.: ${venc} • ${status})`;
      }),
      '',
      `*Saldo pendente: ${formatCurrencyBRL(data.totalPendente)}*`,
      data.observacaoCliente ? `Obs.: ${data.observacaoCliente}` : null,
    ];
    return linhas.filter((l) => l !== null).join('\n');
  }

  const ck = data.aparelho.checklist;
  const linhas = [
    `*${data.loja.nome}* — Ordem de Serviço`,
    `ID: *${data.codigo}* | Status: *${data.statusLabel}*`,
    `Cliente: ${data.cliente.nome}`,
    `Aparelho: ${data.aparelho.modelo}${data.aparelho.cor ? ` (${data.aparelho.cor})` : ''}`,
    `Acessórios: Chip ${ck.chip ? 'Sim' : 'Não'} | Cartão ${ck.cartaoMemoria ? 'Sim' : 'Não'} | Capa ${ck.capa ? 'Sim' : 'Não'}`,
    '',
    ...data.itens.map((i) => `• ${i.descricao}: ${formatCurrencyBRL(i.valorTotal)}`),
    '',
    `*Total: ${formatCurrencyBRL(data.valorTotal)}*`,
    data.dataPrevisao ? `Previsão de entrega: ${formatDateBR(data.dataPrevisao)}` : null,
    data.garantiaGlobalDias && data.garantiaGlobalDias > 0
      ? `Garantia: ${data.garantiaGlobalDias} dias a partir da entrega`
      : null,
    data.observacaoCliente ? `Obs.: ${data.observacaoCliente}` : null,
  ];
  return linhas.filter((l) => l !== null).join('\n');
}

export async function compartilharComprovanteWhatsApp(
  data: ComprovanteData,
  telefoneCliente?: string | null
): Promise<'shared' | 'fallback'> {
  const { blob, filename } = await gerarComprovanteJPEG(data);
  const texto = buildResumoTextoWhatsApp(data);
  const file = new File([blob], filename, { type: 'image/jpeg' });

  const nav = navigator as Navigator & {
    canShare?: (shareData: ShareData) => boolean;
  };

  if (typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    try {
      if (nav.canShare({ files: [file] })) {
        await nav.share({
          files: [file],
          title: `Comprovante ${data.codigo}`,
          text: texto,
        });
        return 'shared';
      }
    } catch {
      // Usuário cancelou ou navegador bloqueou — não interrompe com erro crítico
    }
  }

  baixarBlob(blob, filename);
  const waUrl = buildWhatsAppUrl(telefoneCliente ?? data.cliente?.telefone ?? '', texto);
  window.open(waUrl, '_blank', 'noopener,noreferrer');
  return 'fallback';
}