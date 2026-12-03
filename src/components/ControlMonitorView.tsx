import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileWarning,
  MapPinOff,
  Search,
} from 'lucide-react';
import type { ControlMonitorPayload } from '../../lib/types';
import { formatMoney, formatNum } from '../lib/formatters';
import { MultiSelectFilter } from './MultiSelectFilter';

interface ControlMonitorViewProps {
  bodega: string;
  syncVersion: number;
  manualSyncCount: number;
  authToken: string;
  onSelectItem: (codigo: string) => void;
}

export function ControlMonitorView({
  bodega,
  syncVersion,
  manualSyncCount,
  authToken,
  onSelectItem,
}: ControlMonitorViewProps) {
  const [data, setData] = useState<ControlMonitorPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastForcedSyncRef = useRef(0);

  // Filters for Block 1 (Repeated Keys) & Block 2 (Not in Base)
  const [dupSearch, setDupSearch] = useState('');
  const [notInBaseSearch, setNotInBaseSearch] = useState('');
  const [collapsedLocs, setCollapsedLocs] = useState<Set<string>>(new Set());
  const [collapsedCodes, setCollapsedCodes] = useState<Set<string>>(new Set());

  // Filters & Pagination for Block 3 (Inv<Branch> Uncounted Locations)
  const [invSearch, setInvSearch] = useState('');
  const [debouncedInvSearch, setDebouncedInvSearch] = useState('');
  const [selectedZonas, setSelectedZonas] = useState<string[]>([]);
  const [selectedBodegasWms, setSelectedBodegasWms] = useState<string[]>([]);
  const [invPage, setInvPage] = useState(1);
  const [invPageSize, setInvPageSize] = useState(100);
  const [exportingInv, setExportingInv] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedInvSearch(invSearch);
      setInvPage(1);
    }, 240);
    return () => clearTimeout(t);
  }, [invSearch]);

  useEffect(() => {
    setInvPage(1);
    setSelectedZonas([]);
    setSelectedBodegasWms([]);
  }, [bodega]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const shouldForce = manualSyncCount > lastForcedSyncRef.current;
    if (shouldForce) {
      lastForcedSyncRef.current = manualSyncCount;
    }

    const params = new URLSearchParams({
      bodega,
      q: debouncedInvSearch,
      zona: selectedZonas.join('|'),
      bodegaWms: selectedBodegasWms.join('|'),
      page: String(invPage),
      pageSize: String(invPageSize),
      v: String(syncVersion),
      ...(shouldForce ? { refresh: '1', ts: String(Date.now()) } : {}),
    });

    fetch(`/api/control?${params.toString()}`, {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || 'Error cargando Control y Monitoreo');
        return json as ControlMonitorPayload;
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
  }, [
    bodega,
    debouncedInvSearch,
    selectedZonas,
    selectedBodegasWms,
    invPage,
    invPageSize,
    syncVersion,
    manualSyncCount,
    authToken,
  ]);

  const filteredRepeated = useMemo(() => {
    if (!data) return [];
    const q = dupSearch.trim().toLowerCase();
    if (!q) return data.repeatedLocations;
    return data.repeatedLocations
      .map((loc) => {
        const locMatches =
          loc.ubicacion.toLowerCase().includes(q) || loc.bodegaWms.toLowerCase().includes(q);
        if (locMatches) return loc;
        const matchingCodes = loc.codes.filter(
          (c) =>
            c.codigo.toLowerCase().includes(q) ||
            c.descripcion.toLowerCase().includes(q) ||
            c.entries.some((e) => e.contadoPor.toLowerCase().includes(q))
        );
        if (matchingCodes.length === 0) return null;
        return {
          ...loc,
          codes: matchingCodes,
          totalUbicacion: matchingCodes.reduce((acc, c) => acc + c.totalContado, 0),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [data, dupSearch]);

  const filteredNotInBase = useMemo(() => {
    if (!data) return [];
    const q = notInBaseSearch.trim().toLowerCase();
    if (!q) return data.notInBase;
    return data.notInBase.filter(
      (item) =>
        item.codigo.toLowerCase().includes(q) ||
        item.descripcion.toLowerCase().includes(q) ||
        item.tipo.toLowerCase().includes(q)
    );
  }, [data, notInBaseSearch]);

  const notInBaseTotals = useMemo(() => {
    let unidades = 0;
    let total = 0;
    for (const r of filteredNotInBase) {
      unidades += r.unidadesContadas;
      if (r.total !== null) total += r.total;
    }
    return { unidades, total };
  }, [filteredNotInBase]);

  const toggleLocCollapse = (key: string) => {
    setCollapsedLocs((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleCodeCollapse = (key: string) => {
    setCollapsedCodes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const exportNotInBaseCsv = () => {
    const headers = [
      'Sucursal',
      'Código',
      'Tipo',
      'Descripción',
      'Precio',
      'Unidades contadas',
      'Total',
      'Fuente',
    ];
    const escape = (v: string | number | null) => {
      const s = v === null ? 'Sin info' : String(v);
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.join(';')];
    for (const r of filteredNotInBase) {
      lines.push(
        [
          r.sucursal,
          r.codigo,
          r.tipo,
          r.descripcion,
          r.precio,
          r.unidadesContadas,
          r.total,
          r.fuente,
        ]
          .map(escape)
          .join(';')
      );
    }
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Codigos_Conteo_No_En_Base_${bodega}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportUncountedCsv = async () => {
    if (exportingInv) return;
    setExportingInv(true);
    try {
      const params = new URLSearchParams({
        bodega,
        q: debouncedInvSearch,
        zona: selectedZonas.join('|'),
        bodegaWms: selectedBodegasWms.join('|'),
        export: '1',
        v: String(syncVersion),
      });
      const res = await fetch(`/api/control?${params.toString()}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = (await res.json()) as ControlMonitorPayload;
      if (!res.ok) throw new Error('Error exportando ubicaciones');

      const headers = [
        'Sucursal',
        'Bodega WMS',
        'Zona',
        'Ubicación',
        'Producto #',
        'Descripción',
        'Cantidad',
      ];
      const escape = (v: string | number) => {
        const s = String(v ?? '');
        return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const lines = [headers.join(';')];
      for (const r of json.uncountedLocations) {
        lines.push(
          [r.sucursal, r.bodegaWms, r.zona, r.ubicacion, r.codigo, r.descripcion, r.cantidad]
            .map(escape)
            .join(';')
        );
      }
      const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Ubicaciones_Sin_Contar_${bodega}_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingInv(false);
    }
  };

  const zonaOptions = useMemo(
    () => (data?.invSummary.zonas ?? []).map((z) => ({ value: z, label: z })),
    [data]
  );
  const bodegaWmsOptions = useMemo(
    () => (data?.invSummary.bodegasWms ?? []).map((b) => ({ value: b, label: b })),
    [data]
  );

  const invTotalFiltered = data?.uncountedTotalFiltered ?? 0;
  const invTotalPages = Math.max(1, Math.ceil(invTotalFiltered / invPageSize));
  const safeInvPage = Math.min(invPage, invTotalPages);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-lg border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-8">
      {/* Top 3 Control KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Llaves repetidas en Conteo
            </span>
            {data.repeatedCount === 0 ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-600" />
            )}
          </div>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              data.repeatedCount === 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatNum(data.repeatedCount)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Llave única: Bodega + Código + Ubicación + Lote # + # Serie
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Códigos en Conteo no en Base
            </span>
            <FileWarning className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {formatNum(data.notInBase.length)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Valorización estimada:{' '}
            <strong className="font-mono text-blue-600">
              {formatMoney(
                data.notInBase.reduce((acc, r) => acc + (r.total ?? 0), 0)
              )}
            </strong>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Ubicaciones Inv{bodega === 'ALL' ? '<Suc>' : bodega} sin contar
            </span>
            <span className="font-mono text-xs font-semibold text-sky-700">
              {data.invSummary.pctCounted.toFixed(1)}% contado
            </span>
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {formatNum(data.invSummary.uncountedLines)}{' '}
            <span className="text-sm font-normal text-slate-500">
              / {formatNum(data.invSummary.totalLines)}
            </span>
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-sky-600 transition-all duration-300"
              style={{ width: `${Math.min(100, data.invSummary.pctCounted)}%` }}
            />
          </div>
        </div>
      </div>

      {/* BLOCK 1: Llaves repetidas en Conteo (Pivot-style grouped table) */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/60 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              1. Llaves Repetidas en Hoja Conteo
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Agrupación por Bodega, Ubicación y Código cuando se repite la llave{' '}
              <span className="font-mono text-slate-700">
                Bodega + Código + Ubicación + Lote # + # Serie
              </span>
            </p>
          </div>
          {data.repeatedLocations.length > 0 && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={dupSearch}
                onChange={(e) => setDupSearch(e.target.value)}
                placeholder="Filtrar bodega, ubicación, código..."
                className="h-8 w-64 rounded-md border border-slate-200 bg-white pr-2.5 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
              />
            </div>
          )}
        </div>

        {data.repeatedLocations.length === 0 ? (
          <div className="flex items-center gap-3 px-6 py-8 text-xs text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Sin llaves repetidas en Conteo para{' '}
              {bodega === 'ALL' ? 'las sucursales cargadas' : `la sucursal ${bodega}`}. Cada combinación de Bodega + Código + Ubicación + Lote # + # Serie es única.
            </span>
          </div>
        ) : filteredRepeated.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500">
            No hay llaves repetidas que coincidan con la búsqueda.
          </div>
        ) : (
          <div className="max-h-[460px] overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-sky-50 text-slate-800">
                <tr>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Bodega</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Ubicación</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Código de producto</th>
                  <th className="min-w-[240px] px-3 py-2.5 font-semibold">Descripción del producto</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Contado Por</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Fecha conteo</th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Suma de Cant. Contada</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRepeated.map((locGroup) => {
                  const locKey = `${locGroup.sucursal}||${locGroup.bodegaWms}||${locGroup.ubicacion}`;
                  const isLocCollapsed = collapsedLocs.has(locKey);
                  return (
                    <Fragment key={locKey}>
                      {locGroup.codes.map((codeGroup, cIdx) => {
                        const codeKey = `${locKey}||${codeGroup.codigo}||${codeGroup.lote}||${codeGroup.serie}`;
                        const isCodeCollapsed = collapsedCodes.has(codeKey);
                        const showLocCell = cIdx === 0;
                        const loteSerieTag = [
                          codeGroup.lote ? `Lote: ${codeGroup.lote}` : '',
                          codeGroup.serie ? `Serie: ${codeGroup.serie}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ');

                        if (isLocCollapsed && !showLocCell) return null;

                        return (
                          <Fragment key={codeKey}>
                            {isLocCollapsed ? null : (
                              <>
                                {!isCodeCollapsed &&
                                  codeGroup.entries.map((entry, eIdx) => {
                                    const showCodeCell = eIdx === 0;
                                    const showLocHere = showLocCell && eIdx === 0;
                                    return (
                                      <tr key={`${codeKey}-${eIdx}`} className="hover:bg-slate-50/80">
                                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                          {showLocHere ? (locGroup.bodegaWms || '—') : null}
                                        </td>
                                        <td className="px-3 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                                          {showLocHere ? (
                                            <button
                                              type="button"
                                              onClick={() => toggleLocCollapse(locKey)}
                                              className="inline-flex items-center gap-1 hover:text-sky-700"
                                            >
                                              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                                              <span>
                                                {bodega === 'ALL'
                                                  ? `${locGroup.sucursal} · ${locGroup.ubicacion}`
                                                  : locGroup.ubicacion}
                                              </span>
                                            </button>
                                          ) : null}
                                        </td>
                                        <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap">
                                          {showCodeCell ? (
                                            <div className="inline-flex items-center gap-1">
                                              <button
                                                type="button"
                                                onClick={() => toggleCodeCollapse(codeKey)}
                                                className="text-slate-400 hover:text-slate-700"
                                                aria-label="Contraer o expandir"
                                              >
                                                <ChevronDown className="h-3.5 w-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => onSelectItem(codeGroup.codigo)}
                                                className="text-sky-700 hover:underline"
                                              >
                                                {codeGroup.codigo}
                                              </button>
                                            </div>
                                          ) : null}
                                        </td>
                                        <td className="max-w-[300px] truncate px-3 py-2 text-slate-800">
                                          {showCodeCell ? (
                                            <span title={codeGroup.descripcion}>
                                              {codeGroup.descripcion || '—'}
                                              {loteSerieTag && (
                                                <span className="ml-2 font-mono text-[11px] text-slate-500">
                                                  ({loteSerieTag})
                                                </span>
                                              )}
                                            </span>
                                          ) : null}
                                        </td>
                                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                          {entry.contadoPor || '—'}
                                        </td>
                                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                                          {entry.fechaHora || '—'}
                                        </td>
                                        <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-slate-900">
                                          {formatNum(entry.conteo)}
                                        </td>
                                      </tr>
                                    );
                                  })}

                                {/* Subtotal row per Code (Total <codigo>) */}
                                <tr className="bg-slate-50/70 font-semibold text-slate-800">
                                  <td className="px-3 py-1.5 text-slate-700 whitespace-nowrap">
                                    {showLocCell && isCodeCollapsed ? (locGroup.bodegaWms || '—') : null}
                                  </td>
                                  <td className="px-3 py-1.5 font-mono">
                                    {showLocCell && isCodeCollapsed ? (
                                      <button
                                        type="button"
                                        onClick={() => toggleLocCollapse(locKey)}
                                        className="inline-flex items-center gap-1 hover:text-sky-700"
                                      >
                                        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                                        <span>
                                          {bodega === 'ALL'
                                            ? `${locGroup.sucursal} · ${locGroup.ubicacion}`
                                            : locGroup.ubicacion}
                                        </span>
                                      </button>
                                    ) : null}
                                  </td>
                                  <td colSpan={4} className="px-3 py-1.5 font-mono text-slate-700">
                                    {isCodeCollapsed && (
                                      <button
                                        type="button"
                                        onClick={() => toggleCodeCollapse(codeKey)}
                                        className="mr-2 inline-flex items-center text-sky-700"
                                      >
                                        <ChevronRight className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    Total {codeGroup.codigo}
                                  </td>
                                  <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-900">
                                    {formatNum(codeGroup.totalContado)}
                                  </td>
                                </tr>
                              </>
                            )}
                          </Fragment>
                        );
                      })}

                      {/* Subtotal row per Ubicación (Total <ubicacion>) */}
                      <tr className="border-t border-slate-200 bg-slate-100/80 font-bold text-slate-900">
                        <td colSpan={6} className="px-3 py-2 font-mono">
                          {isLocCollapsed && (
                            <button
                              type="button"
                              onClick={() => toggleLocCollapse(locKey)}
                              className="mr-2 inline-flex items-center text-sky-700"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                          Total {locGroup.ubicacion}
                          {locGroup.bodegaWms ? (
                            <span className="ml-2 font-sans text-[11px] font-normal text-slate-600">
                              ({locGroup.bodegaWms})
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatNum(locGroup.totalUbicacion)}
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* BLOCK 2: Códigos en Conteo NO encontrados en Base */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/60 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              2. Códigos Contados No Presentes en Base
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Artículos registrados en hoja Conteo fuera de Base · Datos completados desde hoja Todo, otras sucursales o históricos (2023–2025)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={notInBaseSearch}
                onChange={(e) => setNotInBaseSearch(e.target.value)}
                placeholder="Buscar código o descripción..."
                className="h-8 w-56 rounded-md border border-slate-200 bg-white pr-2.5 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={exportNotInBaseCsv}
              disabled={filteredNotInBase.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              CSV ({formatNum(filteredNotInBase.length)})
            </button>
          </div>
        </div>

        <div className="max-h-[420px] overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                {bodega === 'ALL' && (
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Suc.</th>
                )}
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Código</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Tipo</th>
                <th className="min-w-[240px] px-3 py-2.5 font-semibold">Descripción</th>
                <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Precio</th>
                <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Unidades contadas</th>
                <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Total (Precio × Und.)</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Fuente</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredNotInBase.length === 0 ? (
                <tr>
                  <td
                    colSpan={bodega === 'ALL' ? 8 : 7}
                    className="px-6 py-10 text-center text-slate-500"
                  >
                    Todos los códigos registrados en Conteo existen en Base.
                  </td>
                </tr>
              ) : (
                filteredNotInBase.map((item) => (
                  <tr
                    key={`${item.sucursal}-${item.codigo}`}
                    className="hover:bg-sky-50/40"
                  >
                    {bodega === 'ALL' && (
                      <td className="px-3 py-2 font-mono font-medium text-slate-700">
                        {item.sucursal}
                      </td>
                    )}
                    <td className="px-3 py-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectItem(item.codigo)}
                        className="font-mono font-semibold text-sky-700 hover:underline"
                      >
                        {item.codigo}
                      </button>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                      <span
                        className={
                          item.tipo === 'Sin info' ? 'text-slate-400 italic' : ''
                        }
                      >
                        {item.tipo}
                      </span>
                    </td>
                    <td
                      className={`max-w-[320px] truncate px-3 py-2 ${
                        item.descripcion === 'Sin info'
                          ? 'text-slate-400 italic'
                          : 'text-slate-900'
                      }`}
                      title={item.descripcion}
                    >
                      {item.descripcion}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                      {item.precio === null ? (
                        <span className="font-sans text-slate-400 italic">Sin info</span>
                      ) : (
                        formatMoney(item.precio, 4)
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-slate-900">
                      {formatNum(item.unidadesContadas)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-blue-600">
                      {item.total === null ? (
                        <span className="font-sans font-normal text-slate-400 italic">
                          Sin info
                        </span>
                      ) : (
                        formatMoney(item.total)
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-500">
                      {item.fuente}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredNotInBase.length > 0 && (
              <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                <tr>
                  <td colSpan={bodega === 'ALL' ? 5 : 4} className="px-3 py-2.5">
                    Totales ({formatNum(filteredNotInBase.length)} códigos)
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatNum(notInBaseTotals.unidades)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-blue-600">
                    {formatMoney(notInBaseTotals.total)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* BLOCK 3: Ubicaciones en Inv<Sucursal> NO contadas */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/60 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <MapPinOff className="h-4 w-4 text-sky-700" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                3. Ubicaciones Pendientes de Contar (Hoja Inv{bodega === 'ALL' ? '<Sucursal>' : bodega})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Cruce de llave <span className="font-mono text-slate-700">Ubicación + Producto #</span> contra Conteo ·{' '}
                {formatNum(data.invSummary.countedLines)} contadas ·{' '}
                <strong className="font-mono text-slate-800">
                  {formatNum(data.invSummary.uncountedLines)}
                </strong>{' '}
                pendientes
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={invSearch}
                onChange={(e) => setInvSearch(e.target.value)}
                placeholder="Buscar ubicación, código o descripción..."
                className="h-8 w-60 rounded-md border border-slate-200 bg-white pr-2.5 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div className="w-40">
              <MultiSelectFilter
                options={zonaOptions}
                selected={selectedZonas}
                onChange={(next) => {
                  setSelectedZonas(next);
                  setInvPage(1);
                }}
                placeholder="Todas las zonas"
                ariaLabel="Zona"
              />
            </div>

            <div className="w-44">
              <MultiSelectFilter
                options={bodegaWmsOptions}
                selected={selectedBodegasWms}
                onChange={(next) => {
                  setSelectedBodegasWms(next);
                  setInvPage(1);
                }}
                placeholder="Todas bod. WMS"
                ariaLabel="Bodega WMS"
              />
            </div>

            <button
              type="button"
              onClick={exportUncountedCsv}
              disabled={exportingInv || invTotalFiltered === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {exportingInv ? 'Exportando...' : `Exportar CSV (${formatNum(invTotalFiltered)})`}
            </button>
          </div>
        </div>

        <div className="max-h-[480px] overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                {bodega === 'ALL' && (
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Suc.</th>
                )}
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Bodega WMS</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Zona</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Ubicación</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Producto #</th>
                <th className="min-w-[260px] px-3 py-2.5 font-semibold">Descripción</th>
                <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Cantidad sistema</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.uncountedLocations.length === 0 ? (
                <tr>
                  <td
                    colSpan={bodega === 'ALL' ? 7 : 6}
                    className="px-6 py-10 text-center text-slate-500"
                  >
                    {data.invSummary.totalLines === 0
                      ? 'Este archivo Excel no contiene hoja Inv<Sucursal>.'
                      : 'No hay ubicaciones pendientes para los filtros actuales.'}
                  </td>
                </tr>
              ) : (
                data.uncountedLocations.map((row, idx) => (
                  <tr
                    key={`${row.sucursal}-${row.ubicacion}-${row.codigo}-${idx}`}
                    className="hover:bg-sky-50/40"
                  >
                    {bodega === 'ALL' && (
                      <td className="px-3 py-2 font-mono font-medium text-slate-700">
                        {row.sucursal}
                      </td>
                    )}
                    <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                      {row.bodegaWms || '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                      {row.zona || '—'}
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {row.ubicacion}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectItem(row.codigo)}
                        className="font-mono font-semibold text-sky-700 hover:underline"
                      >
                        {row.codigo}
                      </button>
                    </td>
                    <td className="max-w-[340px] truncate px-3 py-2 text-slate-800" title={row.descripcion}>
                      {row.descripcion}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-slate-900">
                      {formatNum(row.cantidad, 2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>
              Mostrando{' '}
              <strong className="font-mono text-slate-900">
                {invTotalFiltered === 0 ? 0 : (safeInvPage - 1) * invPageSize + 1}
              </strong>
              –
              <strong className="font-mono text-slate-900">
                {Math.min(safeInvPage * invPageSize, invTotalFiltered)}
              </strong>{' '}
              de <strong className="font-mono text-slate-900">{formatNum(invTotalFiltered)}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <label className="flex items-center gap-1.5">
              <span>Filas:</span>
              <select
                value={invPageSize}
                onChange={(e) => {
                  setInvPageSize(Number(e.target.value));
                  setInvPage(1);
                }}
                className="h-7 rounded border border-slate-200 bg-white px-1.5 text-xs text-slate-800"
              >
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={250}>250</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safeInvPage <= 1}
              onClick={() => setInvPage((p) => Math.max(1, p - 1))}
              className="h-8 rounded border border-slate-200 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Anterior
            </button>
            <span className="px-2 font-mono tabular-nums text-slate-700">
              {safeInvPage} / {invTotalPages}
            </span>
            <button
              type="button"
              disabled={safeInvPage >= invTotalPages}
              onClick={() => setInvPage((p) => Math.min(invTotalPages, p + 1))}
              className="h-8 rounded border border-slate-200 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Siguiente
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
