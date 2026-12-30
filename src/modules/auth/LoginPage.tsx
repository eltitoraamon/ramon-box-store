import { AlertTriangle, Eye, EyeOff, Lock, LogIn, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { BadgeStatus, Card } from '../../components/ui';
import { isValidEmail, triggerHaptic } from '../../lib/formatters';
import { useAuth } from './AuthContext';

export function LoginPage() {
  const { configured, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!email.trim() || !isValidEmail(email)) {
      setErrorMessage('Informe um e-mail válido.');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Informe sua senha (mínimo de 6 caracteres).');
      return;
    }

    setSubmitting(true);
    const result = await signIn(email, password);
    setSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error);
      return;
    }

    triggerHaptic(15);
  };

  return (
    <div className="app-shell-root flex min-h-[100dvh] w-full flex-col items-center justify-center bg-canvas px-4 py-8 text-ink-primary">
      <div className="w-full max-w-md space-y-5">
        {/* Identidade */}
        <div className="flex flex-col items-center text-center">
          <img
            src="/icon.svg"
            alt="Logo RAMON BOX STORE"
            className="h-14 w-14 rounded-inner shadow-sm"
          />
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink-primary">
            RAMON BOX STORE
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Acesse sua conta para gerenciar a loja
          </p>
        </div>

        <Card elevated>
          {!configured ? (
            <div className="mb-4 rounded-inner border border-rest bg-warning-soft p-3 text-xs text-ink-primary">
              <div className="flex items-start gap-2">
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                />
                <div>
                  <p className="font-semibold text-warning">
                    Configuração pendente
                  </p>
                  <p className="mt-0.5 text-ink-secondary">
                    Defina <code className="font-medium">VITE_SUPABASE_URL</code> e{' '}
                    <code className="font-medium">VITE_SUPABASE_ANON_KEY</code> no
                    arquivo <code className="font-medium">.env</code> para habilitar
                    o login.
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-email"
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
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="voce@ramonboxstore.com.br"
                  className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated pl-10 pr-4 text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:border-focus focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-semibold text-ink-primary"
              >
                Senha
              </label>
              <div className="relative">
                <Lock
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Digite sua senha"
                  className="min-h-[48px] w-full rounded-inner border border-rest bg-elevated pl-10 pr-12 text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:border-focus focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-inner-compact text-ink-secondary hover:bg-brand-soft hover:text-ink-primary"
                >
                  {showPassword ? (
                    <EyeOff aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    <Eye aria-hidden="true" className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {errorMessage ? (
              <div role="alert" className="pt-0.5">
                <BadgeStatus variant="danger" label={errorMessage} className="w-full justify-start rounded-inner py-2" />
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting || !configured}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-inner bg-brand px-4 py-3 text-sm font-semibold text-white motion-gpu hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogIn aria-hidden="true" className="h-4 w-4" />
              <span>{submitting ? 'Entrando...' : 'Entrar'}</span>
            </button>
          </form>
        </Card>

        <p className="text-center text-xs text-ink-secondary">
          Modo online-first • Conexão segura via Supabase Auth
        </p>
      </div>
    </div>
  );
}
