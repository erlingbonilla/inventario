import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, AlertCircle, LogOut } from 'lucide-react';
import {
  BRANCH_META,
  COUNTRY_CODES,
  COUNTRY_META,
  type AuthStatusPayload,
  type AuthUser,
  type BootstrapPayload,
  type BranchCode,
} from '../lib/types';
import { formatDateTimeLocal, formatNum } from './lib/formatters';
import { LoginScreen } from './components/LoginScreen';
import { BaseMonitorView } from './components/BaseMonitorView';
import { ControlMonitorView } from './components/ControlMonitorView';
import { SearchAndIndicatorsView } from './components/SearchAndIndicatorsView';
import { ExecutiveSummaryView } from './components/ExecutiveSummaryView';
import { AnnualSummaryView } from './components/AnnualSummaryView';
import { ItemDetailModal } from './components/ItemDetailModal';

type AppTab = 'base' | 'control' | 'search_indicators' | 'executive' | 'annual';

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusPayload | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string>('');

  const [activeTab, setActiveTab] = useState<AppTab>('base');
  const [selectedBodega, setSelectedBodega] = useState<string>('ALL');
  const [selectedItemCode, setSelectedItemCode] = useState<string | null>(null);

  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [manualSyncCount, setManualSyncCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const isGuest = authUser?.role === 'guest';

  const loadAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
      const json = (await res.json()) as AuthStatusPayload;
      if (res.ok && Array.isArray(json.accounts)) {
        setAuthStatus(json);
      }
    } catch {
      // Fallback status view if transient error
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  const handleAuthenticated = useCallback((user: AuthUser, token: string) => {
    setAuthUser(user);
    setAuthToken(token);
    setActiveTab('base');
    setSelectedBodega(user.role === 'guest' && user.branch ? user.branch : 'ALL');
    setSelectedItemCode(null);
    setData(null);
    setManualSyncCount(0);
    setError(null);
  }, []);

  const handleLogout = useCallback(() => {
    setAuthUser(null);
    setAuthToken('');
    setData(null);
    setManualSyncCount(0);
    setSelectedItemCode(null);
    setActiveTab('base');
    setSelectedBodega('ALL');
    loadAuthStatus();
  }, [loadAuthStatus]);

  const loadBootstrap = useCallback(
    async (forceRefresh = false) => {
      if (!authToken) return;
      if (forceRefresh) setSyncing(true);
      else setLoading(true);
      setError(null);

      const fetchOnce = async (): Promise<Response> => {
        const url = forceRefresh ? `/api/bootstrap?refresh=1&ts=${Date.now()}` : '/api/bootstrap';
        return fetch(url, {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${authToken}`,
            Accept: 'application/json',
          },
        });
      };

      try {
        let res = await fetchOnce();
        if (res.status === 401) {
          handleLogout();
          return;
        }
        let ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('application/json')) {
          // One quiet retry in case preview/proxy briefly served HTML during restart
          await new Promise((resolve) => window.setTimeout(resolve, 900));
          res = await fetchOnce();
          if (res.status === 401) {
            handleLogout();
            return;
          }
          ct = (res.headers.get('content-type') || '').toLowerCase();
        }
        if (!ct.includes('application/json')) {
          throw new Error(
            'El servidor devolvió una página temporal en lugar de datos. Espera unos segundos y presiona Reintentar.'
          );
        }
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || 'Error al sincronizar archivos de OneDrive');
        }
        const payload = json as BootstrapPayload;
        setData(payload);
        if (forceRefresh) {
          setManualSyncCount((c) => c + 1);
        }
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Error de conexión con el servidor';
        const friendly = raw.includes('<!doctype') || raw.includes('Unexpected token')
          ? 'El servidor devolvió una página temporal en lugar de datos. Espera unos segundos y presiona Reintentar.'
          : raw;
        setError(friendly);
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [authToken, handleLogout]
  );

  useEffect(() => {
    if (authToken && authUser) {
      loadBootstrap(false);
    }
  }, [authToken, authUser, loadBootstrap]);

  const handleUnidadMedidaSaved = useCallback(
    (bodega: string, codigo: string, unidadMedida: string, syncVersion: number) => {
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          meta: {
            ...prev.meta,
            syncVersion: syncVersion || prev.meta.syncVersion + 1,
          },
          base: prev.base.map((item) =>
            item.bodega === bodega && item.codigo === codigo
              ? { ...item, unidadMedida }
              : item
          ),
        };
      });
    },
    []
  );

  const handleUnidadMedidaBatchSaved = useCallback(
    (
      updates: Array<{ bodega: string; codigo: string; unidadMedida: string }>,
      syncVersion: number
    ) => {
      if (updates.length === 0) return;
      const map = new Map<string, string>();
      for (const u of updates) {
        map.set(`${u.bodega}||${u.codigo}`, u.unidadMedida);
      }
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          meta: {
            ...prev.meta,
            syncVersion: syncVersion || prev.meta.syncVersion + 1,
          },
          base: prev.base.map((item) => {
            const nextUm = map.get(`${item.bodega}||${item.codigo}`);
            return nextUm !== undefined ? { ...item, unidadMedida: nextUm } : item;
          }),
        };
      });
    },
    []
  );

  if (authLoading && !authStatus) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-xs text-slate-500">
        Verificando acceso...
      </div>
    );
  }

  if (!authUser || !authToken) {
    return (
      <LoginScreen
        status={
          authStatus ?? {
            needsInitialSetup: false,
            accounts: [
              { username: 'Maestro', role: 'master', branch: null, configured: true },
              { username: 'AV_inv', role: 'guest', branch: 'AV', configured: true },
              { username: 'FB_inv', role: 'guest', branch: 'FB', configured: true },
              { username: 'SM_inv', role: 'guest', branch: 'SM', configured: true },
              { username: 'ST_inv', role: 'guest', branch: 'ST', configured: true },
              { username: 'GT_inv', role: 'guest', branch: 'GT', configured: true },
              { username: 'EX_inv', role: 'guest', branch: 'EX', configured: true },
              { username: 'SP_inv', role: 'guest', branch: 'SP', configured: true },
              { username: 'TE_inv', role: 'guest', branch: 'TE', configured: true },
            ],
          }
        }
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const effectiveBodega = isGuest && authUser.branch ? authUser.branch : selectedBodega;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Sticky Top Header & Branch/Sync Toolbar */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
        {/* Top Bar Contract: clean single row on xl+, tidy two-row layout on smaller widths (no scrollbar or clipping) */}
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-3 sm:px-6 xl:flex-nowrap xl:gap-5">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('base');
              }}
              className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 sm:text-lg"
            >
              Control Inventario 2026
            </a>

            <nav
              className="order-3 flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 pt-2 text-[13px] font-medium text-slate-600 xl:order-2 xl:w-auto xl:flex-nowrap xl:gap-5 xl:border-t-0 xl:pt-0"
              aria-label="Navegación principal"
            >
              <button
                type="button"
                onClick={() => setActiveTab('base')}
                className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'base'
                    ? 'border-sky-600 text-slate-900 font-semibold'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                Base 2026
              </button>
              {!isGuest && (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveTab('control')}
                    className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === 'control'
                        ? 'border-sky-600 text-slate-900 font-semibold'
                        : 'border-transparent hover:text-slate-900'
                    }`}
                  >
                    Control y Monitoreo
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('search_indicators')}
                    className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === 'search_indicators'
                        ? 'border-sky-600 text-slate-900 font-semibold'
                        : 'border-transparent hover:text-slate-900'
                    }`}
                  >
                    Buscador e Indicadores
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('executive')}
                    className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === 'executive'
                        ? 'border-sky-600 text-slate-900 font-semibold'
                        : 'border-transparent hover:text-slate-900'
                    }`}
                  >
                    Resumen Gerencial
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('annual')}
                    className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === 'annual'
                        ? 'border-sky-600 text-slate-900 font-semibold'
                        : 'border-transparent hover:text-slate-900'
                    }`}
                  >
                    Comparativo Anual
                  </button>
                </>
              )}
            </nav>

            <div className="order-2 flex items-center gap-2 shrink-0 sm:gap-2.5 xl:order-3">
              <span className="hidden text-xs text-slate-500 sm:inline">
                <span className="hidden 2xl:inline">Sesión: </span>
                <strong className="font-mono text-slate-800">{authUser.username}</strong>
              </span>
              <button
                type="button"
                onClick={() => loadBootstrap(true)}
                disabled={syncing || loading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-600"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {syncing ? 'Sincronizando...' : 'Sincronizar OneDrive'}
                </span>
                <span className="sm:hidden">{syncing ? 'Sinc...' : 'Sincronizar'}</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Cerrar sesión"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 sm:px-3"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Salir</span>
              </button>
            </div>
          </div>
        </header>

        {/* Workspace Toolbar: Branch Selector & Quiet Inline Sync Metadata */}
        <div className="border-b border-slate-200 bg-white/95">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-3">
            {isGuest ? (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span>Sucursal asignada:</span>
                <strong className="font-mono text-sm text-sky-800">{effectiveBodega}</strong>
                <span aria-hidden="true">·</span>
                <span className="text-slate-500">Modo visor (solo lectura y unidades)</span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500">Sucursal 2026:</span>
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setSelectedBodega('ALL')}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      selectedBodega === 'ALL'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Consolidado 2026
                  </button>
                  {COUNTRY_CODES.map((country) => (
                    <div key={country} className="flex items-center gap-0.5 pl-1.5 border-l border-slate-200">
                      <span
                        className="px-1 font-mono text-[10px] font-semibold text-slate-400"
                        title={COUNTRY_META[country].name}
                      >
                        {country}
                      </span>
                      {COUNTRY_META[country].displayBranches.map((branch) => {
                        const isLoaded = data ? data.meta.loadedBranches2026.includes(branch) : false;
                        const active = selectedBodega === branch;
                        const meta = BRANCH_META[branch];
                        return (
                          <button
                            key={branch}
                            type="button"
                            disabled={Boolean(data && !isLoaded)}
                            onClick={() => setSelectedBodega(branch)}
                            title={
                              isLoaded
                                ? `Ver inventario 2026 de ${meta.label}`
                                : `${meta.label} pendiente de subir archivo ${meta.fileHint}.xlsx a OneDrive`
                            }
                            className={`rounded-md px-2 py-1.5 font-mono text-xs font-medium whitespace-nowrap transition-colors ${
                              active
                                ? 'bg-white text-sky-700 shadow-sm font-semibold'
                                : isLoaded
                                ? 'text-slate-700 hover:text-slate-900'
                                : 'cursor-not-allowed text-slate-400 opacity-60'
                            }`}
                          >
                            {branch}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>
                  Cargadas:{' '}
                  <strong className="font-mono text-slate-700">
                    {data.meta.loadedBranches2026.join(', ') || '—'}
                  </strong>
                </span>
                {!isGuest && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{data.meta.files.length} archivos en OneDrive</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{formatNum(data.base.length)} artículos en Base</span>
                <span aria-hidden="true">·</span>
                <span>Actualizado {formatDateTimeLocal(data.meta.syncedAt)}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Viewport */}
      <main className="mx-auto max-w-[1440px] px-6 py-6">
        {data?.meta.warnings && data.meta.warnings.length > 0 && (
          <div className="mb-6 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
            {data.meta.warnings.map((w, idx) => (
              <p key={idx}>{w}</p>
            ))}
          </div>
        )}

        {error && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => loadBootstrap(true)}
              className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              Reintentar
            </button>
          </div>
        )}

        {loading && !data ? (
          <div className="space-y-6">
            <div
              className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
                isGuest ? 'xl:grid-cols-3' : 'xl:grid-cols-4'
              }`}
            >
              {(isGuest ? [0, 1, 2] : [0, 1, 2, 3]).map((i) => (
                <div
                  key={i}
                  className="h-28 animate-pulse rounded-lg border border-slate-200 bg-white"
                />
              ))}
            </div>
            <div className="h-[460px] animate-pulse rounded-lg border border-slate-200 bg-white" />
          </div>
        ) : data ? (
          <>
            {(activeTab === 'base' || isGuest) && (
              <BaseMonitorView
                items={data.base}
                bodega={effectiveBodega}
                filterOptions={data.meta.filterOptions}
                authToken={authToken}
                isGuest={isGuest}
                onSelectItem={(codigo) => setSelectedItemCode(codigo)}
                onUnidadMedidaSaved={handleUnidadMedidaSaved}
              />
            )}

            {!isGuest && activeTab === 'control' && (
              <ControlMonitorView
                bodega={effectiveBodega}
                syncVersion={data.meta.syncVersion}
                manualSyncCount={manualSyncCount}
                authToken={authToken}
                onSelectItem={(codigo) => setSelectedItemCode(codigo)}
              />
            )}

            {!isGuest && activeTab === 'search_indicators' && (
              <SearchAndIndicatorsView
                bodega={effectiveBodega}
                baseItems={data.base}
                syncVersion={data.meta.syncVersion}
                manualSyncCount={manualSyncCount}
                authToken={authToken}
                onSelectItem={(codigo) => setSelectedItemCode(codigo)}
                onUnidadMedidaBatchSaved={handleUnidadMedidaBatchSaved}
              />
            )}

            {!isGuest && activeTab === 'executive' && data.executiveSummary && (
              <ExecutiveSummaryView
                summary={data.executiveSummary}
                loadedBranches2026={data.meta.loadedBranches2026}
                onSelectBranch={(branch: BranchCode) => {
                  setSelectedBodega(branch);
                  setActiveTab('base');
                }}
              />
            )}

            {!isGuest && activeTab === 'annual' && (
              <AnnualSummaryView
                rows={data.annualSummary}
                moneyRows={data.annualMoneySummary}
                files={data.meta.files}
                loadedBranches2026={data.meta.loadedBranches2026}
                pendingBranches2026={data.meta.pendingBranches2026}
              />
            )}
          </>
        ) : null}
      </main>

      {/* Detail Modal (Guest: only Conteo Locations; Master: Ventana 1 + Ventana 2) */}
      <ItemDetailModal
        codigo={selectedItemCode}
        bodega={effectiveBodega}
        syncVersion={data?.meta.syncVersion ?? 0}
        manualSyncCount={manualSyncCount}
        authToken={authToken}
        isGuest={isGuest}
        onClose={() => setSelectedItemCode(null)}
      />
    </div>
  );
}
