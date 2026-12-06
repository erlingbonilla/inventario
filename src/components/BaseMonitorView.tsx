import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Download,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { BaseItem, BootstrapPayload } from '../../lib/types';
import {
  formatMoney,
  formatNum,
  formatSignedNum,
  matchesNumericFilter,
} from '../lib/formatters';
import { downloadExcelFile, type ExcelColumnDef } from '../lib/excelExport';
import { MultiSelectFilter } from './MultiSelectFilter';

interface BaseMonitorViewProps {
  items: BaseItem[];
  bodega: string;
  filterOptions: BootstrapPayload['meta']['filterOptions'];
  authToken: string;
  isGuest?: boolean;
  onSelectItem: (codigo: string) => void;
  onUnidadMedidaSaved: (
    bodega: string,
    codigo: string,
    unidadMedida: string,
    syncVersion: number
  ) => void;
}

type SortKey = keyof BaseItem;

interface ColumnFilters {
  codigo: string;
  descripcion: string;
  unidadMedida: string[];
  totalAlmacen: string;
  marca: string[];
  precio: string;
  fisico: string;
  difFisico: string;
  montoInv: string;
  montoFisico: string;
  difMonto: string;
  estatus: string[];
  tipo: string[];
  linea: string[];
  revision: string;
  bodega: string[];
  inConteo: string[];
}

const EMPTY_FILTERS: ColumnFilters = {
  codigo: '',
  descripcion: '',
  unidadMedida: [],
  totalAlmacen: '',
  marca: [],
  precio: '',
  fisico: '',
  difFisico: '',
  montoInv: '',
  montoFisico: '',
  difMonto: '',
  estatus: [],
  tipo: [],
  linea: [],
  revision: '',
  bodega: [],
  inConteo: [],
};

type QuickPreset =
  | 'IN_CONTEO'
  | 'NOT_IN_CONTEO'
  | 'FISICO_ZERO'
  | 'FALTANTE'
  | 'SOBRANTE'
  | 'CUADRADO';

export function BaseMonitorView({
  items,
  bodega,
  filterOptions,
  authToken,
  isGuest = false,
  onSelectItem,
  onUnidadMedidaSaved,
}: BaseMonitorViewProps) {
  const [globalSearch, setGlobalSearch] = useState('');
  const [quickPresets, setQuickPresets] = useState<QuickPreset[]>([]);
  const [filters, setFilters] = useState<ColumnFilters>(EMPTY_FILTERS);
  const [sortKey, setSortKey] = useState<SortKey>(isGuest ? 'difFisico' : 'difMonto');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Inline U/M edit state
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftUm, setDraftUm] = useState('');
  const [savingUm, setSavingUm] = useState(false);
  const [umError, setUmError] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  const scopedItems = useMemo(() => {
    if (bodega === 'ALL') return items;
    return items.filter((it) => it.bodega === bodega);
  }, [items, bodega]);

  useEffect(() => {
    const validUm = new Set<string>();
    const validMarca = new Set<string>();
    const validEstatus = new Set<string>();
    const validTipo = new Set<string>();
    const validLinea = new Set<string>();
    const validBodega = new Set<string>();
    for (const it of scopedItems) {
      validUm.add(it.unidadMedida.trim() === '' ? '__EMPTY__' : it.unidadMedida.trim());
      if (it.marca) validMarca.add(it.marca);
      if (it.estatus) validEstatus.add(it.estatus);
      if (it.tipo) validTipo.add(it.tipo);
      if (it.linea) validLinea.add(it.linea);
      if (it.bodega) validBodega.add(it.bodega);
    }
    setFilters((prev) => ({
      ...prev,
      unidadMedida: prev.unidadMedida.filter((v) => validUm.has(v)),
      marca: prev.marca.filter((v) => validMarca.has(v)),
      estatus: prev.estatus.filter((v) => validEstatus.has(v)),
      tipo: prev.tipo.filter((v) => validTipo.has(v)),
      linea: prev.linea.filter((v) => validLinea.has(v)),
      bodega: prev.bodega.filter((v) => validBodega.has(v)),
    }));
    setPage(1);
  }, [bodega, scopedItems]);

  const scopeMetrics = useMemo(() => {
    const total = scopedItems.length;
    let inConteo = 0;
    let fisicoZero = 0;
    let fisicoZeroInConteo = 0;
    let fisicoZeroNoConteo = 0;
    let cuadrados = 0;
    let faltantes = 0;
    let sobrantes = 0;
    let montoInv = 0;
    let montoFisico = 0;
    let difMonto = 0;

    for (const it of scopedItems) {
      if (it.inConteo) inConteo++;
      if (it.fisico === 0) {
        fisicoZero++;
        if (it.inConteo) fisicoZeroInConteo++;
        else fisicoZeroNoConteo++;
      }
      if (it.estatus === 'Cuadrado') cuadrados++;
      else if (it.estatus === 'Sobrante') sobrantes++;
      else faltantes++;

      montoInv += it.montoInv;
      montoFisico += it.montoFisico;
      difMonto += it.difMonto;
    }

    return {
      total,
      inConteo,
      notInConteo: total - inConteo,
      pctAvance: total > 0 ? (inConteo / total) * 100 : 0,
      fisicoZero,
      fisicoZeroInConteo,
      fisicoZeroNoConteo,
      cuadrados,
      faltantes,
      sobrantes,
      montoInv,
      montoFisico,
      difMonto,
    };
  }, [scopedItems]);

  const setTextColFilter = (
    key:
      | 'codigo'
      | 'descripcion'
      | 'totalAlmacen'
      | 'precio'
      | 'fisico'
      | 'difFisico'
      | 'montoInv'
      | 'montoFisico'
      | 'difMonto'
      | 'revision',
    value: string
  ) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const setArrayColFilter = (
    key: 'unidadMedida' | 'marca' | 'estatus' | 'tipo' | 'linea' | 'bodega' | 'inConteo',
    value: string[]
  ) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const toggleQuickPreset = (preset: QuickPreset) => {
    setQuickPresets((prev) => {
      if (prev.includes(preset)) return prev.filter((p) => p !== preset);
      return [...prev, preset];
    });
    setPage(1);
  };

  const resetAllFilters = () => {
    setGlobalSearch('');
    setQuickPresets([]);
    setFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      const isText =
        key === 'codigo' ||
        key === 'descripcion' ||
        key === 'unidadMedida' ||
        key === 'marca' ||
        key === 'estatus' ||
        key === 'tipo' ||
        key === 'linea' ||
        key === 'bodega';
      setSortDir(isText ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const startEditUm = (row: BaseItem) => {
    if (isGuest) return;
    setUmError(null);
    setEditingKey(`${row.bodega}-${row.codigo}`);
    setDraftUm(row.unidadMedida || '');
  };

  const cancelEditUm = () => {
    if (savingUm) return;
    setEditingKey(null);
    setDraftUm('');
  };

  const saveEditUm = async (row: BaseItem) => {
    if (savingUm || isGuest) return;
    const clean = draftUm.trim().slice(0, 40);
    if (clean === (row.unidadMedida || '').trim()) {
      setEditingKey(null);
      return;
    }

    setSavingUm(true);
    setUmError(null);
    try {
      const res = await fetch('/api/um', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          bodega: row.bodega,
          codigo: row.codigo,
          unidadMedida: clean,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        unidadMedida?: string;
        syncVersion?: number;
      };
      if (!res.ok) {
        throw new Error(json?.error || 'No se pudo guardar U/M en OneDrive');
      }
      onUnidadMedidaSaved(
        row.bodega,
        row.codigo,
        json.unidadMedida ?? clean,
        json.syncVersion ?? 0
      );
      setEditingKey(null);
      setDraftUm('');
    } catch (err) {
      setUmError(
        err instanceof Error ? err.message : 'Error guardando U/M en Excel'
      );
    } finally {
      setSavingUm(false);
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];

    // Split quick presets into groups so multi-select behaves intuitively:
    // - Count status presets (IN_CONTEO / NOT_IN_CONTEO): OR within group
    // - Estatus presets (FALTANTE / SOBRANTE / CUADRADO): OR within group
    // - FISICO_ZERO: AND condition
    const conteoPresets = quickPresets.filter(
      (p) => p === 'IN_CONTEO' || p === 'NOT_IN_CONTEO'
    );
    const estatusPresets = quickPresets.filter(
      (p) => p === 'FALTANTE' || p === 'SOBRANTE' || p === 'CUADRADO'
    );
    const needFisicoZero = quickPresets.includes('FISICO_ZERO');

    const matches = scopedItems.filter((it) => {
      if (conteoPresets.length > 0) {
        const okConteo =
          (conteoPresets.includes('IN_CONTEO') && it.inConteo) ||
          (conteoPresets.includes('NOT_IN_CONTEO') && !it.inConteo);
        if (!okConteo) return false;
      }

      if (estatusPresets.length > 0) {
        const okEst =
          (estatusPresets.includes('FALTANTE') && it.estatus === 'Faltante') ||
          (estatusPresets.includes('SOBRANTE') && it.estatus === 'Sobrante') ||
          (estatusPresets.includes('CUADRADO') && it.estatus === 'Cuadrado');
        if (!okEst) return false;
      }

      if (needFisicoZero && it.fisico !== 0) return false;

      if (terms.length > 0) {
        const hay = `${it.codigo} ${it.descripcion} ${it.marca} ${it.linea}`.toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return false;
      }

      if (
        filters.codigo &&
        !it.codigo.toLowerCase().includes(filters.codigo.toLowerCase().trim())
      ) {
        return false;
      }
      if (
        filters.descripcion &&
        !it.descripcion.toLowerCase().includes(filters.descripcion.toLowerCase().trim())
      ) {
        return false;
      }
      if (filters.unidadMedida.length > 0) {
        const umVal = it.unidadMedida.trim() === '' ? '__EMPTY__' : it.unidadMedida.trim();
        if (!filters.unidadMedida.includes(umVal)) {
          return false;
        }
      }

      if (filters.marca.length > 0 && !filters.marca.includes(it.marca)) return false;
      if (filters.estatus.length > 0 && !filters.estatus.includes(it.estatus)) return false;
      if (filters.tipo.length > 0 && !filters.tipo.includes(it.tipo)) return false;
      if (filters.linea.length > 0 && !filters.linea.includes(it.linea)) return false;
      if (
        filters.revision &&
        !it.revision.toLowerCase().includes(filters.revision.toLowerCase().trim())
      ) {
        return false;
      }
      if (filters.bodega.length > 0 && !filters.bodega.includes(it.bodega)) return false;
      if (filters.inConteo.length > 0) {
        const val = it.inConteo ? 'SI' : 'NO';
        if (!filters.inConteo.includes(val)) return false;
      }

      if (
        filters.totalAlmacen &&
        !matchesNumericFilter(it.totalAlmacen, filters.totalAlmacen)
      ) {
        return false;
      }
      if (filters.precio && !matchesNumericFilter(it.precio, filters.precio)) return false;
      if (filters.fisico && !matchesNumericFilter(it.fisico, filters.fisico)) return false;
      if (filters.difFisico && !matchesNumericFilter(it.difFisico, filters.difFisico)) {
        return false;
      }
      if (filters.montoInv && !matchesNumericFilter(it.montoInv, filters.montoInv)) {
        return false;
      }
      if (
        filters.montoFisico &&
        !matchesNumericFilter(it.montoFisico, filters.montoFisico)
      ) {
        return false;
      }
      if (filters.difMonto && !matchesNumericFilter(it.difMonto, filters.difMonto)) {
        return false;
      }

      return true;
    });

    const sorted = [...matches].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv;
      } else if (typeof av === 'boolean' && typeof bv === 'boolean') {
        cmp = Number(av) - Number(bv);
      } else {
        cmp = String(av).localeCompare(String(bv), 'es', { numeric: true });
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [scopedItems, globalSearch, quickPresets, filters, sortKey, sortDir]);

  const filteredTotals = useMemo(() => {
    let totalAlmacen = 0;
    let fisico = 0;
    let difFisico = 0;
    let montoInv = 0;
    let montoFisico = 0;
    let difMonto = 0;
    for (const it of filteredAndSorted) {
      totalAlmacen += it.totalAlmacen;
      fisico += it.fisico;
      difFisico += it.difFisico;
      montoInv += it.montoInv;
      montoFisico += it.montoFisico;
      difMonto += it.difMonto;
    }
    return { totalAlmacen, fisico, difFisico, montoInv, montoFisico, difMonto };
  }, [filteredAndSorted]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, safePage, pageSize]);

  const hasActiveFilters =
    globalSearch !== '' ||
    quickPresets.length > 0 ||
    Object.values(filters).some((v) => (Array.isArray(v) ? v.length > 0 : v !== ''));

  const exportExcel = async () => {
    if (exportingExcel) return;
    setExportingExcel(true);
    try {
      const columns: ExcelColumnDef[] = isGuest
        ? [
            { header: 'Número de artículo', width: 18, kind: 'code10' },
            { header: 'Descripción del artículo', width: 42, kind: 'text' },
            { header: 'Unidad de medida', width: 16, kind: 'text' },
            { header: 'Total de almacén', width: 16, kind: 'int' },
            { header: 'Marca', width: 18, kind: 'text' },
            { header: 'Físico', width: 12, kind: 'int' },
            { header: 'Dif_fisico', width: 12, kind: 'int' },
            { header: 'Estatus', width: 14, kind: 'text' },
            { header: 'Tipo', width: 16, kind: 'text' },
            { header: 'Linea', width: 18, kind: 'text' },
            { header: 'Revisión', width: 14, kind: 'text' },
            { header: 'Bodega', width: 10, kind: 'text' },
            { header: 'En Conteo', width: 12, kind: 'text' },
          ]
        : [
            { header: 'Número de artículo', width: 18, kind: 'code10' },
            { header: 'Descripción del artículo', width: 42, kind: 'text' },
            { header: 'Unidad de medida', width: 16, kind: 'text' },
            { header: 'Total de almacén', width: 16, kind: 'int' },
            { header: 'Marca', width: 18, kind: 'text' },
            { header: 'Precio', width: 14, kind: 'money' },
            { header: 'Físico', width: 12, kind: 'int' },
            { header: 'Dif_fisico', width: 12, kind: 'int' },
            { header: '$$_Inv', width: 15, kind: 'money' },
            { header: '$$_Fisico', width: 15, kind: 'money' },
            { header: 'Dif_$$', width: 15, kind: 'money' },
            { header: 'Estatus', width: 14, kind: 'text' },
            { header: 'Tipo', width: 16, kind: 'text' },
            { header: 'Linea', width: 18, kind: 'text' },
            { header: 'Revisión', width: 14, kind: 'text' },
            { header: 'Bodega', width: 10, kind: 'text' },
            { header: 'En Conteo', width: 12, kind: 'text' },
          ];

      const rows = filteredAndSorted.map((r) =>
        isGuest
          ? [
              r.codigo,
              r.descripcion,
              r.unidadMedida,
              r.totalAlmacen,
              r.marca,
              r.fisico,
              r.difFisico,
              r.estatus,
              r.tipo,
              r.linea,
              r.revision,
              r.bodega,
              r.inConteo ? 'Sí' : 'No',
            ]
          : [
              r.codigo,
              r.descripcion,
              r.unidadMedida,
              r.totalAlmacen,
              r.marca,
              r.precio,
              r.fisico,
              r.difFisico,
              r.montoInv,
              r.montoFisico,
              r.difMonto,
              r.estatus,
              r.tipo,
              r.linea,
              r.revision,
              r.bodega,
              r.inConteo ? 'Sí' : 'No',
            ]
      );

      await downloadExcelFile({
        fileName: `Base_Inv2026_${bodega}_${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: `Base ${bodega}`,
        columns,
        rows,
      });
    } finally {
      setExportingExcel(false);
    }
  };

  const SortHeader = ({
    label,
    colKey,
    align = 'left',
  }: {
    label: string;
    colKey: SortKey;
    align?: 'left' | 'right';
  }) => {
    const active = sortKey === colKey;
    return (
      <button
        type="button"
        onClick={() => toggleSort(colKey)}
        className={`flex w-full items-center gap-1 font-semibold text-slate-700 hover:text-sky-700 ${
          align === 'right' ? 'justify-end text-right' : 'justify-start text-left'
        }`}
        title={`Ordenar por ${label}`}
      >
        <span className="whitespace-nowrap">{label}</span>
        {active ? (
          sortDir === 'asc' ? (
            <ArrowUp className="h-3 w-3 shrink-0 text-sky-700" />
          ) : (
            <ArrowDown className="h-3 w-3 shrink-0 text-sky-700" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 shrink-0 text-slate-300" />
        )}
      </button>
    );
  };

  const statusTextClass = (estatus: string) => {
    if (estatus === 'Cuadrado') return 'text-emerald-700 font-medium';
    if (estatus === 'Sobrante') return 'text-blue-600 font-medium';
    return 'text-red-600 font-medium';
  };

  const optionSourceItems = useMemo(() => {
    if (filters.bodega.length === 0) return scopedItems;
    return scopedItems.filter((it) => filters.bodega.includes(it.bodega));
  }, [scopedItems, filters.bodega]);

  const unidadMedidaOptions = useMemo(() => {
    const set = new Set<string>();
    let hasEmpty = false;
    for (const it of optionSourceItems) {
      const um = it.unidadMedida.trim();
      if (!um) hasEmpty = true;
      else set.add(um);
    }
    const list = [...set]
      .sort((a, b) => a.localeCompare(b, 'es'))
      .map((u) => ({ value: u, label: u }));
    return hasEmpty ? [{ value: '__EMPTY__', label: '(Sin U/M)' }, ...list] : list;
  }, [optionSourceItems]);

  const marcaOptions = useMemo(() => {
    const set = new Set<string>();
    for (const it of optionSourceItems) {
      if (it.marca) set.add(it.marca);
    }
    const list = set.size > 0 ? [...set].sort() : filterOptions.marcas;
    return list.map((m) => ({ value: m, label: m }));
  }, [optionSourceItems, filterOptions.marcas]);

  const estatusOptions = useMemo(() => {
    const set = new Set<string>();
    for (const it of optionSourceItems) {
      if (it.estatus) set.add(it.estatus);
    }
    const list = set.size > 0 ? [...set].sort() : filterOptions.estatus;
    return list.map((s) => ({ value: s, label: s }));
  }, [optionSourceItems, filterOptions.estatus]);

  const tipoOptions = useMemo(() => {
    const set = new Set<string>();
    for (const it of optionSourceItems) {
      if (it.tipo) set.add(it.tipo);
    }
    const list = set.size > 0 ? [...set].sort() : filterOptions.tipos;
    return list.map((t) => ({ value: t, label: t }));
  }, [optionSourceItems, filterOptions.tipos]);

  const lineaOptions = useMemo(() => {
    const set = new Set<string>();
    for (const it of optionSourceItems) {
      if (it.linea) set.add(it.linea);
    }
    const list = set.size > 0 ? [...set].sort() : filterOptions.lineas;
    return list.map((l) => ({ value: l, label: l }));
  }, [optionSourceItems, filterOptions.lineas]);

  const bodegaOptions = useMemo(() => {
    const set = new Set<string>();
    for (const it of scopedItems) {
      if (it.bodega) set.add(it.bodega);
    }
    const list = set.size > 0 ? [...set].sort() : filterOptions.bodegas;
    return list.map((b) => ({ value: b, label: b }));
  }, [scopedItems, filterOptions.bodegas]);
  const inConteoOptions = useMemo(
    () => [
      { value: 'SI', label: 'Sí' },
      { value: 'NO', label: 'No' },
    ],
    []
  );

  return (
    <div className="space-y-6">
      {/* Progress & Financial KPI Strip (3 cards for Guest without money, 4 cards for Master) */}
      <div
        className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
          isGuest ? 'xl:grid-cols-3' : 'xl:grid-cols-4'
        }`}
      >
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Avance oficial (en Conteo)</span>
            <span className="font-mono text-sm font-semibold tabular-nums text-sky-700">
              {scopeMetrics.pctAvance.toFixed(1)}%
            </span>
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {formatNum(scopeMetrics.inConteo)}{' '}
            <span className="text-sm font-normal text-slate-500">
              / {formatNum(scopeMetrics.total)}
            </span>
          </p>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-sky-600 transition-all duration-300"
              style={{ width: `${Math.min(100, scopeMetrics.pctAvance)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Pendientes sin registro:{' '}
            <strong className="font-mono text-slate-700">
              {formatNum(scopeMetrics.notInConteo)}
            </strong>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Desglose Físico = 0</span>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {formatNum(scopeMetrics.fisicoZero)}
          </p>
          <div className="mt-2.5 flex items-center gap-3 text-xs text-slate-600">
            <span>
              Contados en 0:{' '}
              <strong className="font-mono text-slate-800">
                {formatNum(scopeMetrics.fisicoZeroInConteo)}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              No contados:{' '}
              <strong className="font-mono text-slate-800">
                {formatNum(scopeMetrics.fisicoZeroNoConteo)}
              </strong>
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Estatus de artículos</span>
          <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
            <div>
              <p className="font-medium text-emerald-700">Cuadrado</p>
              <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900">
                {formatNum(scopeMetrics.cuadrados)}
              </p>
            </div>
            <div>
              <p className="font-medium text-red-600">Faltante</p>
              <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900">
                {formatNum(scopeMetrics.faltantes)}
              </p>
            </div>
            <div>
              <p className="font-medium text-blue-600">Sobrante</p>
              <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900">
                {formatNum(scopeMetrics.sobrantes)}
              </p>
            </div>
          </div>
        </div>

        {!isGuest && (
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <span className="text-xs font-medium text-slate-500">Diferencia monetaria neta</span>
            <p
              className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                scopeMetrics.difMonto < 0
                  ? 'text-red-600'
                  : scopeMetrics.difMonto > 0
                  ? 'text-blue-600'
                  : 'text-emerald-700'
              }`}
            >
              {formatMoney(scopeMetrics.difMonto)}
            </p>
            <p className="mt-2.5 text-xs text-slate-500">
              Inv: <span className="font-mono text-slate-700">{formatMoney(scopeMetrics.montoInv)}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              Fís: <span className="font-mono text-slate-700">{formatMoney(scopeMetrics.montoFisico)}</span>
            </p>
          </div>
        )}
      </div>

      {umError && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{umError}</span>
          </div>
          <button
            type="button"
            onClick={() => setUmError(null)}
            className="rounded p-1 hover:bg-red-100"
            aria-label="Cerrar alerta"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Excel-like Filter & Action Bar */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar código, descripción, marca o línea..."
                className="h-9 w-72 rounded-md border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setQuickPresets([]);
                  setPage(1);
                }}
                className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  quickPresets.length === 0
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todos
              </button>
              {(
                [
                  ['IN_CONTEO', 'En Conteo'],
                  ['NOT_IN_CONTEO', 'Pendientes'],
                  ['FISICO_ZERO', 'Físico = 0'],
                  ['FALTANTE', 'Faltante'],
                  ['SOBRANTE', 'Sobrante'],
                  ['CUADRADO', 'Cuadrado'],
                ] as const
              ).map(([key, label]) => {
                const active = quickPresets.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleQuickPreset(key)}
                    aria-pressed={active}
                    className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-sky-700 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    title="Puedes combinar varios filtros rápidos a la vez"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Limpiar filtros
              </button>
            )}
            <button
              type="button"
              onClick={exportExcel}
              disabled={exportingExcel || filteredAndSorted.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              {exportingExcel
                ? 'Exportando...'
                : `Exportar Excel (${formatNum(filteredAndSorted.length)})`}
            </button>
          </div>
        </div>

        {/* High-density Excel Grid with sticky headers & always-visible horizontal scrollbar */}
        <div className="max-h-[62vh] min-h-[340px] overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 shadow-[0_1px_0_0_rgba(226,232,240,1)]">
              <tr>
                <th className="bg-slate-50 px-3 py-2.5"><SortHeader label="Número de artículo" colKey="codigo" /></th>
                <th className="min-w-[260px] bg-slate-50 px-3 py-2.5"><SortHeader label="Descripción del artículo" colKey="descripcion" /></th>
                <th className="min-w-[135px] bg-slate-50 px-2.5 py-2.5"><SortHeader label="U/M" colKey="unidadMedida" /></th>
                <th className="bg-slate-50 px-3 py-2.5"><SortHeader label="Total almacén" colKey="totalAlmacen" align="right" /></th>
                <th className="min-w-[140px] bg-slate-50 px-3 py-2.5"><SortHeader label="Marca" colKey="marca" /></th>
                {!isGuest && (
                  <th className="bg-slate-50 px-3 py-2.5"><SortHeader label="Precio" colKey="precio" align="right" /></th>
                )}
                <th className="bg-slate-50 px-3 py-2.5"><SortHeader label="Físico" colKey="fisico" align="right" /></th>
                <th className="bg-slate-50 px-3 py-2.5"><SortHeader label="Dif_fisico" colKey="difFisico" align="right" /></th>
                {!isGuest && (
                  <>
                    <th className="bg-slate-50 px-3 py-2.5"><SortHeader label="$$_Inv" colKey="montoInv" align="right" /></th>
                    <th className="bg-slate-50 px-3 py-2.5"><SortHeader label="$$_Fisico" colKey="montoFisico" align="right" /></th>
                    <th className="bg-slate-50 px-3 py-2.5"><SortHeader label="Dif_$$" colKey="difMonto" align="right" /></th>
                  </>
                )}
                <th className="min-w-[110px] bg-slate-50 px-3 py-2.5"><SortHeader label="Estatus" colKey="estatus" /></th>
                <th className="min-w-[110px] bg-slate-50 px-3 py-2.5"><SortHeader label="Tipo" colKey="tipo" /></th>
                <th className="min-w-[150px] bg-slate-50 px-3 py-2.5"><SortHeader label="Línea" colKey="linea" /></th>
                <th className="bg-slate-50 px-2.5 py-2.5"><SortHeader label="Revisión" colKey="revision" /></th>
                <th className="min-w-[90px] bg-slate-50 px-2.5 py-2.5"><SortHeader label="Bodega" colKey="bodega" /></th>
                <th className="min-w-[95px] bg-slate-50 px-2.5 py-2.5"><SortHeader label="En Conteo" colKey="inConteo" /></th>
              </tr>
              {/* Excel-style per-column multi-select & numeric filter row */}
              <tr className="border-t border-slate-200 bg-slate-50">
                <th className="bg-slate-50 px-2 py-1.5">
                  <input
                    type="text"
                    value={filters.codigo}
                    onChange={(e) => setTextColFilter('codigo', e.target.value)}
                    placeholder="Filtrar..."
                    aria-label="Filtrar por código"
                    className="h-7 w-28 rounded border border-slate-200 bg-white px-2 text-[11px] font-normal text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                  />
                </th>
                <th className="bg-slate-50 px-2 py-1.5">
                  <input
                    type="text"
                    value={filters.descripcion}
                    onChange={(e) => setTextColFilter('descripcion', e.target.value)}
                    placeholder="Contiene..."
                    aria-label="Filtrar por descripción"
                    className="h-7 w-full rounded border border-slate-200 bg-white px-2 text-[11px] font-normal text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                  />
                </th>
                <th className="bg-slate-50 px-2 py-1.5">
                  <MultiSelectFilter
                    options={unidadMedidaOptions}
                    selected={filters.unidadMedida}
                    onChange={(next) => setArrayColFilter('unidadMedida', next)}
                    placeholder="Todas"
                    ariaLabel="U/M"
                  />
                </th>
                <th className="bg-slate-50 px-2 py-1.5">
                  <input
                    type="text"
                    value={filters.totalAlmacen}
                    onChange={(e) => setTextColFilter('totalAlmacen', e.target.value)}
                    placeholder=">0, =0"
                    aria-label="Filtrar Total almacén"
                    className="h-7 w-20 rounded border border-slate-200 bg-white px-1.5 text-right text-[11px] font-normal text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                  />
                </th>
                <th className="bg-slate-50 px-2 py-1.5">
                  <MultiSelectFilter
                    options={marcaOptions}
                    selected={filters.marca}
                    onChange={(next) => setArrayColFilter('marca', next)}
                    placeholder="Todas"
                    ariaLabel="Marca"
                  />
                </th>
                {!isGuest && (
                  <th className="bg-slate-50 px-2 py-1.5">
                    <input
                      type="text"
                      value={filters.precio}
                      onChange={(e) => setTextColFilter('precio', e.target.value)}
                      placeholder=">0"
                      aria-label="Filtrar Precio"
                      className="h-7 w-16 rounded border border-slate-200 bg-white px-1.5 text-right text-[11px] font-normal text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                    />
                  </th>
                )}
                <th className="bg-slate-50 px-2 py-1.5">
                  <input
                    type="text"
                    value={filters.fisico}
                    onChange={(e) => setTextColFilter('fisico', e.target.value)}
                    placeholder=">0, =0"
                    aria-label="Filtrar Físico"
                    className="h-7 w-20 rounded border border-slate-200 bg-white px-1.5 text-right text-[11px] font-normal text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                  />
                </th>
                <th className="bg-slate-50 px-2 py-1.5">
                  <input
                    type="text"
                    value={filters.difFisico}
                    onChange={(e) => setTextColFilter('difFisico', e.target.value)}
                    placeholder="<0, >0"
                    aria-label="Filtrar Dif físico"
                    className="h-7 w-20 rounded border border-slate-200 bg-white px-1.5 text-right text-[11px] font-normal text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                  />
                </th>
                {!isGuest && (
                  <>
                    <th className="bg-slate-50 px-2 py-1.5">
                      <input
                        type="text"
                        value={filters.montoInv}
                        onChange={(e) => setTextColFilter('montoInv', e.target.value)}
                        placeholder=">100"
                        aria-label="Filtrar $$_Inv"
                        className="h-7 w-20 rounded border border-slate-200 bg-white px-1.5 text-right text-[11px] font-normal text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                      />
                    </th>
                    <th className="bg-slate-50 px-2 py-1.5">
                      <input
                        type="text"
                        value={filters.montoFisico}
                        onChange={(e) => setTextColFilter('montoFisico', e.target.value)}
                        placeholder=">100"
                        aria-label="Filtrar $$_Fisico"
                        className="h-7 w-20 rounded border border-slate-200 bg-white px-1.5 text-right text-[11px] font-normal text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                      />
                    </th>
                    <th className="bg-slate-50 px-2 py-1.5">
                      <input
                        type="text"
                        value={filters.difMonto}
                        onChange={(e) => setTextColFilter('difMonto', e.target.value)}
                        placeholder="<0, >0"
                        aria-label="Filtrar Dif_$$"
                        className="h-7 w-20 rounded border border-slate-200 bg-white px-1.5 text-right text-[11px] font-normal text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                      />
                    </th>
                  </>
                )}
                <th className="bg-slate-50 px-2 py-1.5">
                  <MultiSelectFilter
                    options={estatusOptions}
                    selected={filters.estatus}
                    onChange={(next) => setArrayColFilter('estatus', next)}
                    placeholder="Todos"
                    ariaLabel="Estatus"
                    searchable={false}
                  />
                </th>
                <th className="bg-slate-50 px-2 py-1.5">
                  <MultiSelectFilter
                    options={tipoOptions}
                    selected={filters.tipo}
                    onChange={(next) => setArrayColFilter('tipo', next)}
                    placeholder="Todos"
                    ariaLabel="Tipo"
                    searchable={false}
                  />
                </th>
                <th className="bg-slate-50 px-2 py-1.5">
                  <MultiSelectFilter
                    options={lineaOptions}
                    selected={filters.linea}
                    onChange={(next) => setArrayColFilter('linea', next)}
                    placeholder="Todas"
                    ariaLabel="Línea"
                  />
                </th>
                <th className="bg-slate-50 px-2 py-1.5">
                  <input
                    type="text"
                    value={filters.revision}
                    onChange={(e) => setTextColFilter('revision', e.target.value)}
                    placeholder="Rev."
                    aria-label="Filtrar Revisión"
                    className="h-7 w-20 rounded border border-slate-200 bg-white px-1.5 text-[11px] font-normal text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                  />
                </th>
                <th className="bg-slate-50 px-2 py-1.5">
                  <MultiSelectFilter
                    options={bodegaOptions}
                    selected={filters.bodega}
                    onChange={(next) => setArrayColFilter('bodega', next)}
                    placeholder="Todas"
                    ariaLabel="Bodega"
                    searchable={false}
                  />
                </th>
                <th className="bg-slate-50 px-2 py-1.5">
                  <MultiSelectFilter
                    options={inConteoOptions}
                    selected={filters.inConteo}
                    onChange={(next) => setArrayColFilter('inConteo', next)}
                    placeholder="Todos"
                    ariaLabel="En Conteo"
                    searchable={false}
                  />
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={isGuest ? 13 : 17} className="px-6 py-12 text-center text-sm text-slate-500">
                    No hay artículos que coincidan con los filtros aplicados.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => {
                  const rowKey = `${row.bodega}-${row.codigo}`;
                  const isEditing = editingKey === rowKey;
                  return (
                    <tr
                      key={rowKey}
                      className="transition-colors hover:bg-sky-50/50"
                    >
                      <td className="px-3 py-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectItem(row.codigo)}
                          className="font-mono font-semibold text-sky-700 hover:underline focus-visible:outline-2 focus-visible:outline-sky-600"
                          title="Ver ubicaciones y comparativo por año"
                        >
                          {row.codigo}
                        </button>
                      </td>
                      <td className="max-w-[300px] truncate px-3 py-2">
                        <button
                          type="button"
                          onClick={() => onSelectItem(row.codigo)}
                          className="block w-full truncate text-left text-slate-900 hover:text-sky-700 hover:underline"
                          title={row.descripcion}
                        >
                          {row.descripcion}
                        </button>
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        {isGuest ? (
                          <span className="px-1.5 py-0.5 text-slate-700">
                            {row.unidadMedida || '—'}
                          </span>
                        ) : isEditing ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={draftUm}
                              onChange={(e) => setDraftUm(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveEditUm(row);
                                if (e.key === 'Escape') cancelEditUm();
                              }}
                              maxLength={40}
                              autoFocus
                              disabled={savingUm}
                              aria-label={`Editar U/M para ${row.codigo}`}
                              className="h-6 w-20 rounded border border-sky-600 bg-white px-1.5 text-[11px] text-slate-900 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => saveEditUm(row)}
                              disabled={savingUm}
                              className="inline-flex h-6 w-6 items-center justify-center rounded bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60"
                              title="Guardar en Excel de OneDrive"
                            >
                              {savingUm ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Check className="h-3 w-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={cancelEditUm}
                              disabled={savingUm}
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                              title="Cancelar"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditUm(row)}
                            className="group inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-left text-slate-700 hover:bg-slate-100 hover:text-sky-700"
                            title="Clic para editar U/M (se guarda en el Excel de OneDrive)"
                          >
                            <span>{row.unidadMedida || '—'}</span>
                            <Pencil className="h-3 w-3 text-slate-300 opacity-0 transition-opacity group-hover:text-sky-600 group-hover:opacity-100" />
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800">
                        {formatNum(row.totalAlmacen)}
                      </td>
                      <td className="max-w-[160px] truncate px-3 py-2 text-slate-700" title={row.marca}>
                        {row.marca || '—'}
                      </td>
                      {!isGuest && (
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                          {formatMoney(row.precio, 4)}
                        </td>
                      )}
                      <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-slate-900">
                        {formatNum(row.fisico)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums ${
                          row.difFisico < 0
                            ? 'text-red-600'
                            : row.difFisico > 0
                            ? 'text-blue-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatSignedNum(row.difFisico)}
                      </td>
                      {!isGuest && (
                        <>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                            {formatMoney(row.montoInv)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                            {formatMoney(row.montoFisico)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono font-medium tabular-nums ${
                              row.difMonto < 0
                                ? 'text-red-600'
                                : row.difMonto > 0
                                ? 'text-blue-600'
                                : 'text-emerald-700'
                            }`}
                          >
                            {formatMoney(row.difMonto)}
                          </td>
                        </>
                      )}
                      <td className={`px-3 py-2 whitespace-nowrap ${statusTextClass(row.estatus)}`}>
                        {row.estatus}
                      </td>
                      <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{row.tipo || '—'}</td>
                      <td className="max-w-[160px] truncate px-3 py-2 text-slate-600" title={row.linea}>
                        {row.linea || '—'}
                      </td>
                      <td className="px-2.5 py-2 text-slate-600 whitespace-nowrap">{row.revision || '—'}</td>
                      <td className="px-2.5 py-2 font-mono font-medium text-slate-700 whitespace-nowrap">
                        {row.bodega}
                      </td>
                      <td className="px-2.5 py-2 whitespace-nowrap">
                        <span className={row.inConteo ? 'font-medium text-emerald-700' : 'text-slate-400'}>
                          {row.inConteo ? `Sí (${row.conteoLines})` : 'No'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {/* Sticky Totals Row for Filtered Results */}
            {filteredAndSorted.length > 0 && (
              <tfoot className="sticky bottom-0 z-10 border-t border-slate-200 bg-slate-50 font-semibold text-slate-900 shadow-[0_-1px_0_0_rgba(226,232,240,1)]">
                <tr>
                  <td colSpan={3} className="bg-slate-50 px-3 py-2.5 text-xs">
                    Totales filtrados ({formatNum(filteredAndSorted.length)} artículos)
                  </td>
                  <td className="bg-slate-50 px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatNum(filteredTotals.totalAlmacen)}
                  </td>
                  <td colSpan={isGuest ? 1 : 2} className="bg-slate-50" />
                  <td className="bg-slate-50 px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatNum(filteredTotals.fisico)}
                  </td>
                  <td
                    className={`bg-slate-50 px-3 py-2.5 text-right font-mono tabular-nums ${
                      filteredTotals.difFisico < 0
                        ? 'text-red-600'
                        : filteredTotals.difFisico > 0
                        ? 'text-blue-600'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatSignedNum(filteredTotals.difFisico)}
                  </td>
                  {!isGuest && (
                    <>
                      <td className="bg-slate-50 px-3 py-2.5 text-right font-mono tabular-nums">
                        {formatMoney(filteredTotals.montoInv)}
                      </td>
                      <td className="bg-slate-50 px-3 py-2.5 text-right font-mono tabular-nums">
                        {formatMoney(filteredTotals.montoFisico)}
                      </td>
                      <td
                        className={`bg-slate-50 px-3 py-2.5 text-right font-mono tabular-nums ${
                          filteredTotals.difMonto < 0
                            ? 'text-red-600'
                            : filteredTotals.difMonto > 0
                            ? 'text-blue-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatMoney(filteredTotals.difMonto)}
                      </td>
                    </>
                  )}
                  <td colSpan={6} className="bg-slate-50" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>
              Mostrando{' '}
              <strong className="font-mono text-slate-900">
                {filteredAndSorted.length === 0 ? 0 : (safePage - 1) * pageSize + 1}
              </strong>
              –
              <strong className="font-mono text-slate-900">
                {Math.min(safePage * pageSize, filteredAndSorted.length)}
              </strong>{' '}
              de <strong className="font-mono text-slate-900">{formatNum(filteredAndSorted.length)}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <label className="flex items-center gap-1.5">
              <span>Filas:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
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
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 rounded border border-slate-200 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Anterior
            </button>
            <span className="px-2 font-mono tabular-nums text-slate-700">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 rounded border border-slate-200 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Siguiente
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
