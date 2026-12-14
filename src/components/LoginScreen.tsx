import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { AuthStatusPayload, AuthUser } from '../../lib/types';

interface LoginScreenProps {
  status: AuthStatusPayload;
  onAuthenticated: (user: AuthUser, token: string) => void;
}

const GUEST_ACCOUNTS = [
  'AV_inv',
  'FB_inv',
  'SM_inv',
  'ST_inv',
  'GT_inv',
  'EX_inv',
  'SP_inv',
  'TE_inv',
] as const;

export function LoginScreen({ status, onAuthenticated }: LoginScreenProps) {
  const [username, setUsername] = useState<string>('Maestro');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  // First-run initial setup state (when env vars are not set yet)
  const [maestroPass, setMaestroPass] = useState('');
  const [guestPasses, setGuestPasses] = useState<Record<string, string>>({
    AV_inv: '',
    FB_inv: '',
    SM_inv: '',
    ST_inv: '',
    GT_inv: '',
    EX_inv: '',
    SP_inv: '',
    TE_inv: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedSpec = status.accounts.find((a) => a.username === username);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const json = (await res.json()) as { user?: AuthUser; token?: string; error?: string };
      if (!res.ok || !json.user || !json.token) {
        throw new Error(json?.error || 'Credenciales inválidas');
      }
      onAuthenticated(json.user, json.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInitialSetup = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          maestroPassword: maestroPass,
          guestPasswords: guestPasses,
        }),
      });
      const json = (await res.json()) as { user?: AuthUser; token?: string; error?: string };
      if (!res.ok || !json.user || !json.token) {
        throw new Error(json?.error || 'No se pudo completar la configuración');
      }
      onAuthenticated(json.user, json.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al configurar contraseñas');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 text-slate-900">
      <div className="w-full max-w-md overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-slate-50/70 px-6 py-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-sky-700 text-white">
              {status.needsInitialSetup ? (
                <KeyRound className="h-4 w-4" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                Control Inventario 2026
              </h1>
              <p className="text-xs text-slate-500">
                {status.needsInitialSetup
                  ? 'Configuración inicial de contraseñas'
                  : 'Acceso por rol y sucursal'}
              </p>
            </div>
          </div>
        </div>

        {status.needsInitialSetup ? (
          <form onSubmit={handleInitialSetup} className="space-y-4 px-6 py-5">
            <p className="text-xs leading-relaxed text-slate-600">
              Define la contraseña del rol <strong className="text-slate-900">Maestro</strong> y,
              opcionalmente, las contraseñas de los visores por sucursal. Para producción en Vercel,
              configura también estas variables de entorno en el panel del proyecto.
            </p>

            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="setup-maestro-pass"
                className="block text-xs font-semibold text-slate-800"
              >
                Contraseña Maestro (acceso completo)
              </label>
              <input
                id="setup-maestro-pass"
                type="password"
                required
                minLength={4}
                maxLength={128}
                value={maestroPass}
                onChange={(e) => setMaestroPass(e.target.value)}
                placeholder="Mínimo 4 caracteres"
                className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div className="border-t border-slate-100 pt-3">
              <p className="mb-2 text-xs font-semibold text-slate-700">
                Contraseñas de Invitados (solo lectura por bodega)
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {GUEST_ACCOUNTS.map((acc) => {
                  const branch = acc.slice(0, 2);
                  return (
                    <div key={acc}>
                      <label
                        htmlFor={`setup-${acc}`}
                        className="block font-mono text-[11px] font-medium text-slate-600"
                      >
                        {acc} ({branch})
                      </label>
                      <input
                        id={`setup-${acc}`}
                        type="password"
                        maxLength={128}
                        value={guestPasses[acc] ?? ''}
                        onChange={(e) =>
                          setGuestPasses((prev) => ({ ...prev, [acc]: e.target.value }))
                        }
                        placeholder={`Ej. ${branch}123`}
                        className="mt-1 h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-md bg-sky-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {submitting ? 'Guardando...' : 'Guardar accesos y entrar como Maestro'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4 px-6 py-5">
            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="login-user" className="block text-xs font-semibold text-slate-700">
                Usuario / Rol
              </label>
              <select
                id="login-user"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setError(null);
                }}
                className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                {status.accounts.map((acc) => (
                  <option key={acc.username} value={acc.username}>
                    {acc.username}{' '}
                    {acc.role === 'master'
                      ? '— Maestro (acceso total)'
                      : `— Invitado (solo Base ${acc.branch}${
                          acc.branch === 'GT'
                            ? ' · Guatemala'
                            : acc.branch === 'EX' || acc.branch === 'SP' || acc.branch === 'TE'
                            ? ' · Honduras'
                            : ' · El Salvador'
                        })`}
                  </option>
                ))}
              </select>
              {selectedSpec && !selectedSpec.configured && (
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Este usuario aún no tiene contraseña asignada en el servidor.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="login-pass" className="block text-xs font-semibold text-slate-700">
                Contraseña
              </label>
              <div className="relative mt-1">
                <input
                  id="login-pass"
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Ingresa tu contraseña"
                  autoComplete="current-password"
                  className="h-10 w-full rounded-md border border-slate-200 bg-white pr-10 pl-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                  aria-label={showPass ? 'Ocultar contraseña' : 'Ver contraseña'}
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="h-10 w-full rounded-md bg-sky-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-60"
            >
              {submitting ? 'Verificando...' : 'Ingresar'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
