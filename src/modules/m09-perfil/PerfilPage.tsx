import { useMutation } from '@tanstack/react-query';
import { Link2, Mail, Phone, Save, User } from 'lucide-react';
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
  isValidEmail,
  isValidPhoneBR,
  isValidUrl,
  triggerHaptic,
} from '../../lib/formatters';
import { getSupabaseClient } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';

export interface PerfilPageProps {
  embedded?: boolean;
}

export function PerfilPage({ embedded = false }: PerfilPageProps) {
  const { loading, perfil, perfilError, refreshPerfil } = useAuth();

  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [link, setLink] = useState('');
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'danger';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!perfil) return;
    setNome(perfil.nome ?? '');
    setTelefone(perfil.telefone ?? '');
    setEmail(perfil.email ?? '');
    setLink(perfil.link ?? '');
  }, [perfil]);

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!perfil) throw new Error('Perfil não carregado');
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('perfis_usuario')
        .update({
          nome: nome.trim(),
          telefone: telefone.trim() || null,
          email: email.trim() || null,
          link: link.trim() || null,
        })
        .eq('id', perfil.id);

      if (error) {
        throw new Error('Erro ao atualizar perfil');
      }
    },
    onSuccess: async () => {
      triggerHaptic(15);
      await refreshPerfil();
      setFeedback({
        variant: 'success',
        message: 'Perfil atualizado com sucesso.',
      });
    },
    onError: () => {
      setFeedback({
        variant: 'danger',
        message: 'Não foi possível salvar seu perfil. Verifique sua conexão.',
      });
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    if (nome.trim().length < 2) {
      setFeedback({
        variant: 'danger',
        message: 'Informe seu nome completo (mínimo de 2 caracteres).',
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

    if (!isValidEmail(email)) {
      setFeedback({
        variant: 'danger',
        message: 'Informe um endereço de e-mail válido.',
      });
      return;
    }

    if (!isValidUrl(link)) {
      setFeedback({
        variant: 'danger',
        message: 'Informe um link válido começando com https:// ou http://.',
      });
      return;
    }

    updateMutation.mutate();
  };

  if (loading) {
    return (
      <div className="space-y-4">
        {!embedded ? (
          <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
            Perfil do Usuário
          </h1>
        ) : null}
        <SkeletonCard />
      </div>
    );
  }

  if (perfilError) {
    return (
      <div className="space-y-4">
        {!embedded ? (
          <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
            Perfil do Usuário
          </h1>
        ) : null}
        <ErrorState
          title="Erro ao carregar perfil"
          message={perfilError}
          onRetry={() => {
            void refreshPerfil();
          }}
        />
      </div>
    );
  }

  if (!perfil) {
    return (
      <div className="space-y-4">
        {!embedded ? (
          <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
            Perfil do Usuário
          </h1>
        ) : null}
        <EmptyState
          title="Perfil indisponível"
          description="Não encontramos um perfil vinculado à sua conta."
          icon={<User aria-hidden="true" className="h-7 w-7" />}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
              Perfil do Usuário
            </h1>
            <p className="text-sm text-ink-secondary">
              Atualize seus dados pessoais e de contato
            </p>
          </div>
          <BadgeStatus variant="brand" label={perfil.cargo} />
        </div>
      ) : null}

      <Card elevated>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {embedded ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink-primary">
                  Perfil do usuário
                </h2>
                <p className="text-xs text-ink-secondary">
                  Atualize seus dados pessoais e de contato.
                </p>
              </div>
              <BadgeStatus variant="brand" label={perfil.cargo} />
            </div>
          ) : null}

          <div>
            <label
              htmlFor="perfil-nome"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Nome *
            </label>
            <div className="relative">
              <User
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
              />
              <input
                id="perfil-nome"
                type="text"
                required
                value={nome}
                onChange={(event) => setNome(event.target.value)}
                placeholder="Seu nome"
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated pl-10 pr-4 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="perfil-telefone"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Telefone
              </label>
              <div className="relative">
                <Phone
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
                />
                <input
                  id="perfil-telefone"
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
                htmlFor="perfil-email"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                E-mail
              </label>
              <div className="relative">
                <Mail
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
                />
                <input
                  id="perfil-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="voce@ramonboxstore.com.br"
                  className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated pl-10 pr-4 text-sm text-ink-primary focus:border-focus focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="perfil-link"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Link (site, portfólio ou rede social)
            </label>
            <div className="relative">
              <Link2
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
              />
              <input
                id="perfil-link"
                type="url"
                value={link}
                onChange={(event) => setLink(event.target.value)}
                placeholder="https://instagram.com/seuperfil"
                className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated pl-10 pr-4 text-sm text-ink-primary focus:border-focus focus:outline-none"
              />
            </div>
          </div>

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
              <span>{updateMutation.isPending ? 'Salvando...' : 'Salvar perfil'}</span>
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}