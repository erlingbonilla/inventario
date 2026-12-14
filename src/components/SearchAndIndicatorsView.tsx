import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, MapPin, Search, Users, BarChart3, ArrowUpDown } from 'lucide-react';
import type { BaseItem, IndicatorsPayload, SearchPayload } from '../../lib/types';
import { formatMoney, formatNum } from '../lib/formatters';
import { BrandDiscrepancyModal } from './BrandDiscrepancyModal';
import { CopyImageButton } from './CopyImageButton';
import { MultiSelectFilter } from './MultiSelectFilter';

interface SearchAndIndicatorsViewProps {
  bodega: string;
  baseItems: BaseItem[];
  syncVersion: number;
  manualSyncCount: number;
  authToken: string;
  onSelectItem: (codigo: string) => void;
  onUnidadMedidaBatchSaved: (
    updates: Array<{ bodega: string; codigo: string; unidadMedida: string }>,
    syncVersion: number
  ) => void;
}

export function SearchAndIndicatorsView({
  bodega,
  baseItems,
  syncVersion,
  manualSyncCount,
  authToken,
  onSelectItem,
  onUnidadMedidaBatchSaved,
}: SearchAndIndicatorsViewProps) {
  // Search state
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchData, setSearchData] = useState<SearchPayload | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [selectedSkuFilter, setSelectedSkuFilter] = useState<string | null>(null);

  // Indicators state
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [indicators, setIndicators] = useState<IndicatorsPayload | null>(null);
  const [indLoading, setIndLoading] = useState(false);
  const [brandMode, setBrandMode] = useState<'ALL' | 'ZERO'>('ALL');
  const [brandSearch, setBrandSearch] = useState('');
  const [brandSortCol, setBrandSortCol] = useState<'total' | 'faltante' | 'sobrante' | 'marca'>('total');
  const [brandSortAsc, setBrandSortAsc] = useState(true);
  const [selectedBrand, setSelectedBrand] = useState<string | null>(null);

  const lastSearchForcedRef = useRef(0);
  const lastIndForcedRef = useRef(0);
  const avanceCardRef = useRef<HTMLDivElement>(null);
  const estatusCardRef = useRef<HTMLDivElement>(null);
  const brandCardRef = useRef<HTMLDivElement>(null);
  const prodCardRef = useRef<HTMLDivElement>(null);

  const scopeLabel = bodega === 'ALL' ? 'Consolidado 2026' : `Sucursal ${bodega}`;
  const prodDateLabel =
    selectedDates.length === 0 ? 'Acumulado total' : `Fechas: ${selectedDates.join(', ')}`;

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setSelectedSkuFilter(null);
    }, 220);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setSearchLoading(true);
    const shouldForce = manualSyncCount > lastSearchForcedRef.current;
    if (shouldForce) lastSearchForcedRef.current = manualSyncCount;
    const refreshQs = shouldForce ? `&refresh=1&ts=${Date.now()}` : '';

    fetch(
      `/api/search?q=${encodeURIComponent(debouncedQuery)}&bodega=${encodeURIComponent(bodega)}&limit=250&v=${syncVersion}${refreshQs}`,
      { cache: 'no-store', headers: { Authorization: `Bearer ${authToken}` } }
    )
      .then((r) => r.json())
      .then((json: SearchPayload) => {
        if (!cancelled) setSearchData(json);
      })
      .catch(() => {
        if (!cancelled) setSearchData(null);
      })
      .finally(() => {
        if (!cancelled) setSearchLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, bodega, syncVersion, manualSyncCount, authToken]);

  useEffect(() => {
    let cancelled = false;
    setIndLoading(true);
    const dateParam = selectedDates.length === 0 ? 'ALL' : selectedDates.join('|');
    const shouldForce = manualSyncCount > lastIndForcedRef.current;
    if (shouldForce) lastIndForcedRef.current = manualSyncCount;
    const refreshQs = shouldForce ? `&refresh=1&ts=${Date.now()}` : '';

    fetch(
      `/api/indicators?bodega=${encodeURIComponent(bodega)}&date=${encodeURIComponent(dateParam)}&v=${syncVersion}${refreshQs}`,
      { cache: 'no-store', headers: { Authorization: `Bearer ${authToken}` } }
    )
      .then((r) => r.json())
      .then((json: IndicatorsPayload) => {
        if (!cancelled) setIndicators(json);
      })
      .catch(() => {
        if (!cancelled) setIndicators(null);
      })
      .finally(() => {
        if (!cancelled) setIndLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bodega, selectedDates, syncVersion, manualSyncCount, authToken]);

  // Prune any selected dates that no longer exist after switching branch
  useEffect(() => {
    if (indicators && selectedDates.length > 0) {
      const avail = new Set(indicators.availableDates);
      const valid = selectedDates.filter((d) => avail.has(d));
      if (valid.length !== selectedDates.length) {
        setSelectedDates(valid);
      }
    }
  }, [indicators, selectedDates]);

  const visibleLocations = useMemo(() => {
    if (!searchData) return [];
    if (!selectedSkuFilter) return searchData.locations;
    return searchData.locations.filter((loc) => loc.codigo === selectedSkuFilter);
  }, [searchData, selectedSkuFilter]);

  const activeBrandRows = useMemo(() => {
    if (!indicators) return [];
    const baseList = brandMode === 'ALL' ? indicators.brandDiffAll : indicators.brandDiffZero;
    const q = brandSearch.trim().toLowerCase();
    const filtered = q ? baseList.filter((b) => b.marca.toLowerCase().includes(q)) : baseList;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (brandSortCol === 'marca') {
        cmp = a.marca.localeCompare(b.marca, 'es');
      } else {
        cmp = a[brandSortCol] - b[brandSortCol];
      }
      return brandSortAsc ? cmp : -cmp;
    });
  }, [indicators, brandMode, brandSearch, brandSortCol, brandSortAsc]);

  const toggleBrandSort = (col: 'total' | 'faltante' | 'sobrante' | 'marca') => {
    if (brandSortCol === col) {
      setBrandSortAsc((prev) => !prev);
    } else {
      setBrandSortCol(col);
      setBrandSortAsc(col === 'marca' || col === 'total');
    }
  };

  const maxProdLines = useMemo(() => {
    if (!indicators || indicators.productivity.length === 0) return 1;
    return Math.max(1, ...indicators.productivity.map((p) => p.lineas));
  }, [indicators]);

  return (
    <div className="space-y-8">
      {/* SECTION 1: Buscador de Códigos y Descripción + Tabla de Ubicaciones */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-slate-50/60 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Buscador de Códigos, Descripción y Ubicaciones de Conteo
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Busca por código exacto/parcial o por palabras contenidas en la descripción · Haz clic en cualquier código para abrir el comparativo anual
            </p>
          </div>
          <div className="relative w-full sm:w-96">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ej: PERNO CARRUAJE, ZCY16, 0440320700..."
              className="h-10 w-full rounded-md border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Matched SKUs list */}
          <div className="flex flex-col lg:col-span-5">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 text-xs text-slate-500">
              <span>
                Artículos coincidentes ({searchData ? formatNum(searchData.matchedItems.length) : '0'})
              </span>
              {selectedSkuFilter && (
                <button
                  type="button"
                  onClick={() => setSelectedSkuFilter(null)}
                  className="font-medium text-sky-700 hover:underline"
                >
                  Ver todas las ubicaciones
                </button>
              )}
            </div>
            <div className="max-h-[380px] divide-y divide-slate-100 overflow-y-auto">
              {searchLoading && !searchData ? (
                <div className="p-6 text-center text-xs text-slate-400">Buscando artículos...</div>
              ) : !searchData || searchData.matchedItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No se encontraron artículos en Base para esa búsqueda.
                </div>
              ) : (
                searchData.matchedItems.map((item) => {
                  const isSelected = selectedSkuFilter === item.codigo;
                  return (
                    <div
                      key={`${item.bodega}-${item.codigo}`}
                      className={`flex items-start justify-between gap-3 px-4 py-2.5 text-xs transition-colors ${
                        isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedSkuFilter(isSelected ? null : item.codigo)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900">{item.codigo}</span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-slate-600">{item.bodega}</span>
                          <span className="text-slate-400">·</span>
                          <span className={item.inConteo ? 'text-emerald-700' : 'text-slate-400'}>
                            {item.inConteo ? `${item.conteoLines} ubic.` : 'Sin conteo'}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-slate-700" title={item.descripcion}>
                          {item.descripcion}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectItem(item.codigo)}
                        className="shrink-0 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-50 whitespace-nowrap"
                      >
                        Comparativo
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Counted Locations Table */}
          <div className="flex flex-col lg:col-span-7">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 text-xs text-slate-500">
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-sky-700" />
                <span>
                  Ubicaciones contadas{' '}
                  {selectedSkuFilter
                    ? `para ${selectedSkuFilter} (${visibleLocations.length})`
                    : `(${formatNum(visibleLocations.length)} de ${formatNum(searchData?.totalLocationsMatched ?? 0)})`}
                </span>
              </div>
              <span className="font-mono text-slate-700">
                Suma: {formatNum(visibleLocations.reduce((a, r) => a + r.conteo, 0))}
              </span>
            </div>

            <div className="max-h-[380px] overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Suc.</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Código</th>
                    <th className="px-3 py-2.5 font-semibold">Descripción</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Contado Por</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Ubicación</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Conteo</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Fecha y Hora</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleLocations.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        No hay registros de ubicaciones para la búsqueda actual.
                      </td>
                    </tr>
                  ) : (
                    visibleLocations.map((loc, i) => (
                      <tr key={`${loc.sucursal}-${loc.codigo}-${loc.ubicacion}-${i}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono font-medium text-slate-700">{loc.sucursal}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectItem(loc.codigo)}
                            className="font-mono font-semibold text-sky-700 hover:underline"
                          >
                            {loc.codigo}
                          </button>
                        </td>
                        <td className="max-w-[200px] truncate px-3 py-2 text-slate-700" title={loc.descripcion}>
                          {loc.descripcion}
                        </td>
                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">{loc.contadoPor}</td>
                        <td className="px-3 py-2 font-mono font-medium text-slate-800 whitespace-nowrap">
                          {loc.ubicacion}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-slate-900">
                          {formatNum(loc.conteo)}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-500 whitespace-nowrap">
                          {loc.fechaHora || loc.fecha || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Indicadores de Inventario (Hoja Indicadores) */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Indicadores de Inventario 2026
              </h2>
              <p className="text-xs text-slate-500">
                Ámbito actual: {bodega === 'ALL' ? 'Consolidado 2026 (Todas las sucursales cargadas)' : `Sucursal ${bodega}`}
              </p>
            </div>
          </div>
        </div>

        {indLoading && !indicators ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-slate-100/70" />
            <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-slate-100/70" />
          </div>
        ) : indicators ? (
          <>
            {/* Row 1: Avance de códigos + Resumen por Estatus */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Avance de Códigos + Desglose Físico = 0 */}
              <div
                ref={avanceCardRef}
                className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Avance de Códigos y Desglose Físico = 0
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Regla oficial: se cuenta como avanzado todo código presente en hoja Conteo (aunque sea 0)
                    </p>
                  </div>
                  <CopyImageButton
                    targetRef={avanceCardRef}
                    fileName={`Avance_${bodega === 'ALL' ? 'Consolidado' : bodega}_2026.png`}
                    contextLabel={`Control Inventario 2026 · ${scopeLabel}`}
                    label="Imagen"
                  />
                </div>

                <div className="mt-4 flex items-end justify-between">
                  <div>
                    <p className="text-xs text-slate-500">Códigos contados / a contar</p>
                    <p className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-slate-900">
                      {formatNum(indicators.avance.inConteo)}{' '}
                      <span className="text-sm font-normal text-slate-500">
                        / {formatNum(indicators.avance.totalBase)}
                      </span>
                    </p>
                  </div>
                  <p className="font-mono text-2xl font-bold tabular-nums text-sky-700">
                    {indicators.avance.pctAvance.toFixed(2)}%
                  </p>
                </div>

                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-sky-600 transition-all duration-300"
                    style={{ width: `${Math.min(100, indicators.avance.pctAvance)}%` }}
                  />
                </div>

                <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-xs">
                  <div>
                    <p className="text-slate-500">Con Físico &gt; 0</p>
                    <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900">
                      {formatNum(indicators.avance.fisicoPositive)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">No aparecen en Conteo</p>
                    <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-red-600">
                      {formatNum(indicators.avance.notInConteo)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Total con Físico = 0</p>
                    <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900">
                      {formatNum(indicators.avance.fisicoZeroTotal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Físico = 0 ya contados en 0</p>
                    <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-sky-700">
                      {formatNum(indicators.avance.fisicoZeroInConteo)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Resumen por Estatus (Ítems + Montos $$) */}
              <div
                ref={estatusCardRef}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-7"
              >
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/60 px-5 py-3.5">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Resumen por Estatus (Ítems y Valorización Monetaria)
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Equivalente a las tablas dinámicas de Monto Inv, $$$ Físico, Diferencia e Ítems Revisados
                    </p>
                  </div>
                  <CopyImageButton
                    targetRef={estatusCardRef}
                    fileName={`Resumen_Estatus_${bodega === 'ALL' ? 'Consolidado' : bodega}_2026.png`}
                    contextLabel={`Control Inventario 2026 · ${scopeLabel}`}
                    label="Imagen"
                  />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Estatus</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Ítems</th>
                        <th className="px-4 py-2.5 text-right font-semibold">% Contra Inv</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Monto Inv</th>
                        <th className="px-4 py-2.5 text-right font-semibold">$$$ Físico</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Diferencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {indicators.estatusSummary.map((row) => {
                        const isTotal = row.estatus === 'Total';
                        const statusColor =
                          row.estatus === 'Cuadrado'
                            ? 'text-emerald-700'
                            : row.estatus === 'Faltante'
                            ? 'text-red-600'
                            : row.estatus === 'Sobrante'
                            ? 'text-blue-600'
                            : 'text-slate-900';
                        return (
                          <tr
                            key={row.estatus}
                            className={isTotal ? 'border-t border-slate-200 bg-slate-50 font-semibold' : 'hover:bg-slate-50/70'}
                          >
                            <td className={`px-4 py-3 font-semibold ${statusColor}`}>{row.estatus}</td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                              {formatNum(row.items)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                              {row.pctItems.toFixed(2)}%
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                              {formatMoney(row.montoInv)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                              {formatMoney(row.montoFisico)}
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                                row.diferencia < -0.001
                                  ? 'text-red-600'
                                  : row.diferencia > 0.001
                                  ? 'text-blue-600'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {formatMoney(row.diferencia)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Row 2: Diferencias por Marca + Productividad por Contado Por */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Diferencias por Marca with Switch */}
              <div
                ref={brandCardRef}
                className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-7"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/60 px-5 py-3.5">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Diferencias por Marca (Dif_$$)
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {brandMode === 'ALL'
                        ? `Mostrando todas las marcas con diferencia (${activeBrandRows.length}) · Clic en una marca para ver sus códigos`
                        : `Filtrado solo artículos con Físico = 0 (${activeBrandRows.length} marcas) · Clic en una marca para ver sus códigos`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2" data-copy-hide="true">
                    <div className="flex items-center rounded-md bg-slate-200/70 p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setBrandMode('ALL')}
                        className={`rounded px-2.5 py-1 font-medium whitespace-nowrap transition-colors ${
                          brandMode === 'ALL'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Todas las líneas
                      </button>
                      <button
                        type="button"
                        onClick={() => setBrandMode('ZERO')}
                        className={`rounded px-2.5 py-1 font-medium whitespace-nowrap transition-colors ${
                          brandMode === 'ZERO'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Solo Físico = 0
                      </button>
                    </div>

                    <input
                      type="text"
                      value={brandSearch}
                      onChange={(e) => setBrandSearch(e.target.value)}
                      placeholder="Filtrar marca..."
                      className="h-8 w-36 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                    />

                    <CopyImageButton
                      targetRef={brandCardRef}
                      fileName={`Diferencias_Marca_${bodega === 'ALL' ? 'Consolidado' : bodega}_2026.png`}
                      contextLabel={`Control Inventario 2026 · ${scopeLabel} · ${
                        brandMode === 'ALL' ? 'Todas las líneas' : 'Solo Físico = 0'
                      }`}
                      label="Imagen"
                    />
                  </div>
                </div>

                <div className="max-h-[420px] overflow-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => toggleBrandSort('marca')}
                            className="flex items-center gap-1 font-semibold hover:text-sky-700"
                          >
                            Marca <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-3 py-2.5 text-right font-semibold">Ítems</th>
                        <th className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => toggleBrandSort('faltante')}
                            className="ml-auto flex items-center gap-1 font-semibold hover:text-sky-700"
                          >
                            Faltante <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => toggleBrandSort('sobrante')}
                            className="ml-auto flex items-center gap-1 font-semibold hover:text-sky-700"
                          >
                            Sobrante <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => toggleBrandSort('total')}
                            className="ml-auto flex items-center gap-1 font-semibold hover:text-sky-700"
                          >
                            Total general <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeBrandRows.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                            No hay diferencias por marca para este filtro.
                          </td>
                        </tr>
                      ) : (
                        activeBrandRows.map((b) => (
                          <tr key={b.marca} className="hover:bg-slate-50">
                            <td className="px-4 py-2">
                              <button
                                type="button"
                                onClick={() => setSelectedBrand(b.marca)}
                                title={`Ver códigos con discrepancia de ${b.marca}`}
                                className="text-left font-semibold text-sky-700 hover:underline focus-visible:outline-2 focus-visible:outline-sky-600"
                              >
                                {b.marca}
                              </button>
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                              {formatNum(b.itemCount)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums text-red-600">
                              {Math.abs(b.faltante) < 0.005 ? '—' : formatMoney(b.faltante)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums text-blue-600">
                              {Math.abs(b.sobrante) < 0.005 ? '—' : formatMoney(b.sobrante)}
                            </td>
                            <td
                              className={`px-4 py-2 text-right font-mono font-semibold tabular-nums ${
                                b.total < -0.005
                                  ? 'text-red-600'
                                  : b.total > 0.005
                                  ? 'text-blue-600'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {formatMoney(b.total)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Productividad por Contado Por */}
              <div
                ref={prodCardRef}
                className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50/60 px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 shrink-0 text-sky-700" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Productividad por Contado Por
                      </h3>
                      <p className="text-xs text-slate-500">
                        Líneas contadas por persona en hoja Conteo
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2" data-copy-hide="true">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-slate-500" />
                      <div className="w-36">
                        <MultiSelectFilter
                          options={indicators.availableDates.map((d) => ({ value: d, label: d }))}
                          selected={selectedDates}
                          onChange={setSelectedDates}
                          placeholder="Acumulado total"
                          ariaLabel="Fechas de conteo"
                        />
                      </div>
                    </div>
                    <CopyImageButton
                      targetRef={prodCardRef}
                      fileName={`Productividad_${bodega === 'ALL' ? 'Consolidado' : bodega}_2026.png`}
                      contextLabel={`Control Inventario 2026 · ${scopeLabel} · ${prodDateLabel}`}
                      label="Imagen"
                    />
                  </div>
                </div>

                <div className="max-h-[420px] overflow-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Contado Por</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Líneas</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Códigos</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Unidades</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {indicators.productivity.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                            Sin conteos registrados para esta fecha.
                          </td>
                        </tr>
                      ) : (
                        indicators.productivity.map((p) => {
                          const pctBar = Math.max(4, (p.lineas / maxProdLines) * 100);
                          return (
                            <tr key={p.contadoPor} className="hover:bg-slate-50">
                              <td className="px-4 py-2.5">
                                <p className="font-medium text-slate-800">{p.contadoPor}</p>
                                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className="h-full bg-sky-600"
                                    style={{ width: `${pctBar}%` }}
                                  />
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                                {formatNum(p.lineas)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                                {formatNum(p.codigosUnicos)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                                {formatNum(p.unidades)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {indicators.productivity.length > 0 && (
                      <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                        <tr>
                          <td className="px-4 py-2.5">Total</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatNum(indicators.productivity.reduce((a, r) => a + r.lineas, 0))}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            —
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatNum(indicators.productivity.reduce((a, r) => a + r.unidades, 0))}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </section>

      <BrandDiscrepancyModal
        brand={selectedBrand}
        bodega={bodega}
        brandMode={brandMode}
        baseItems={baseItems}
        authToken={authToken}
        onSelectItem={onSelectItem}
        onUnidadMedidaBatchSaved={onUnidadMedidaBatchSaved}
        onClose={() => setSelectedBrand(null)}
      />
    </div>
  );
}
