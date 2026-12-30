import { Camera, CameraOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BadgeStatus, ModalContainer } from '../../components/ui';
import { triggerHaptic } from '../../lib/formatters';

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
}

export interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

/**
 * Atalho de leitura de código de barras pela câmera (HTTPS/PWA — RF-005).
 * Usa a API nativa BarcodeDetector com fallback gracioso para entrada manual
 * quando não houver suporte (ex.: iOS Safari ou navegadores desktop).
 */
export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!open) return;

    const DetectorCtor = (
      window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
    ).BarcodeDetector;

    if (!DetectorCtor || !navigator.mediaDevices?.getUserMedia) {
      setSupported(false);
      setStatusMessage(
        'Seu navegador não suporta leitura automática pela câmera. Digite o código abaixo.'
      );
      return;
    }

    setSupported(true);
    setStatusMessage('Aponte a câmera para o código de barras...');

    let stream: MediaStream | null = null;
    let frameId = 0;
    let cancelled = false;

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const detector = new DetectorCtor({
          formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'qr_code'],
        });

        const scan = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const results = await detector.detect(videoRef.current);
            const raw = results.find((item) => item.rawValue)?.rawValue?.trim();
            if (raw) {
              triggerHaptic(15);
              onDetected(raw);
              onClose();
              return;
            }
          } catch {
            // Ignora quadros sem leitura válida
          }
          frameId = window.requestAnimationFrame(() => {
            void scan();
          });
        };

        frameId = window.requestAnimationFrame(() => {
          void scan();
        });
      } catch {
        setSupported(false);
        setStatusMessage(
          'Não foi possível acessar a câmera. Verifique as permissões HTTPS ou digite o código manualmente.'
        );
      }
    };

    void start();

    return () => {
      cancelled = true;
      if (frameId) window.cancelAnimationFrame(frameId);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [open, onClose, onDetected]);

  return (
    <ModalContainer
      open={open}
      onClose={onClose}
      title="Ler código de barras"
      subtitle="Leitura via câmera (HTTPS/PWA) ou digitação manual"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-inner border border-rest bg-surface px-4 text-sm font-semibold text-ink-secondary hover:bg-canvas"
          >
            Fechar
          </button>
          <button
            type="button"
            disabled={!manualCode.trim()}
            onClick={() => {
              triggerHaptic(15);
              onDetected(manualCode.trim());
              setManualCode('');
              onClose();
            }}
            className="min-h-[48px] rounded-inner bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            Usar código digitado
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {supported ? (
          <div className="relative overflow-hidden rounded-inner border border-rest bg-ink-primary">
            <video
              ref={videoRef}
              playsInline
              muted
              className="aspect-video w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-brand/80" />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 rounded-inner border border-rest bg-elevated px-4 py-8 text-center text-ink-secondary">
            <CameraOff aria-hidden="true" className="h-8 w-8 text-warning" />
            <p className="text-sm">{statusMessage}</p>
          </div>
        )}

        {supported && statusMessage ? (
          <BadgeStatus
            variant="brand"
            label={statusMessage}
            icon={<Camera aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
            className="w-full justify-start rounded-inner py-1.5"
          />
        ) : null}

        <div>
          <label
            htmlFor="manual-barcode"
            className="mb-1.5 block text-xs font-semibold text-ink-primary"
          >
            Ou digite manualmente
          </label>
          <input
            id="manual-barcode"
            type="text"
            inputMode="numeric"
            value={manualCode}
            onChange={(event) => setManualCode(event.target.value)}
            placeholder="7890000000000"
            className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated px-3.5 text-sm text-ink-primary focus:border-focus focus:outline-none"
          />
        </div>
      </div>
    </ModalContainer>
  );
}
