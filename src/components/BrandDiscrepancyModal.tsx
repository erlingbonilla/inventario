import { useEffect, useMemo, useState } from 'react';
import { Download, Search, X } from 'lucide-react';
import type { BaseItem } from '../../lib/types';
import { formatMoney, formatNum, formatSignedNum } from '../lib/formatters';
import { downloadExcelFile } from '../lib/excelExport';

interface BrandDiscrepancyModalProps {
  brand: string | null;
  bodega: string;
  brandMode: 'ALL' | 'ZERO';
  baseItems: BaseItem[];
  onSelectItem: (codigo: string) => void;
  onClose: () => void;
}

export function BrandDiscrepancyModal({
  brand,
  bodega,
  brandMode,
  baseItems,
  onSelectItem,
  onClose,
}: BrandDiscrepancyModalProps) {
  const [search, setSearch] = useState('');
  const [estatusFilter, setEstatusFilter] = useState<'ALL' | 'Faltante' | 'Sobrante'>('ALL');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!brand) return;
    setSearch('');
    setEstatusFilter('ALL');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const dialogs = document.querySelectorAll('[role="dialog"]');
        const topDialog = dialogs[dialogs.length - 1];
        if (!topDialog || topDialog.getAttribute('aria-label') === `Discrepancias de marca ${brand}`) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [brand, onClose]);

  const brandItems = useMemo(() => {
    if (!brand) return [];
    return baseItems
      .filter((item) => {
        if (bodega !== 'ALL' && item.bodega !== bodega) return false;
        const itemBrand = item.marca || 'Sin Marca';
        if (itemBrand !== brand) return false;
        if (brandMode === 'ZERO' && item.fisico !== 0) return false;
        return (
          item.estatus === 'Faltante' ||
          item.estatus === 'Sobrante' ||
          Math.abs(item.difMonto) > 0.005 ||
          Math.abs(item.difFisico) > 0.0001
        );
      })
      .sort(
        (a, b) =>
          a.difMonto - b.difMonto ||
          a.difFisico - b.difFisico ||
          a.codigo.localeCompare(b.codigo)
      );
  }, [brand, bodega, brandMode, baseItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return brandItems.filter((item) => {
      if (estatusFilter !== 'ALL' && item.estatus !== estatusFilter) return false;
      if (!q) return true;
      return (
        item.codigo.toLowerCase().includes(q) ||
        item.descripcion.toLowerCase().includes(q) ||
        item.bodega.toLowerCase().includes(q) ||
        item.unidadMedida.toLowerCase().includes(q)
      );
    });
  }, [brandItems, search, estatusFilter]);

  const totals = useMemo(() => {
    let faltante = 0;
    let sobrante = 0;
    let difMonto = 0;
    let totalAlmacen = 0;
    let fisico = 0;
    let difFisico = 0;
    let montoInv = 0;
    let montoFisico = 0;

    for (const item of filteredItems) {
      totalAlmacen += item.totalAlmacen;
      fisico += item.fisico;
      difFisico += item.difFisico;
      montoInv += item.montoInv;
      montoFisico += item.montoFisico;
      difMonto += item.difMonto;
      if (item.estatus === 'Faltante' || item.difMonto < 0) {
        faltante += item.difMonto;
      } else if (item.estatus === 'Sobrante' || item.difMonto > 0) {
        sobrante += item.difMonto;
      }
    }

    return {
      faltante,
      sobrante,
      difMonto,
      totalAlmacen,
      fisico,
      difFisico,
      montoInv,
      montoFisico,
    };
  }, [filteredItems]);

  if (!brand) return null;

  const handleExportExcel = async () => {
    if (exporting || filteredItems.length === 0) return;
    setExporting(true);
    try {
      const safeBrand = brand.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Marca';
      await downloadExcelFile({
        fileName: `Diferencias_${safeBrand}_${bodega}_${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: `Dif ${safeBrand}`.slice(0, 31),
        columns: [
          { header: 'Bodega', width: 10, kind: 'text' },
          { header: 'Número de artículo', width: 18, kind: 'code10' },
          { header: 'Descripción del artículo', width: 42, kind: 'text' },
          { header: 'U/M', width: 14, kind: 'text' },
          { header: 'Sistema', width: 12, kind: 'int' },
          { header: 'Físico', width: 12, kind: 'int' },
          { header: 'Dif_fisico', width: 12, kind: 'int' },
          { header: 'Precio', width: 14, kind: 'money' },
          { header: '$$_Inv', width: 15, kind: 'money' },
          { header: '$$_Fisico', width: 15, kind: 'money' },
          { header: 'Dif_$$', width: 15, kind: 'money' },
          { header: 'Estatus', width: 13, kind: 'text' },
          { header: 'En Conteo', width: 12, kind: 'text' },
        ],
        rows: filteredItems.map((r) => [
          r.bodega,
          r.codigo,
          r.descripcion,
          r.unidadMedida,
          r.totalAlmacen,
          r.fisico,
          r.difFisico,
          r.precio,
          r.montoInv,
          r.montoFisico,
          r.difMonto,
          r.estatus,
          r.inConteo ? 'Sí' : 'No',
        ]),
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Discrepancias de marca ${brand}`}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/70 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-sky-700">Diferencias por Marca</span>
              <span aria-hidden="true">·</span>
              <span>{bodega === 'ALL' ? 'Consolidado 2026' : `Bodega ${bodega}`}</span>
              <span aria-hidden="true">·</span>
              <span>{brandMode === 'ZERO' ? 'Solo Físico = 0' : 'Todas las líneas'}</span>
            </div>
            <h2 className="mt-1 truncate text-lg font-bold text-slate-900">{brand}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              <span>
                <strong className="font-mono text-slate-800">{formatNum(filteredItems.length)}</strong>{' '}
                {filteredItems.length === 1 ? 'código con discrepancia' : 'códigos con discrepancia'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Faltante:{' '}
                <strong className="font-mono text-red-600">{formatMoney(totals.faltante)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Sobrante:{' '}
                <strong className="font-mono text-blue-600">{formatMoney(totals.sobrante)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Neto:{' '}
                <strong
                  className={`font-mono ${
                    totals.difMonto < -0.005
                      ? 'text-red-600'
                      : totals.difMonto > 0.005
                      ? 'text-blue-600'
                      : 'text-emerald-700'
                  }`}
                >
                  {formatMoney(totals.difMonto)}
                </strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-sky-600"
            aria-label="Cerrar reporte de marca"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar código o descripción..."
                className="h-8 w-60 rounded-md border border-slate-200 bg-white pr-2.5 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center rounded-md bg-slate-100 p-0.5 text-xs">
              {(['ALL', 'Faltante', 'Sobrante'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setEstatusFilter(opt)}
                  className={`rounded px-2.5 py-1 font-medium transition-colors ${
                    estatusFilter === opt
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt === 'ALL' ? 'Todos' : opt}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting || filteredItems.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Exportando...' : `Exportar Excel (${formatNum(filteredItems.length)})`}
          </button>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto">
          {filteredItems.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              No hay códigos con discrepancia para este filtro.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  {bodega === 'ALL' && (
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Bod.</th>
                  )}
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Número de artículo</th>
                  <th className="min-w-[230px] px-3 py-2.5 font-semibold">Descripción del artículo</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">U/M</th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Sistema</th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Físico</th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Dif_fisico</th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Precio</th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">$$_Inv</th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">$$_Fisico</th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Dif_$$ ↑</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Estatus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => {
                  const difClass =
                    item.difMonto < -0.005 || item.estatus === 'Faltante'
                      ? 'text-red-600'
                      : item.difMonto > 0.005 || item.estatus === 'Sobrante'
                      ? 'text-blue-600'
                      : 'text-emerald-700';

                  return (
                    <tr key={`${item.bodega}-${item.codigo}`} className="hover:bg-slate-50/90">
                      {bodega === 'ALL' && (
                        <td className="px-3 py-2 font-mono font-medium text-slate-700 whitespace-nowrap">
                          {item.bodega}
                        </td>
                      )}
                      <td className="px-3 py-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectItem(item.codigo)}
                          className="font-mono font-semibold text-sky-700 hover:underline"
                          title="Ver ubicaciones de conteo y detalle anual"
                        >
                          {item.codigo}
                        </button>
                      </td>
                      <td className="max-w-[280px] truncate px-3 py-2 text-slate-700" title={item.descripcion}>
                        {item.descripcion}
                      </td>
                      <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                        {item.unidadMedida || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatNum(item.totalAlmacen)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatNum(item.fisico)}
                      </td>
                      <td className={`px-3 py-2 text-right font-mono font-medium tabular-nums whitespace-nowrap ${difClass}`}>
                        {formatSignedNum(item.difFisico)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatMoney(item.precio)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatMoney(item.montoInv)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatMoney(item.montoFisico)}
                      </td>
                      <td className={`px-3 py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${difClass}`}>
                        {formatMoney(item.difMonto)}
                      </td>
                      <td className={`px-3 py-2 font-medium whitespace-nowrap ${difClass}`}>
                        {item.estatus}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="sticky bottom-0 z-10 border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                <tr>
                  <td
                    colSpan={bodega === 'ALL' ? 4 : 3}
                    className="px-3 py-2.5 text-slate-700"
                  >
                    Totales ({formatNum(filteredItems.length)} códigos)
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatNum(totals.totalAlmacen)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatNum(totals.fisico)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                      totals.difFisico < 0
                        ? 'text-red-600'
                        : totals.difFisico > 0
                        ? 'text-blue-600'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatSignedNum(totals.difFisico)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-400">—</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatMoney(totals.montoInv)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatMoney(totals.montoFisico)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                      totals.difMonto < -0.005
                        ? 'text-red-600'
                        : totals.difMonto > 0.005
                        ? 'text-blue-600'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(totals.difMonto)}
                  </td>
                  <td className="px-3 py-2.5" />
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
