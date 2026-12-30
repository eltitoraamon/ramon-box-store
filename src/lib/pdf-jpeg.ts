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
 * Contrato estrito: anotacoes_internas NUNCA faz parte deste tipo (RF-017 / LGPD).
 * Apenas observacaoCliente é permitida no comprovante.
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

export type ComprovanteData = ComprovanteVendaData | ComprovanteOSData;

const CANVAS_WIDTH = 720;
const PADDING = 40;
const CONTENT_WIDTH = CANVAS_WIDTH - PADDING * 2;
const SCALE = 2;

const COLORS = {
  canvas: '#FAF7F4',
  surface: '#FFFFFF',
  elevated: '#FFFDFB',
  brand: '#A67153',
  brandHover: '#8C5C42',
  textPrimary: '#2B211C',
  textSecondary: '#6B5B53',
  border: 'rgba(43, 33, 28, 0.14)',
  success: '#4F7213',
  danger: '#822339',
};

const FONT = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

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
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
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

/**
 * Renderiza o comprovante em duas passagens (medição exata + desenho)
 * em alta resolução JPEG-ready. Nunca inclui anotacoes_internas.
 */
export async function renderComprovanteCanvas(
  data: ComprovanteData
): Promise<HTMLCanvasElement> {
  const qrImg = await loadQrImage(data.loja.instagram);

  // Primeiro mede a altura total necessária usando canvas temporário
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) {
    throw new Error('Canvas 2D indisponível neste navegador.');
  }

  const runDraw = (ctx: CanvasRenderingContext2D, draw: boolean): number => {
    let y = 36;

    const line = (color = COLORS.border) => {
      if (draw) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PADDING, y);
        ctx.lineTo(CANVAS_WIDTH - PADDING, y);
        ctx.stroke();
      }
      y += 16;
    };

    const text = (
      str: string,
      x: number,
      font: string,
      color: string,
      align: CanvasTextAlign = 'left'
    ) => {
      if (draw) {
        ctx.font = font;
        ctx.fillStyle = color;
        ctx.textAlign = align;
        ctx.textBaseline = 'top';
        ctx.fillText(str, x, y);
      }
    };

    // Cabeçalho da loja
    if (draw) {
      drawRoundedRect(ctx, PADDING, y, CONTENT_WIDTH, 108, 18);
      ctx.fillStyle = COLORS.surface;
      ctx.fill();
      ctx.strokeStyle = COLORS.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Faixa superior da marca
      ctx.fillStyle = COLORS.brand;
      drawRoundedRect(ctx, PADDING, y, CONTENT_WIDTH, 8, 4);
      ctx.fill();
    }

    y += 22;
    text(data.loja.nome.toUpperCase(), PADDING + 20, `700 22px ${FONT}`, COLORS.textPrimary);
    text(
      data.tipo === 'venda' ? 'COMPROVANTE DE VENDA' : 'COMPROVANTE DE OS',
      CANVAS_WIDTH - PADDING - 20,
      `700 12px ${FONT}`,
      COLORS.brand,
      'right'
    );
    y += 30;
    const contactLine = [
      data.loja.telefone ? `Tel/Whats: ${data.loja.telefone}` : null,
      data.loja.instagram ? data.loja.instagram.replace(/^https?:\/\/(www\.)?/i, '') : null,
    ]
      .filter(Boolean)
      .join('  •  ');
    text(contactLine || 'Atendimento', PADDING + 20, `400 13px ${FONT}`, COLORS.textSecondary);
    y += 24;
    text(
      `ID: ${data.codigo}   •   Data: ${formatDateBR(data.dataEmissao)}`,
      PADDING + 20,
      `600 13px ${FONT}`,
      COLORS.textPrimary
    );
    y += 50;

    // Bloco Cliente
    text('CLIENTE', PADDING, `700 11px ${FONT}`, COLORS.brand);
    y += 18;
    const cliNome = data.cliente?.nome || 'Consumidor não identificado';
    text(cliNome, PADDING, `600 15px ${FONT}`, COLORS.textPrimary);
    y += 20;
    const cliExtra = [
      data.cliente?.telefone ? `Tel: ${data.cliente.telefone}` : null,
      data.cliente?.cpfCnpj ? `CPF/CNPJ: ${data.cliente.cpfCnpj}` : null,
    ]
      .filter(Boolean)
      .join('  •  ');
    if (cliExtra) {
      text(cliExtra, PADDING, `400 13px ${FONT}`, COLORS.textSecondary);
      y += 20;
    }
    y += 8;
    line();

    if (data.tipo === 'venda') {
      // Itens da venda
      text('ITENS', PADDING, `700 11px ${FONT}`, COLORS.brand);
      text('QTD', PADDING + 350, `700 11px ${FONT}`, COLORS.textSecondary, 'center');
      text('UNIT.', PADDING + 455, `700 11px ${FONT}`, COLORS.textSecondary, 'right');
      text('TOTAL', CANVAS_WIDTH - PADDING, `700 11px ${FONT}`, COLORS.textSecondary, 'right');
      y += 22;

      for (const item of data.itens) {
        ctx.font = `600 13px ${FONT}`;
        const descLines = wrapText(ctx, item.descricao, 305);
        const startY = y;
        for (const dl of descLines) {
          text(dl, PADDING, `600 13px ${FONT}`, COLORS.textPrimary);
          y += 18;
        }

        if (draw) {
          ctx.font = `500 13px ${FONT}`;
          ctx.fillStyle = COLORS.textSecondary;
          ctx.textAlign = 'center';
          ctx.fillText(String(item.quantidade), PADDING + 350, startY);
          ctx.textAlign = 'right';
          ctx.fillText(formatCurrencyBRL(item.precoUnitario), PADDING + 455, startY);
          ctx.fillStyle = COLORS.textPrimary;
          ctx.font = `600 13px ${FONT}`;
          ctx.fillText(formatCurrencyBRL(item.valorTotal), CANVAS_WIDTH - PADDING, startY);
        }

        if (item.possuiGarantia && item.diasGarantia > 0) {
          const garantiaTxt = item.dataFimGarantia
            ? `Garantia: ${item.diasGarantia} dia(s) (até ${formatDateBR(item.dataFimGarantia)})`
            : `Garantia: ${item.diasGarantia} dia(s)`;
          text(garantiaTxt, PADDING, `500 11px ${FONT}`, COLORS.success);
          y += 16;
        }
        y += 8;
      }

      y += 4;
      line();

      // Totais
      const drawSummaryRow = (label: string, value: string, bold = false, color = COLORS.textPrimary) => {
        text(label, PADDING, `${bold ? 700 : 500} ${bold ? 16 : 13}px ${FONT}`, bold ? color : COLORS.textSecondary);
        text(value, CANVAS_WIDTH - PADDING, `${bold ? 700 : 600} ${bold ? 17 : 13}px ${FONT}`, color, 'right');
        y += bold ? 28 : 21;
      };

      drawSummaryRow('Subtotal', formatCurrencyBRL(data.subtotal));
      if (data.desconto > 0) {
        drawSummaryRow('Desconto', `- ${formatCurrencyBRL(data.desconto)}`, false, COLORS.success);
      }
      if (data.acrescimo > 0) {
        drawSummaryRow('Acréscimo', `+ ${formatCurrencyBRL(data.acrescimo)}`, false, COLORS.brandHover);
      }
      y += 4;
      drawSummaryRow('TOTAL', formatCurrencyBRL(data.valorTotal), true, COLORS.textPrimary);
      line();

      // Pagamento
      text('PAGAMENTO', PADDING, `700 11px ${FONT}`, COLORS.brand);
      y += 20;
      drawSummaryRow('Forma de pagamento', data.formaPagamentoLabel);
      drawSummaryRow('Valor pago', formatCurrencyBRL(data.valorPago), false, COLORS.success);
      if (data.saldoRestante > 0) {
        drawSummaryRow('Saldo pendente', formatCurrencyBRL(data.saldoRestante), false, COLORS.danger);
      }

      if (data.parcelas && data.parcelas.length > 0) {
        y += 6;
        text('PARCELAS', PADDING, `700 11px ${FONT}`, COLORS.textSecondary);
        y += 18;
        for (const p of data.parcelas) {
          const status = p.pago ? 'Paga' : 'A vencer';
          text(
            `Parcela ${p.numero} — venc. ${formatDateBR(p.vencimento)} (${status})`,
            PADDING,
            `500 12px ${FONT}`,
            COLORS.textSecondary
          );
          text(
            formatCurrencyBRL(p.valor),
            CANVAS_WIDTH - PADDING,
            `600 12px ${FONT}`,
            p.pago ? COLORS.success : COLORS.textPrimary,
            'right'
          );
          y += 18;
        }
      }
    } else {
      // Bloco Aparelho + Checklist (RF-027)
      text('APARELHO E CHECKLIST DE ENTRADA', PADDING, `700 11px ${FONT}`, COLORS.brand);
      y += 20;
      text(`Modelo: ${data.aparelho.modelo}`, PADDING, `600 14px ${FONT}`, COLORS.textPrimary);
      y += 20;
      const details = [
        data.aparelho.cor ? `Cor: ${data.aparelho.cor}` : null,
        data.aparelho.numeroSerie ? `Série/IMEI: ${data.aparelho.numeroSerie}` : null,
      ]
        .filter(Boolean)
        .join('  •  ');
      if (details) {
        text(details, PADDING, `400 13px ${FONT}`, COLORS.textSecondary);
        y += 19;
      }
      if (data.aparelho.estadoFisico) {
        ctx.font = `400 13px ${FONT}`;
        const estLines = wrapText(ctx, `Estado físico: ${data.aparelho.estadoFisico}`, CONTENT_WIDTH);
        for (const el of estLines) {
          text(el, PADDING, `400 13px ${FONT}`, COLORS.textSecondary);
          y += 18;
        }
      }
      const ck = data.aparelho.checklist;
      const ckStr = `Acessórios: Chip [${ck.chip ? 'SIM' : 'NÃO'}]  •  Cartão memória [${ck.cartaoMemoria ? 'SIM' : 'NÃO'}]  •  Capa [${ck.capa ? 'SIM' : 'NÃO'}]`;
      text(ckStr, PADDING, `600 12px ${FONT}`, COLORS.textPrimary);
      y += 22;

      ctx.font = `400 13px ${FONT}`;
      const relatoLines = wrapText(ctx, `Relato: ${data.aparelho.relatoCliente}`, CONTENT_WIDTH);
      for (const rl of relatoLines) {
        text(rl, PADDING, `400 13px ${FONT}`, COLORS.textSecondary);
        y += 18;
      }

      y += 6;
      const statusRow = [
        `Status: ${data.statusLabel}`,
        data.dataPrevisao ? `Previsão: ${formatDateBR(data.dataPrevisao)}` : null,
        data.dataEntrega ? `Entregue em: ${formatDateBR(data.dataEntrega)}` : null,
      ]
        .filter(Boolean)
        .join('  •  ');
      text(statusRow, PADDING, `600 12px ${FONT}`, COLORS.brandHover);
      y += 22;
      line();

      // Serviços
      text('SERVIÇOS / PEÇAS', PADDING, `700 11px ${FONT}`, COLORS.brand);
      text('QTD', PADDING + 420, `700 11px ${FONT}`, COLORS.textSecondary, 'center');
      text('VALOR', CANVAS_WIDTH - PADDING, `700 11px ${FONT}`, COLORS.textSecondary, 'right');
      y += 22;

      for (const item of data.itens) {
        ctx.font = `600 13px ${FONT}`;
        const descLines = wrapText(ctx, `${item.descricao} (${item.tipoLabel})`, 365);
        const startY = y;
        for (const dl of descLines) {
          text(dl, PADDING, `600 13px ${FONT}`, COLORS.textPrimary);
          y += 18;
        }
        if (draw) {
          ctx.font = `500 13px ${FONT}`;
          ctx.fillStyle = COLORS.textSecondary;
          ctx.textAlign = 'center';
          ctx.fillText(String(item.quantidade), PADDING + 420, startY);
          ctx.textAlign = 'right';
          ctx.fillStyle = COLORS.textPrimary;
          ctx.font = `600 13px ${FONT}`;
          ctx.fillText(formatCurrencyBRL(item.valorTotal), CANVAS_WIDTH - PADDING, startY);
        }
        if (item.possuiGarantia && item.diasGarantia > 0) {
          const gTxt = data.dataEntrega
            ? `Garantia: ${item.diasGarantia} dia(s) a partir da entrega (${formatDateBR(data.dataEntrega)})`
            : `Garantia: ${item.diasGarantia} dia(s) a partir da data de entrega`;
          text(gTxt, PADDING, `500 11px ${FONT}`, COLORS.success);
          y += 16;
        }
        y += 8;
      }

      y += 4;
      line();
      text('Subtotal', PADDING, `500 13px ${FONT}`, COLORS.textSecondary);
      text(formatCurrencyBRL(data.subtotal), CANVAS_WIDTH - PADDING, `600 13px ${FONT}`, COLORS.textPrimary, 'right');
      y += 21;
      if (data.desconto > 0) {
        text('Desconto', PADDING, `500 13px ${FONT}`, COLORS.textSecondary);
        text(`- ${formatCurrencyBRL(data.desconto)}`, CANVAS_WIDTH - PADDING, `600 13px ${FONT}`, COLORS.success, 'right');
        y += 21;
      }
      y += 4;
      text('TOTAL', PADDING, `700 16px ${FONT}`, COLORS.textPrimary);
      text(formatCurrencyBRL(data.valorTotal), CANVAS_WIDTH - PADDING, `700 17px ${FONT}`, COLORS.textPrimary, 'right');
      y += 28;

      if (data.garantiaGlobalDias && data.garantiaGlobalDias > 0) {
        const gMsg = data.dataFimGarantiaGlobal
          ? `Garantia geral: ${data.garantiaGlobalDias} dia(s) — válida até ${formatDateBR(data.dataFimGarantiaGlobal)}`
          : `Garantia geral: ${data.garantiaGlobalDias} dia(s) contados a partir da entrega.`;
        text(gMsg, PADDING, `600 12px ${FONT}`, COLORS.success);
        y += 22;
      }
    }

    // Observação pública do cliente (NUNCA anotacoes_internas!)
    if (data.observacaoCliente && data.observacaoCliente.trim()) {
      y += 8;
      line();
      text('OBSERVAÇÕES', PADDING, `700 11px ${FONT}`, COLORS.brand);
      y += 18;
      ctx.font = `400 13px ${FONT}`;
      const obsLines = wrapText(ctx, data.observacaoCliente, CONTENT_WIDTH);
      for (const ol of obsLines) {
        text(ol, PADDING, `400 13px ${FONT}`, COLORS.textPrimary);
        y += 18;
      }
      y += 8;
    }

    // Rodapé + QR Code do Instagram (M10 — RF-032)
    y += 8;
    line();
    if (qrImg) {
      if (draw) {
        ctx.drawImage(qrImg, PADDING, y, 104, 104);
      }
      const textX = PADDING + 124;
      const savedY = y;
      y += 18;
      text('SIGA NO INSTAGRAM', textX, `700 12px ${FONT}`, COLORS.brand);
      y += 20;
      text('Aponte a câmera para o QR Code', textX, `400 13px ${FONT}`, COLORS.textSecondary);
      y += 20;
      const igLabel = (data.loja.instagram ?? '').replace(/^https?:\/\/(www\.)?/i, '');
      if (igLabel) {
        text(igLabel, textX, `600 13px ${FONT}`, COLORS.textPrimary);
      }
      y = savedY + 114;
    } else {
      text('Obrigado pela preferência!', CANVAS_WIDTH / 2, `600 13px ${FONT}`, COLORS.textPrimary, 'center');
      y += 26;
    }

    text(
      `Documento emitido em ${formatDateBR(data.dataEmissao)} • Código ${data.codigo}`,
      CANVAS_WIDTH / 2,
      `400 11px ${FONT}`,
      COLORS.textSecondary,
      'center'
    );
    y += 34;

    return y;
  };

  const totalHeight = runDraw(mctx, false);

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH * SCALE;
  canvas.height = totalHeight * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D indisponível neste navegador.');
  }

  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = COLORS.canvas;
  ctx.fillRect(0, 0, CANVAS_WIDTH, totalHeight);
  runDraw(ctx, true);

  return canvas;
}

export async function gerarComprovanteJPEG(data: ComprovanteData): Promise<{
  blob: Blob;
  dataUrl: string;
  filename: string;
}> {
  const canvas = await renderComprovanteCanvas(data);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('Falha ao gerar imagem JPEG.'));
      },
      'image/jpeg',
      0.92
    );
  });
  const prefix = data.tipo === 'venda' ? 'venda' : 'os';
  return { blob, dataUrl, filename: `comprovante-${prefix}-${data.codigo}.jpg` };
}

export async function gerarComprovantePDF(data: ComprovanteData): Promise<{
  blob: Blob;
  dataUrl: string;
  filename: string;
}> {
  const canvas = await renderComprovanteCanvas(data);
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);

  // Largura padrão em mm (148mm = A5, ótimo para visualização mobile/impressão)
  const pdfWidthMm = 148;
  const pdfHeightMm = Math.max(120, (canvas.height / canvas.width) * pdfWidthMm);

  // Importação dinâmica reduz o chunk inicial (Fase 5 — otimização de bundle)
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({
    orientation: pdfHeightMm >= pdfWidthMm ? 'portrait' : 'landscape',
    unit: 'mm',
    format: [pdfWidthMm, pdfHeightMm],
  });

  pdf.addImage(jpegDataUrl, 'JPEG', 0, 0, pdfWidthMm, pdfHeightMm, undefined, 'FAST');
  const blob = pdf.output('blob');
  const prefix = data.tipo === 'venda' ? 'venda' : 'os';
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
  const win = window.open('', '_blank', 'width=820,height=900');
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
 * Monta texto público para WhatsApp (NUNCA inclui anotacoes_internas!).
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

/**
 * Compartilhamento WhatsApp (RINT-003):
 * - Mobile com suporte a Web Share API (files): envia sempre JPEG!
 * - Desktop / fallback: baixa o JPEG e abre wa.me com resumo (sem anotacoes_internas).
 */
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

  // Fallback desktop: download JPEG + link wa.me
  baixarBlob(blob, filename);
  const waUrl = buildWhatsAppUrl(telefoneCliente ?? data.cliente?.telefone ?? '', texto);
  window.open(waUrl, '_blank', 'noopener,noreferrer');
  return 'fallback';
}
