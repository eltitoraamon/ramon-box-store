import { formatCurrencyBRL } from '../../lib/formatters';
import { baixarBlob } from '../../lib/pdf-jpeg';
import { formatDateBR } from '../../lib/whatsapp';
import type { Database } from '../../types/database';

type Lancamento = Database['public']['Tables']['lancamentos_financeiros']['Row'];

export interface RelatorioFinanceiroParams {
  nomeLoja: string;
  tituloPeriodo: string;
  dataInicio: string;
  dataFim: string;
  /** Somente lançamentos com status = 'pago' (Regime de Caixa). */
  lancamentosPagos: Lancamento[];
}

/**
 * Gera relatório financeiro PDF de Entradas e Saídas em Regime de Caixa.
 * Usa import() dinâmico de jsPDF para manter o bundle inicial leve.
 * Nunca inclui anotacoes_internas.
 */
export async function gerarRelatorioFinanceiroPDF(
  params: RelatorioFinanceiroParams
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  let y = 18;

  const entradas = params.lancamentosPagos.filter((l) => l.tipo === 'receita');
  const saidas = params.lancamentosPagos.filter((l) => l.tipo === 'despesa');
  const totalEntradas = entradas.reduce((acc, l) => acc + l.valor, 0);
  const totalSaidas = saidas.reduce((acc, l) => acc + l.valor, 0);
  const saldo = totalEntradas - totalSaidas;

  // Cabeçalho
  doc.setFillColor(166, 113, 83);
  doc.rect(margin, y - 6, pageW - margin * 2, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(43, 33, 28);
  doc.text(params.nomeLoja.toUpperCase(), margin, y + 3);
  doc.setFontSize(10);
  doc.setTextColor(107, 91, 83);
  doc.text('Relatório Financeiro — Regime de Caixa', margin, y + 9);
  doc.text(
    `Período: ${params.tituloPeriodo} (${formatDateBR(params.dataInicio)} a ${formatDateBR(params.dataFim)})`,
    margin,
    y + 14
  );
  y += 24;

  // Resumo
  doc.setDrawColor(220, 212, 206);
  doc.setFillColor(250, 247, 244);
  doc.roundedRect(margin, y, pageW - margin * 2, 20, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(79, 114, 19);
  doc.text(`ENTRADAS: ${formatCurrencyBRL(totalEntradas)}`, margin + 5, y + 8);
  doc.setTextColor(130, 35, 57);
  doc.text(`SAÍDAS: ${formatCurrencyBRL(totalSaidas)}`, margin + 68, y + 8);
  doc.setTextColor(saldo >= 0 ? 79 : 130, saldo >= 0 ? 114 : 35, saldo >= 0 ? 19 : 57);
  doc.text(`SALDO: ${formatCurrencyBRL(saldo)}`, margin + 130, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(107, 91, 83);
  doc.text(
    `Soma exclusivamente lançamentos pagos, agrupados por data de pagamento. (${params.lancamentosPagos.length} registro(s))`,
    margin + 5,
    y + 15
  );
  y += 28;

  const ensureSpace = (needed = 12) => {
    if (y + needed > pageH - 16) {
      doc.addPage();
      y = 18;
    }
  };

  const renderSection = (title: string, items: Lancamento[], isIncome: boolean) => {
    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(isIncome ? 79 : 130, isIncome ? 114 : 35, isIncome ? 19 : 57);
    doc.text(`${title} (${items.length})`, margin, y);
    y += 6;

    if (items.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(107, 91, 83);
      doc.text('Nenhum lançamento pago neste período.', margin, y);
      y += 10;
      return;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(107, 91, 83);
    doc.text('DATA PGTO', margin, y);
    doc.text('DESCRIÇÃO', margin + 26, y);
    doc.text('ORIGEM', margin + 118, y);
    doc.text('VALOR', pageW - margin, y, { align: 'right' });
    y += 3;
    doc.setDrawColor(220, 212, 206);
    doc.line(margin, y, pageW - margin, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    for (const item of items) {
      ensureSpace(8);
      doc.setTextColor(43, 33, 28);
      doc.text(formatDateBR(item.data_pagamento ?? item.data_competencia), margin, y);
      const desc = doc.splitTextToSize(item.descricao, 88)[0] ?? item.descricao;
      doc.text(desc, margin + 26, y);
      doc.setTextColor(107, 91, 83);
      doc.text(item.categoria_financeira || item.origem.replace('_', ' '), margin + 118, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(isIncome ? 79 : 130, isIncome ? 114 : 35, isIncome ? 19 : 57);
      doc.text(formatCurrencyBRL(item.valor), pageW - margin, y, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      y += 6;
    }

    y += 6;
  };

  renderSection('ENTRADAS PAGAS', entradas, true);
  renderSection('SAÍDAS PAGAS', saidas, false);

  const filename = `relatorio-financeiro-${params.dataInicio}-a-${params.dataFim}.pdf`;
  const blob = doc.output('blob');
  baixarBlob(blob, filename);
}