import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  HardDriveDownload,
  Instagram,
  Phone,
  Save,
  Settings,
  Share2,
  Store,
  User,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  BadgeStatus,
  Card,
  EmptyState,
  ErrorState,
  SkeletonCard,
} from '../../components/ui';
import {
  formatPhoneBR,
  isValidPhoneBR,
  isValidUrl,
  normalizeInstagramUrl,
  triggerHaptic,
} from '../../lib/formatters';
import { getSupabaseClient } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { PerfilPage } from '../m09-perfil/PerfilPage';

type ConfigTab = 'loja' | 'perfil' | 'backup';

interface UltimoBackupMeta {
  dataIso: string;
  arquivo: string;
  totalRegistros: number;
}

const BACKUP_TABLES = [
  'categorias',
  'fornecedores',
  'produtos',
  'clientes',
  'vendas',
  'venda_itens',
  'ordens_servico',
  'os_servicos_itens',
  'cartoes_credito',
  'lancamentos_financeiros',
  'tarefas',
  'metas_mensais',
] as const;

function getBackupMetaKey(lojaId: string | null): string {
  return `rbs_ultimo_backup_${lojaId ?? 'default'}`;
}

function formatDateTimeBR(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildBackupFileName(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `backup-ramon-box-store-${y}-${m}-${d}_${hh}-${mm}.json`;
}

export function ConfiguracoesLojaPage() {
  const { perfil } = useAuth();
  const queryClient = useQueryClient();
  const lojaId = perfil?.loja_id ?? null;

  const [tab, setTab] = useState<ConfigTab>('loja');

  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [instagram, setInstagram] = useState('');
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'danger';
    message: string;
  } | null>(null);

  // Backup (Opção 1: JSON completo + Share nativo para Google Drive)
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<{
    variant: 'success' | 'danger';
    message: string;
  } | null>(null);
  const [ultimoBackup, setUltimoBackup] = useState<UltimoBackupMeta | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(getBackupMetaKey(lojaId));
      if (raw) {
        setUltimoBackup(JSON.parse(raw) as UltimoBackupMeta);
      }
    } catch {
      setUltimoBackup(null);
    }
  }, [lojaId]);

  const queryKey = ['loja', lojaId];

  const {
    data: loja,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey,
    enabled: Boolean(lojaId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('lojas')
        .select('*')
        .eq('id', lojaId as string)
        .maybeSingle();

      if (error) {
        throw new Error('Erro ao buscar configurações');
      }
      return data;
    },
  });

  useEffect(() => {
    if (!loja) return;
    setNome(loja.nome ?? '');
    setTelefone(loja.telefone ?? '');
    setInstagram(loja.instagram ?? '');
  }, [loja]);

  const updateMutation = useMutation({
    mutationFn: async (values: {
      nome: string;
      telefone: string | null;
      instagram: string | null;
    }) => {
      if (!lojaId) throw new Error('Loja não identificada');
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('lojas')
        .update(values)
        .eq('id', lojaId);
      if (error) throw new Error('Erro ao salvar configurações');
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await queryClient.invalidateQueries({ queryKey });
      setFeedback({
        variant: 'success',
        message: 'Configurações salvas com sucesso.',
      });
    },
    onError: () => {
      setFeedback({
        variant: 'danger',
        message: 'Não foi possível salvar as configurações. Verifique sua conexão.',
      });
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    if (nome.trim().length < 2) {
      setFeedback({
        variant: 'danger',
        message: 'Informe o nome da loja (mínimo de 2 caracteres).',
      });
      return;
    }

    if (!isValidPhoneBR(telefone)) {
      setFeedback({
        variant: 'danger',
        message: 'Informe um telefone válido com DDD (10 ou 11 dígitos).',
      });
      return;
    }

    const instagramUrl = normalizeInstagramUrl(instagram);
    if (instagramUrl && !isValidUrl(instagramUrl)) {
      setFeedback({
        variant: 'danger',
        message: 'Informe um @usuário ou link completo válido do Instagram.',
      });
      return;
    }

    updateMutation.mutate({
      nome: nome.trim(),
      telefone: telefone.trim() || null,
      instagram: instagramUrl || null,
    });
  };

  const gerarArquivoBackup = async (mode: 'download' | 'share') => {
    if (!lojaId) {
      setBackupFeedback({
        variant: 'danger',
        message: 'Loja não identificada para gerar o backup.',
      });
      return;
    }

    setBackupBusy(true);
    setBackupFeedback(null);

    try {
      const supabase = getSupabaseClient();
      const db = supabase as unknown as {
        from: (table: string) => {
          select: (cols: string) => {
            eq: (col: string, val: unknown) => Promise<{
              data: unknown[] | null;
              error: { message: string } | null;
            }>;
          };
        };
      };

      const tabelasData: Record<string, unknown[]> = {
        lojas: loja ? [loja] : [],
      };
      const avisos: string[] = [];
      let totalRegistros = loja ? 1 : 0;

      const results = await Promise.all(
        BACKUP_TABLES.map(async (table) => {
          const { data, error } = await db
            .from(table)
            .select('*')
            .eq('loja_id', lojaId);
          return { table, data, error };
        })
      );

      for (const res of results) {
        if (res.error) {
          avisos.push(`${res.table}: ${res.error.message}`);
          tabelasData[res.table] = [];
        } else {
          const rows = res.data ?? [];
          tabelasData[res.table] = rows;
          totalRegistros += rows.length;
        }
      }

      const fileName = buildBackupFileName();
      const payload = {
        sistema: 'RAMON BOX STORE',
        versao_backup: '1.1',
        gerado_em: new Date().toISOString(),
        loja_id: lojaId,
        loja_nome: loja?.nome ?? 'RAMON BOX STORE',
        total_registros: totalRegistros,
        avisos,
        dados: tabelasData,
      };

      const jsonText = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json' });
      const file = new File([blob], fileName, { type: 'application/json' });

      let compartilhou = false;
      if (
        mode === 'share' &&
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: 'Backup RAMON BOX STORE',
          text: `Backup completo (${totalRegistros} registros) — salve no seu Google Drive.`,
          files: [file],
        });
        compartilhou = true;
      }

      if (!compartilhou) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      }

      const meta: UltimoBackupMeta = {
        dataIso: new Date().toISOString(),
        arquivo: fileName,
        totalRegistros,
      };
      setUltimoBackup(meta);
      try {
        localStorage.setItem(getBackupMetaKey(lojaId), JSON.stringify(meta));
      } catch {
        // ignora erro de storage
      }

      triggerHaptic(15);
      setBackupFeedback({
        variant: 'success',
        message: compartilhou
          ? `Backup com ${totalRegistros} registros pronto! Escolha o Google Drive para salvar.`
          : `Backup baixado (${fileName} — ${totalRegistros} registros). Agora basta enviar para sua pasta no Google Drive.`,
      });
    } catch (err) {
      // Usuário cancelou o compartilhamento nativo
      if (err instanceof Error && err.name === 'AbortError') {
        setBackupFeedback(null);
      } else {
        setBackupFeedback({
          variant: 'danger',
          message: 'Não foi possível gerar o backup. Verifique sua conexão e tente novamente.',
        });
      }
    } finally {
      setBackupBusy(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
          Configurações
        </h1>
        <SkeletonCard />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
          Configurações
        </h1>
        <ErrorState
          title="Não foi possível carregar as configurações"
          onRetry={() => {
            void refetch();
          }}
        />
      </div>
    );
  }

  if (!loja) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
          Configurações
        </h1>
        <EmptyState
          title="Loja não encontrada"
          description="Não foi possível localizar os dados da sua loja."
          icon={<Settings aria-hidden="true" className="h-7 w-7" />}
        />
      </div>
    );
  }

  const instagramPreview = normalizeInstagramUrl(instagram);
  const tabs: Array<{ id: ConfigTab; label: string; icon: typeof Store }> = [
    { id: 'loja', label: 'Loja', icon: Store },
    { id: 'perfil', label: 'Perfil', icon: User },
    { id: 'backup', label: 'Backup', icon: HardDriveDownload },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
          Configurações
        </h1>
        <p className="text-sm text-ink-secondary">
          Dados da loja, seu perfil de usuário e cópia de segurança dos dados
        </p>
      </div>

      {/* Abas */}
      <div
        role="tablist"
        aria-label="Seções de configurações"
        className="flex gap-1.5 overflow-x-auto rounded-outer-compact border border-rest bg-elevated/85 p-1.5 backdrop-blur-md"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                triggerHaptic(8);
                setTab(t.id);
              }}
              className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-inner-compact px-3.5 text-xs font-semibold motion-gpu transition-transform active:scale-95 ${
                active ? 'bg-brand text-white' : 'text-ink-secondary hover:bg-brand-soft'
              }`}
            >
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'perfil' ? (
        <PerfilPage embedded />
      ) : tab === 'backup' ? (
        <Card elevated>
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="inline-flex items-center gap-1.5 text-lg font-semibold text-ink-primary">
                  <CloudUpload aria-hidden="true" className="h-5 w-5 text-brand-hover" />
                  <span>Backup para Google Drive</span>
                </h2>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Gere um arquivo completo (.json) com produtos, categorias, clientes,
                  fornecedores, vendas, OS, financeiro, cartões, tarefas e metas.
                </p>
              </div>
              {ultimoBackup ? (
                <BadgeStatus
                  variant="success"
                  label={`Último: ${formatDateTimeBR(ultimoBackup.dataIso)}`}
                />
              ) : (
                <BadgeStatus variant="warning" label="Nenhum backup local ainda" />
              )}
            </div>

            {ultimoBackup ? (
              <div className="flex items-start gap-2.5 rounded-inner border border-rest bg-elevated p-3.5 text-xs text-ink-secondary">
                <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                <div className="min-w-0">
                  <p className="font-semibold text-ink-primary">
                    Último backup gerado em {formatDateTimeBR(ultimoBackup.dataIso)}
                  </p>
                  <p className="truncate">
                    {ultimoBackup.arquivo} •{' '}
                    <span className="tabular-value">{ultimoBackup.totalRegistros}</span>{' '}
                    registros exportados
                  </p>
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => {
                  void gerarArquivoBackup('download');
                }}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner bg-brand px-5 text-sm font-semibold text-white transition-transform active:scale-95 hover:bg-brand-hover disabled:opacity-60"
              >
                <Download aria-hidden="true" className="h-4 w-4" />
                <span>{backupBusy ? 'Gerando backup...' : 'Baixar backup (.json)'}</span>
              </button>

              <button
                type="button"
                disabled={backupBusy}
                onClick={() => {
                  void gerarArquivoBackup('share');
                }}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-inner border border-rest bg-brand-soft px-5 text-sm font-semibold text-brand-hover transition-transform active:scale-95 hover:bg-brand hover:text-white disabled:opacity-60"
              >
                <Share2 aria-hidden="true" className="h-4 w-4" />
                <span>Enviar para Google Drive</span>
              </button>
            </div>

            {backupFeedback ? (
              <div role="status">
                <BadgeStatus
                  variant={backupFeedback.variant}
                  label={backupFeedback.message}
                  className="w-full justify-start rounded-inner py-2"
                />
              </div>
            ) : null}

            <div className="rounded-inner border border-rest bg-elevated p-3.5 text-xs text-ink-secondary space-y-1.5">
              <p className="font-semibold text-ink-primary">Como guardar no Google Drive:</p>
              <p>
                • <strong>No celular:</strong> toque em <strong>Enviar para Google Drive</strong> e
                escolha o app do Google Drive na tela de compartilhamento.
              </p>
              <p>
                • <strong>No computador:</strong> clique em <strong>Baixar backup (.json)</strong>{' '}
                e arraste o arquivo baixado para sua pasta de backups no{' '}
                <a
                  href="https://drive.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-brand-hover underline"
                >
                  Google Drive
                </a>
                .
              </p>
            </div>
          </div>
        </Card>
      ) : (
        <Card elevated>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="loja-nome"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Nome da loja *
              </label>
              <div className="relative">
                <Store
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
                />
                <input
                  id="loja-nome"
                  type="text"
                  required
                  value={nome}
                  onChange={(event) => setNome(event.target.value)}
                  placeholder="RAMON BOX STORE"
                  className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated pl-10 pr-4 text-sm text-ink-primary focus:border-focus focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="loja-telefone"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Telefone / WhatsApp da loja
              </label>
              <div className="relative">
                <Phone
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
                />
                <input
                  id="loja-telefone"
                  type="tel"
                  value={telefone}
                  onChange={(event) => setTelefone(formatPhoneBR(event.target.value))}
                  placeholder="(79) 99999-9999"
                  className="tabular-value min-h-[48px] w-full rounded-inner border border-rest bg-elevated pl-10 pr-4 text-sm text-ink-primary focus:border-focus focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="loja-instagram"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Link do Instagram (QR Code dos comprovantes)
              </label>
              <div className="relative">
                <Instagram
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
                />
                <input
                  id="loja-instagram"
                  type="text"
                  value={instagram}
                  onChange={(event) => setInstagram(event.target.value)}
                  placeholder="@ramonboxstore ou https://instagram.com/ramonboxstore"
                  className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated pl-10 pr-4 text-sm text-ink-primary focus:border-focus focus:outline-none"
                />
              </div>
              {instagramPreview ? (
                <p className="mt-1 truncate text-xs text-ink-secondary">
                  Destino do QR Code: <span className="font-medium">{instagramPreview}</span>
                </p>
              ) : null}
            </div>

            <p className="rounded-inner border border-rest bg-elevated px-3.5 py-2.5 text-xs text-ink-secondary">
              As <strong>metas mensais</strong> agora ficam em{' '}
              <strong>Financeiro → Metas</strong>, junto com as ações e o histórico por mês.
            </p>

            {feedback ? (
              <div role="status">
                <BadgeStatus
                  variant={feedback.variant}
                  label={feedback.message}
                  className="w-full justify-start rounded-inner py-2"
                />
              </div>
            ) : null}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={updateMutation.isPending}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-inner bg-brand px-6 py-3 text-sm font-semibold text-white motion-gpu transition-transform active:scale-95 hover:bg-brand-hover disabled:opacity-60 sm:w-auto"
              >
                <Save aria-hidden="true" className="h-4 w-4" />
                <span>
                  {updateMutation.isPending ? 'Salvando...' : 'Salvar configurações'}
                </span>
              </button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}