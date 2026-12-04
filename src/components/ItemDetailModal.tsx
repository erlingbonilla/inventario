import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Search, MapPin, History, AlertCircle, Layers } from 'lucide-react';
import type { ItemDetailPayload } from '../../lib/types';
import { formatMoney, formatNum, formatSignedNum } from '../lib/formatters';

interface ItemDetailModalProps {
  codigo: string | null;
  bodega: string;
  syncVersion: number;
  manualSyncCount: number;
  authToken: string;
  isGuest?: boolean;
  onClose: () => void;
}

export function ItemDetailModal({
  codigo,
  bodega,
  syncVersion,
  manualSyncCount,
  authToken,
  isGuest = false,
  onClose,
}: ItemDetailModalProps) {
  const [data, setData] = useState<ItemDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locFilter, setLocFilter] = useState('');
  const [invFilter, setInvFilter] = useState('');
  const lastForcedSyncRef = useRef(0);

  useEffect(() => {
    if (!codigo) {
      setData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setLocFilter('');
    setInvFilter('');

    const shouldForce = manualSyncCount > lastForcedSyncRef.current;
    if (shouldForce) lastForcedSyncRef.current = manualSyncCount;
    const refreshQs = shouldForce ? `&refresh=1&ts=${Date.now()}` : '';

    fetch(
      `/api/item?code=${encodeURIComponent(codigo)}&bodega=${encodeURIComponent(bodega)}&v=${syncVersion}${refreshQs}`,
      {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` },
      }
    )
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || 'Error cargando detalle del artículo');
        return json as ItemDetailPayload;
      })
      .then((payload) => {
        if (!cancelled) setData(payload);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Error de red');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [codigo, bodega, syncVersion, manualSyncCount, authToken]);

  useEffect(() => {
    if (!codigo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [codigo, onClose]);

  const filteredLocations = useMemo(() => {
    if (!data) return [];
    const q = locFilter.trim().toLowerCase();
    if (!q) return data.locations;
    return data.locations.filter(
      (loc) =>
        loc.ubicacion.toLowerCase().includes(q) ||
        loc.contadoPor.toLowerCase().includes(q) ||
        loc.sucursal.toLowerCase().includes(q) ||
        loc.fecha.toLowerCase().includes(q) ||
        loc.fechaHora.toLowerCase().includes(q)
    );
  }, [data, locFilter]);

  const filteredInvLocations = useMemo(() => {
    if (!data) return [];
    const q = invFilter.trim().toLowerCase();
    if (!q) return data.invLocations;
    return data.invLocations.filter(
      (inv) =>
        inv.ubicacion.toLowerCase().includes(q) ||
        inv.bodegaWms.toLowerCase().includes(q) ||
        inv.zona.toLowerCase().includes(q) ||
        inv.sucursal.toLowerCase().includes(q)
    );
  }, [data, invFilter]);

  if (!codigo) return null;

  const invSheetLabel = bodega === 'ALL' ? 'InvSuc' : `Inv${bodega}`;

  const difColor = (val: number | null) => {
    if (val === null) return 'text-slate-400';
    if (Math.abs(val) < 0.0001) return 'text-emerald-700 font-medium';
    if (val < 0) return 'text-red-600 font-medium';
    return 'text-blue-600 font-medium';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Detalle de artículo ${codigo}`}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/70 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-sky-700">{codigo}</span>
              <span aria-hidden="true">·</span>
              <span>{bodega === 'ALL' ? 'Consolidado 2026 (Todas las bodegas)' : `Bodega ${bodega}`}</span>
              {data?.baseRecords[0] && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Marca: {data.baseRecords[0].marca || 'Sin marca'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Sistema: <strong className="font-mono text-slate-700">{formatNum(data.baseRecords.reduce((a, b) => a + b.totalAlmacen, 0))}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Físico: <strong className="font-mono text-slate-700">{formatNum(data.baseRecords.reduce((a, b) => a + b.fisico, 0))}</strong>
                  </span>
                  {!isGuest && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        Dif $: <strong className="font-mono text-slate-700">{formatMoney(data.baseRecords.reduce((a, b) => a + b.difMonto, 0))}</strong>
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
            <h2 className="mt-1 truncate text-lg font-semibold text-slate-900">
              {data?.descripcion || 'Cargando información del artículo...'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-sky-600"
            aria-label="Cerrar detalle"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body: Two Windows */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div
                className={`h-72 animate-pulse rounded-lg border border-slate-200 bg-slate-100/70 ${
                  isGuest ? 'lg:col-span-12' : 'lg:col-span-7'
                }`}
              />
              {!isGuest && (
                <div className="h-72 animate-pulse rounded-lg border border-slate-200 bg-slate-100/70 lg:col-span-5" />
              )}
              <div className="h-56 animate-pulse rounded-lg border border-slate-200 bg-slate-100/70 lg:col-span-12" />
            </div>
          ) : error ? (
            <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : data ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Ventana 1 (Principal): Ubicaciones de conteo */}
              <section
                className={`flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white ${
                  isGuest ? 'lg:col-span-12' : 'lg:col-span-7'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/50 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-sky-700" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {isGuest ? 'Ubicaciones de Conteo' : 'Ventana 1 · Ubicaciones de Conteo'}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {data.locations.length} registros · Suma contada:{' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {formatNum(data.totalConteoUnits)}
                        </span>
                      </p>
                    </div>
                  </div>

                  {data.locations.length > 0 && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={locFilter}
                        onChange={(e) => setLocFilter(e.target.value)}
                        placeholder="Filtrar ubicación o persona..."
                        className="h-8 w-52 rounded-md border border-slate-200 bg-white pr-2.5 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {filteredLocations.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      Sin registros en hoja Conteo para esta selección
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Este artículo aún no tiene líneas registradas en Conteo para{' '}
                      {bodega === 'ALL' ? 'ninguna sucursal' : `la bodega ${bodega}`}.
                    </p>
                  </div>
                ) : (
                  <div className="max-h-[420px] overflow-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                        <tr>
                          {bodega === 'ALL' && (
                            <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Suc.</th>
                          )}
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Código de producto</th>
                          <th className="px-3 py-2.5 font-semibold">Descripción del producto</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Contado Por</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Ubicación</th>
                          <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Conteo</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Fecha y Hora</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredLocations.map((loc, idx) => (
                          <tr
                            key={`${loc.sucursal}-${loc.ubicacion}-${loc.contadoPor}-${idx}`}
                            className="hover:bg-slate-50/90"
                          >
                            {bodega === 'ALL' && (
                              <td className="px-3 py-2 font-mono font-medium text-slate-700">
                                {loc.sucursal}
                              </td>
                            )}
                            <td className="px-3 py-2 font-mono text-slate-800 whitespace-nowrap">
                              {loc.codigo}
                            </td>
                            <td className="max-w-[210px] truncate px-3 py-2 text-slate-700" title={loc.descripcion}>
                              {loc.descripcion}
                            </td>
                            <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                              {loc.contadoPor}
                              {loc.origen === 'Reconteo' ? ' (Reconteo)' : ''}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-800 whitespace-nowrap">
                              {loc.ubicacion}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-slate-900">
                              {formatNum(loc.conteo)}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-500 whitespace-nowrap">
                              {loc.fechaHora || loc.fecha || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Ventana 2: Comparativo de diferencias por año (solo Maestro) */}
              {!isGuest && (
                <section className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-5">
                <div className="border-b border-slate-200 bg-slate-50/50 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-sky-700" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Ventana 2 · Comparativo Anual (2023–2026)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Diferencia física: - faltante · + sobrante · 0 cuadrado
                      </p>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Bodega</th>
                        <th className="px-3 py-2.5 text-right font-semibold tabular-nums">2023</th>
                        <th className="px-3 py-2.5 text-right font-semibold tabular-nums">2024</th>
                        <th className="px-3 py-2.5 text-right font-semibold tabular-nums">2025</th>
                        <th className="px-3 py-2.5 text-right font-semibold tabular-nums text-sky-800">
                          2026
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold tabular-nums">Acum.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.historyByBranch.map((row) => {
                        const isSelected = bodega !== 'ALL' && row.sucursal === bodega;
                        return (
                          <tr
                            key={row.sucursal}
                            className={isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50/80'}
                          >
                            <td className="px-3.5 py-2.5 font-semibold text-slate-800">
                              {row.sucursal}
                              {isSelected && (
                                <span className="ml-1.5 text-[11px] font-normal text-sky-700">
                                  (Actual)
                                </span>
                              )}
                            </td>
                            <td className={`px-3 py-2.5 text-right font-mono tabular-nums ${difColor(row.y2023)}`}>
                              {row.y2023 === null ? '—' : formatSignedNum(row.y2023, 2)}
                            </td>
                            <td className={`px-3 py-2.5 text-right font-mono tabular-nums ${difColor(row.y2024)}`}>
                              {row.y2024 === null ? '—' : formatSignedNum(row.y2024, 2)}
                            </td>
                            <td className={`px-3 py-2.5 text-right font-mono tabular-nums ${difColor(row.y2025)}`}>
                              {row.y2025 === null ? '—' : formatSignedNum(row.y2025, 2)}
                            </td>
                            <td className={`px-3 py-2.5 text-right font-mono tabular-nums ${difColor(row.y2026)}`}>
                              {row.y2026 === null ? '—' : formatSignedNum(row.y2026, 2)}
                            </td>
                            <td className={`px-3.5 py-2.5 text-right font-mono tabular-nums ${difColor(row.total)}`}>
                              {formatSignedNum(row.total, 2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
                      <tr>
                        <td className="px-3.5 py-2.5 text-slate-900">Total</td>
                        <td className={`px-3 py-2.5 text-right font-mono tabular-nums ${difColor(data.historyTotals.y2023)}`}>
                          {data.historyTotals.y2023 === null ? '—' : formatSignedNum(data.historyTotals.y2023, 2)}
                        </td>
                        <td className={`px-3 py-2.5 text-right font-mono tabular-nums ${difColor(data.historyTotals.y2024)}`}>
                          {data.historyTotals.y2024 === null ? '—' : formatSignedNum(data.historyTotals.y2024, 2)}
                        </td>
                        <td className={`px-3 py-2.5 text-right font-mono tabular-nums ${difColor(data.historyTotals.y2025)}`}>
                          {data.historyTotals.y2025 === null ? '—' : formatSignedNum(data.historyTotals.y2025, 2)}
                        </td>
                        <td className={`px-3 py-2.5 text-right font-mono tabular-nums ${difColor(data.historyTotals.y2026)}`}>
                          {data.historyTotals.y2026 === null ? '—' : formatSignedNum(data.historyTotals.y2026, 2)}
                        </td>
                        <td className={`px-3.5 py-2.5 text-right font-mono tabular-nums ${difColor(data.historyTotals.total)}`}>
                          {formatSignedNum(data.historyTotals.total, 2)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Branch-level 2026 snapshot if multiple branches exist */}
                {data.baseRecords.length > 0 && (
                  <div className="border-t border-slate-200 bg-slate-50/40 px-4 py-3">
                    <p className="text-xs font-semibold text-slate-700">Detalle Base 2026</p>
                    <div className="mt-2 space-y-1.5">
                      {data.baseRecords.map((rec) => (
                        <div
                          key={`${rec.bodega}-${rec.codigo}`}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
                        >
                          <span>
                            <strong className="font-mono text-slate-800">{rec.bodega}</strong> · Sist:{' '}
                            <span className="font-mono">{formatNum(rec.totalAlmacen)}</span> · Fís:{' '}
                            <span className="font-mono">{formatNum(rec.fisico)}</span>
                          </span>
                          <span className="font-mono">
                            {rec.estatus} ({formatMoney(rec.difMonto)})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                </section>
              )}

              {/* Ventana 3 (Ventana 2 en invitados): Ubicaciones según hoja InvSuc */}
              <section className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-12">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/50 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-sky-700" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {isGuest
                          ? `Ventana 2 · Ubicaciones en ${invSheetLabel}`
                          : `Ventana 3 · Ubicaciones en ${invSheetLabel}`}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {data.invLocations.length}{' '}
                        {data.invLocations.length === 1 ? 'ubicación registrada' : 'ubicaciones registradas'} ·
                        Suma en {invSheetLabel}:{' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {formatNum(data.totalInvUnits)}
                        </span>
                      </p>
                    </div>
                  </div>

                  {data.invLocations.length > 0 && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={invFilter}
                        onChange={(e) => setInvFilter(e.target.value)}
                        placeholder="Filtrar bodega, zona o ubicación..."
                        className="h-8 w-56 rounded-md border border-slate-200 bg-white pr-2.5 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {filteredInvLocations.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-8 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      Sin ubicaciones registradas en {invSheetLabel}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Este artículo no tiene existencias por ubicación en la hoja {invSheetLabel} para{' '}
                      {bodega === 'ALL' ? 'las sucursales cargadas' : `la bodega ${bodega}`}.
                    </p>
                  </div>
                ) : (
                  <div className="max-h-[320px] overflow-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                        <tr>
                          {bodega === 'ALL' && (
                            <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Suc.</th>
                          )}
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Bodega</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Zona</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Ubicación</th>
                          <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Cantidad</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Estado Conteo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredInvLocations.map((inv, idx) => (
                          <tr
                            key={`${inv.sucursal}-${inv.bodegaWms}-${inv.ubicacion}-${idx}`}
                            className="hover:bg-slate-50/90"
                          >
                            {bodega === 'ALL' && (
                              <td className="px-3 py-2 font-mono font-medium text-slate-700 whitespace-nowrap">
                                {inv.sucursal}
                              </td>
                            )}
                            <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                              {inv.bodegaWms || '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                              {inv.zona || '—'}
                            </td>
                            <td className="px-3 py-2 font-mono font-medium text-slate-900 whitespace-nowrap">
                              {inv.ubicacion}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                              {formatNum(inv.cantidad)}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span
                                className={
                                  inv.counted
                                    ? 'font-medium text-emerald-700'
                                    : 'font-medium text-amber-700'
                                }
                              >
                                {inv.counted ? 'Contada' : 'Sin contar'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
