import { Download, FileText, Image as ImageIcon, Loader2, Printer, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { triggerHaptic } from '../../lib/formatters';
import {
  baixarBlob,
  compartilharComprovanteWhatsApp,
  gerarComprovanteJPEG,
  gerarComprovantePDF,
  imprimirComprovante,
  type ComprovanteData,
} from '../../lib/pdf-jpeg';
import { BadgeStatus } from './BadgeStatus';
import { ModalContainer } from './ModalContainer';
import { Skeleton } from './Skeleton';

export interface ComprovantePreviewModalProps {
  data: ComprovanteData | null;
  onClose: () => void;
}

export function ComprovantePreviewModal({
  data,
  onClose,
}: ComprovantePreviewModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'warning' | 'danger';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!data) {
      setPreviewUrl(null);
      setFeedback(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setFeedback(null);

    gerarComprovanteJPEG(data)
      .then((res) => {
        if (!cancelled) setPreviewUrl(res.dataUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setFeedback({
            variant: 'danger',
            message: 'Não foi possível gerar a pré-visualização do comprovante.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [data]);

  if (!data) return null;

  const handleDownloadJPEG = async () => {
    setBusyAction('jpeg');
    setFeedback(null);
    try {
      const res = await gerarComprovanteJPEG(data);
      baixarBlob(res.blob, res.filename);
      triggerHaptic(15);
      setFeedback({ variant: 'success', message: 'Comprovante JPEG baixado.' });
    } catch {
      setFeedback({ variant: 'danger', message: 'Erro ao baixar JPEG.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPDF = async () => {
    setBusyAction('pdf');
    setFeedback(null);
    try {
      const res = await gerarComprovantePDF(data);
      baixarBlob(res.blob, res.filename);
      triggerHaptic(15);
      setFeedback({ variant: 'success', message: 'Comprovante PDF baixado.' });
    } catch {
      setFeedback({ variant: 'danger', message: 'Erro ao gerar PDF.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrint = async () => {
    setBusyAction('print');
    setFeedback(null);
    try {
      const ok = await imprimirComprovante(data);
      if (!ok) {
        setFeedback({
          variant: 'warning',
          message: 'Permita pop-ups no navegador para abrir a impressão.',
        });
      }
    } catch {
      setFeedback({ variant: 'danger', message: 'Erro ao abrir janela de impressão.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareWhatsApp = async () => {
    setBusyAction('share');
    setFeedback(null);
    try {
      const mode = await compartilharComprovanteWhatsApp(data, data.cliente?.telefone);
      triggerHaptic(15);
      setFeedback({
        variant: 'success',
        message:
          mode === 'shared'
            ? 'Imagem JPEG pronta para compartilhar!'
            : 'JPEG baixado e WhatsApp aberto para envio.',
      });
    } catch {
      setFeedback({
        variant: 'danger',
        message: 'Não foi possível compartilhar o comprovante.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <ModalContainer
      open={Boolean(data)}
      onClose={onClose}
      title={data.tipo === 'venda' ? 'Comprovante de Venda' : 'Comprovante de OS'}
      subtitle={`Código ${data.codigo} • sem anotações internas`}
      size="lg"
      footer={
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
          <button
            type="button"
            disabled={Boolean(busyAction) || loading}
            onClick={() => {
              void handleDownloadPDF();
            }}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-inner border border-rest bg-surface px-3.5 text-xs font-semibold text-ink-primary transition-transform hover:bg-brand-soft active:scale-[0.98] disabled:opacity-50"
          >
            {busyAction === 'pdf' ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-danger" />
            ) : (
              <FileText aria-hidden="true" className="h-4 w-4 text-danger" />
            )}
            <span>PDF</span>
            <Download aria-hidden="true" className="h-3.5 w-3.5 text-ink-secondary" />
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction) || loading}
            onClick={() => {
              void handleDownloadJPEG();
            }}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-inner border border-rest bg-surface px-3.5 text-xs font-semibold text-ink-primary transition-transform hover:bg-brand-soft active:scale-[0.98] disabled:opacity-50"
          >
            {busyAction === 'jpeg' ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-brand-hover" />
            ) : (
              <ImageIcon aria-hidden="true" className="h-4 w-4 text-brand-hover" />
            )}
            <span>JPEG</span>
            <Download aria-hidden="true" className="h-3.5 w-3.5 text-ink-secondary" />
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction) || loading}
            onClick={() => {
              void handlePrint();
            }}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-inner border border-rest bg-surface px-3.5 text-xs font-semibold text-ink-primary transition-transform hover:bg-brand-soft active:scale-[0.98] disabled:opacity-50"
          >
            {busyAction === 'print' ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Printer aria-hidden="true" className="h-4 w-4" />
            )}
            <span>Imprimir</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction) || loading}
            onClick={() => {
              void handleShareWhatsApp();
            }}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-inner bg-success px-4 text-xs font-semibold text-white transition-transform hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
          >
            {busyAction === 'share' ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Share2 aria-hidden="true" className="h-4 w-4" />
            )}
            <span>WhatsApp (JPEG)</span>
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        {feedback ? (
          <div role="status">
            <BadgeStatus
              variant={feedback.variant}
              label={feedback.message}
              className="w-full justify-start rounded-inner py-1.5"
            />
          </div>
        ) : null}

        {loading ? (
          <div className="space-y-3 rounded-inner border border-rest bg-elevated p-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : previewUrl ? (
          <div className="overflow-hidden rounded-inner border border-rest bg-canvas p-2">
            <img
              src={previewUrl}
              alt={`Prévia do comprovante ${data.codigo}`}
              className="mx-auto block max-w-full rounded-inner-compact shadow-sm"
            />
          </div>
        ) : null}
      </div>
    </ModalContainer>
  );
}