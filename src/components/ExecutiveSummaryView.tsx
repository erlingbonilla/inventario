import { useMemo, useRef, useState } from 'react';
import { Calendar, Download, Globe2 } from 'lucide-react';
import {
  BRANCH_META,
  COUNTRY_CODES,
  COUNTRY_META,
  type BranchCode,
  type CountryCode,
  type ExecutiveMetricsRow,
  type ExecutiveSummaryPayload,
} from '../../lib/types';
import { formatMoney, formatNum } from '../lib/formatters';
import { downloadExcelFile } from '../lib/excelExport';
import { CopyImageButton } from './CopyImageButton';

interface ExecutiveSummaryViewProps {
  summary: ExecutiveSummaryPayload;
  loadedBranches2026: string[];
  onSelectBranch: (branch: BranchCode) => void;
}

function formatPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return `${val.toFixed(2)}%`;
}

function formatScheduleDate(iso: string): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function moneySignClass(v: number, loaded = true): string {
  if (!loaded) return 'text-slate-400';
  if (Math.abs(v) < 0.005) return 'text-emerald-700';
  return v < 0 ? 'text-red-600' : 'text-blue-600';
}

function eriToneClass(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'text-slate-400';
  if (val >= 98) return 'text-emerald-700 font-semibold';
  if (val >= 90) return 'text-slate-800 font-semibold';
  return 'text-red-600 font-semibold';
}

interface CountryCardProps {
  country: CountryCode;
  summary: ExecutiveSummaryPayload;
  onSelectBranch: (branch: BranchCode) => void;
  className?: string;
}

function CountryBreakdownCard({ country, summary, onSelectBranch, className = '' }: CountryCardProps) {
  const cardRef = useRef<HTMLElement>(null);
  const meta = COUNTRY_META[country];
  const branches = meta.displayBranches;
  const totalRow = summary.countryTotals[country];

  const rows: Array<{
    key: string;
    label: string;
    branchCode?: BranchCode;
    data: ExecutiveMetricsRow;
  }> = branches.map((b) => ({
    key: b,
    label: b === 'EX' ? 'EX (Ext)' : b === 'SP' ? 'SP (Ctrl)' : b === 'TE' ? 'TE (TGU)' : b,
    branchCode: b,
    data: summary.byBranch[b],
  }));

  const metricLines: Array<{
    id: string;
    label: string;
    render: (r: ExecutiveMetricsRow) => string;
    tone: (r: ExecutiveMetricsRow) => string;
  }> = [
    {
      id: 'faltante',
      label: 'Faltante',
      render: (r) => (r.loaded ? formatMoney(r.faltante) : '—'),
      tone: (r) => (r.loaded ? (r.faltante < -0.005 ? 'text-red-600' : 'text-slate-500') : 'text-slate-400'),
    },
    {
      id: 'sobrante',
      label: 'Sobrante',
      render: (r) => (r.loaded ? formatMoney(r.sobrante) : '—'),
      tone: (r) => (r.loaded ? (r.sobrante > 0.005 ? 'text-blue-600' : 'text-slate-500') : 'text-slate-400'),
    },
    {
      id: 'neto',
      label: 'Neto',
      render: (r) => (r.loaded ? formatMoney(r.neto) : '—'),
      tone: (r) => `${moneySignClass(r.neto, r.loaded)} font-semibold`,
    },
    {
      id: 'invTotal',
      label: 'Inv Total',
      render: (r) => (r.loaded ? formatMoney(r.invTotal) : '—'),
      tone: (r) => (r.loaded ? 'text-slate-900 font-medium' : 'text-slate-400'),
    },
    {
      id: 'pct',
      label: '% (Fís/Inv)',
      render: (r) => (r.loaded ? formatPct(r.pctExactitud) : '—'),
      tone: (r) => (r.loaded ? 'text-slate-800' : 'text-slate-400'),
    },
    {
      id: 'eriMoney',
      label: 'ERI $$$',
      render: (r) => (r.loaded ? formatPct(r.eriMoney) : '—'),
      tone: (r) => eriToneClass(r.eriMoney),
    },
    {
      id: 'eriItems',
      label: 'ERI ITEMS',
      render: (r) => (r.loaded ? formatPct(r.eriItems) : '—'),
      tone: (r) => eriToneClass(r.eriItems),
    },
  ];

  const loadedCount = branches.filter((b) => summary.byBranch[b].loaded).length;

  return (
    <section
      ref={cardRef}
      className={`overflow-hidden rounded-lg border border-slate-200 bg-white ${className}`}
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900">
            {meta.name}{' '}
            <span className="ml-1 font-mono text-xs font-medium text-slate-500">({country})</span>
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {loadedCount} de {branches.length}{' '}
            {branches.length === 1 ? 'bodega cargada' : 'bodegas cargadas'}
            {' · '}
            <span className="font-mono font-medium text-slate-600">
              {totalRow.loaded ? `${formatNum(totalRow.totalItems)} SKUs` : 'Pendiente'}
            </span>
          </p>
        </div>
        <CopyImageButton
          targetRef={cardRef}
          fileName={`Resumen_${country}_2026.png`}
          contextLabel={`Resumen Gerencial 2026 · ${meta.name} (${country})`}
          label="Imagen"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[11px]">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2 font-semibold whitespace-nowrap">Concepto</th>
              {rows.map((r) => (
                <th key={r.key} className="px-2 py-2 text-right font-semibold whitespace-nowrap">
                  {r.branchCode && r.data.loaded ? (
                    <button
                      type="button"
                      onClick={() => onSelectBranch(r.branchCode!)}
                      title={`Ver Base 2026 de ${BRANCH_META[r.branchCode].label}`}
                      className="font-mono text-sky-700 hover:text-sky-900 hover:underline"
                    >
                      {r.label}
                    </button>
                  ) : (
                    <span
                      className="font-mono text-slate-400"
                      title={`Archivo esperado: ${r.branchCode ? BRANCH_META[r.branchCode].fileHint : ''}`}
                    >
                      {r.label}
                    </span>
                  )}
                </th>
              ))}
              {branches.length > 1 && (
                <th className="px-3 py-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                  Total
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {metricLines.map((line) => {
              const highlight = line.id === 'neto' || line.id === 'eriMoney';
              return (
                <tr key={line.id} className={highlight ? 'bg-slate-50/50' : 'hover:bg-slate-50/60'}>
                  <td className={`px-3 py-2 whitespace-nowrap ${highlight ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                    {line.label}
                  </td>
                  {rows.map((r) => (
                    <td
                      key={r.key}
                      className={`px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap ${line.tone(r.data)}`}
                    >
                      {line.render(r.data)}
                    </td>
                  ))}
                  {branches.length > 1 && (
                    <td
                      className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap font-semibold ${line.tone(totalRow)}`}
                    >
                      {line.render(totalRow)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ExecutiveSummaryView({
  summary,
  loadedBranches2026,
  onSelectBranch,
}: ExecutiveSummaryViewProps) {
  const [rotationScope, setRotationScope] = useState<string>('ALL');
  const [exporting, setExporting] = useState(false);
  const resumenPaisRef = useRef<HTMLElement>(null);
  const scheduleRef = useRef<HTMLElement>(null);
  const rotationRef = useRef<HTMLElement>(null);

  const rotationScopeOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: 'ALL', label: 'Total Regional' },
      ...COUNTRY_CODES.map((c) => ({
        value: `COUNTRY:${c}`,
        label: `${COUNTRY_META[c].name} (${c})`,
      })),
    ];
    for (const b of loadedBranches2026) {
      const code = b as BranchCode;
      if (BRANCH_META[code]) {
        opts.push({ value: code, label: BRANCH_META[code].label });
      }
    }
    return opts;
  }, [loadedBranches2026]);

  const activeRotationRows = summary.rotationByScope[rotationScope] ?? [];
  const rotationTotals = useMemo(() => {
    let codigos = 0;
    let cuadrados = 0;
    let faltante = 0;
    let sobrante = 0;
    let invTotal = 0;
    let fisicoTotal = 0;
    for (const r of activeRotationRows) {
      codigos += r.codigos;
      cuadrados += r.cuadrados;
      faltante += r.faltante;
      sobrante += r.sobrante;
      invTotal += r.invTotal;
      fisicoTotal += r.fisicoTotal;
    }
    const neto = sobrante + faltante;
    return {
      codigos,
      cuadrados,
      faltante,
      sobrante,
      neto,
      invTotal,
      fisicoTotal,
      eriMoney: Math.abs(invTotal) > 0.0001 ? (1 - (sobrante - faltante) / invTotal) * 100 : null,
      eriItems: codigos > 0 ? (cuadrados / codigos) * 100 : null,
    };
  }, [activeRotationRows]);

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const rows: Array<Array<string | number>> = [];
      for (const c of COUNTRY_CODES) {
        const meta = COUNTRY_META[c];
        for (const b of meta.displayBranches) {
          const r = summary.byBranch[b];
          rows.push([
            meta.name,
            b,
            r.loaded ? 'Cargada' : 'Pendiente',
            r.totalItems,
            r.cuadrados,
            Number(r.faltante.toFixed(2)),
            Number(r.sobrante.toFixed(2)),
            Number(r.neto.toFixed(2)),
            Number(r.invTotal.toFixed(2)),
            r.pctExactitud !== null ? `${r.pctExactitud.toFixed(2)}%` : '—',
            r.eriMoney !== null ? `${r.eriMoney.toFixed(2)}%` : '—',
            r.eriItems !== null ? `${r.eriItems.toFixed(2)}%` : '—',
          ]);
        }
        const ct = summary.countryTotals[c];
        rows.push([
          meta.name,
          `Subtotal ${c}`,
          ct.loaded ? 'Cargada' : 'Pendiente',
          ct.totalItems,
          ct.cuadrados,
          Number(ct.faltante.toFixed(2)),
          Number(ct.sobrante.toFixed(2)),
          Number(ct.neto.toFixed(2)),
          Number(ct.invTotal.toFixed(2)),
          ct.pctExactitud !== null ? `${ct.pctExactitud.toFixed(2)}%` : '—',
          ct.eriMoney !== null ? `${ct.eriMoney.toFixed(2)}%` : '—',
          ct.eriItems !== null ? `${ct.eriItems.toFixed(2)}%` : '—',
        ]);
      }
      const tot = summary.total;
      rows.push([
        'TOTAL REGIONAL',
        'ALL',
        tot.loaded ? 'Consolidado' : 'Pendiente',
        tot.totalItems,
        tot.cuadrados,
        Number(tot.faltante.toFixed(2)),
        Number(tot.sobrante.toFixed(2)),
        Number(tot.neto.toFixed(2)),
        Number(tot.invTotal.toFixed(2)),
        tot.pctExactitud !== null ? `${tot.pctExactitud.toFixed(2)}%` : '—',
        tot.eriMoney !== null ? `${tot.eriMoney.toFixed(2)}%` : '—',
        tot.eriItems !== null ? `${tot.eriItems.toFixed(2)}%` : '—',
      ]);

      await downloadExcelFile({
        fileName: 'Resumen_Gerencial_2026.xlsx',
        sheetName: 'Consolidado 2026',
        columns: [
          { header: 'País', width: 16 },
          { header: 'Bodega', width: 14 },
          { header: 'Estado', width: 12 },
          { header: 'SKUs', width: 10, kind: 'int' },
          { header: 'Cuadrados', width: 12, kind: 'int' },
          { header: 'Faltante', width: 15, kind: 'money' },
          { header: 'Sobrante', width: 15, kind: 'money' },
          { header: 'Neto', width: 15, kind: 'money' },
          { header: 'Inv Total', width: 16, kind: 'money' },
          { header: '% (Fís/Inv)', width: 13 },
          { header: 'ERI $$$', width: 12 },
          { header: 'ERI ITEMS', width: 12 },
        ],
        rows,
      });
    } finally {
      setExporting(false);
    }
  };

  const countryCols = [...summary.byCountry, summary.total];
  const regionalKpis = [
    {
      label: 'Inv Total Regional',
      value: formatMoney(summary.total.invTotal),
      sub: `${formatNum(summary.total.totalItems)} artículos cargados`,
      tone: 'text-slate-900',
    },
    {
      label: 'Diferencia Neta',
      value: formatMoney(summary.total.neto),
      sub: `Falt. ${formatMoney(summary.total.faltante)} · Sob. ${formatMoney(summary.total.sobrante)}`,
      tone: moneySignClass(summary.total.neto, summary.total.loaded),
    },
    {
      label: 'ERI $$$ Regional',
      value: formatPct(summary.total.eriMoney),
      sub: 'Exactitud monetaria (1 − |F+S| / Inv)',
      tone: eriToneClass(summary.total.eriMoney),
    },
    {
      label: 'ERI Items Regional',
      value: formatPct(summary.total.eriItems),
      sub: `${formatNum(summary.total.cuadrados)} SKUs cuadrados`,
      tone: eriToneClass(summary.total.eriItems),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Executive KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {regionalKpis.map((kpi) => (
          <div key={kpi.label} className="rounded-lg border border-slate-200 bg-white px-5 py-4">
            <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
            <p className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${kpi.tone}`}>
              {kpi.value}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* RESUMEN PAIS + PROGRAMACION DE INVENTARIOS 2026 */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section
          ref={resumenPaisRef}
          className="overflow-hidden rounded-lg border border-slate-200 bg-white xl:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-sky-700" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Resumen por País (Consolidado 2026)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Mismas métricas y fórmulas del libro Resumenes2026, calculadas en vivo
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2" data-copy-hide="true">
              <CopyImageButton
                targetRef={resumenPaisRef}
                fileName="Resumen_Por_Pais_2026.png"
                contextLabel="Resumen Gerencial 2026 · Consolidado Regional"
                label="Imagen"
              />
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={exporting}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                {exporting ? 'Generando...' : 'Exportar Excel'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Concepto</th>
                  {countryCols.map((c) => (
                    <th
                      key={c.key}
                      className={`px-4 py-3 text-right font-semibold whitespace-nowrap ${
                        c.key === 'TOTAL' ? 'text-slate-900' : ''
                      }`}
                    >
                      <span className="font-mono">{c.key === 'TOTAL' ? 'Total' : c.key}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                <tr>
                  <td className="px-5 py-3 text-slate-700">Faltante</td>
                  {countryCols.map((c) => (
                    <td
                      key={c.key}
                      className={`px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        c.loaded ? (c.faltante < -0.005 ? 'text-red-600' : 'text-slate-500') : 'text-slate-400'
                      } ${c.key === 'TOTAL' ? 'font-bold' : ''}`}
                    >
                      {c.loaded ? formatMoney(c.faltante) : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-5 py-3 text-slate-700">Sobrante</td>
                  {countryCols.map((c) => (
                    <td
                      key={c.key}
                      className={`px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        c.loaded ? (c.sobrante > 0.005 ? 'text-blue-600' : 'text-slate-500') : 'text-slate-400'
                      } ${c.key === 'TOTAL' ? 'font-bold' : ''}`}
                    >
                      {c.loaded ? formatMoney(c.sobrante) : '—'}
                    </td>
                  ))}
                </tr>
                <tr className="bg-slate-50/60">
                  <td className="px-5 py-3 font-semibold text-slate-900">Neto</td>
                  {countryCols.map((c) => (
                    <td
                      key={c.key}
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${moneySignClass(
                        c.neto,
                        c.loaded
                      )}`}
                    >
                      {c.loaded ? formatMoney(c.neto) : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-5 py-3 text-slate-700">Inv Total</td>
                  {countryCols.map((c) => (
                    <td
                      key={c.key}
                      className={`px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        c.loaded ? 'text-slate-900 font-medium' : 'text-slate-400'
                      } ${c.key === 'TOTAL' ? 'font-bold' : ''}`}
                    >
                      {c.loaded ? formatMoney(c.invTotal) : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-5 py-3 text-slate-700">% (Físico / Inv)</td>
                  {countryCols.map((c) => (
                    <td
                      key={c.key}
                      className={`px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        c.loaded ? 'text-slate-800' : 'text-slate-400'
                      } ${c.key === 'TOTAL' ? 'font-semibold' : ''}`}
                    >
                      {formatPct(c.pctExactitud)}
                    </td>
                  ))}
                </tr>
                <tr className="bg-sky-50/40">
                  <td className="px-5 py-3 font-semibold text-slate-900">ERI $$$</td>
                  {countryCols.map((c) => (
                    <td
                      key={c.key}
                      className={`px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap ${eriToneClass(
                        c.eriMoney
                      )}`}
                    >
                      {formatPct(c.eriMoney)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-5 py-3 font-medium text-slate-800">ERI ITEMS</td>
                  {countryCols.map((c) => (
                    <td
                      key={c.key}
                      className={`px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap ${eriToneClass(
                        c.eriItems
                      )}`}
                    >
                      {formatPct(c.eriItems)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section
          ref={scheduleRef}
          className="overflow-hidden rounded-lg border border-slate-200 bg-white xl:col-span-5"
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 shrink-0 text-sky-700" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Programación de Inventarios 2026
                </h2>
                <p className="text-[11px] text-slate-500">
                  {summary.scheduleSource === 'onedrive'
                    ? 'Leído en vivo desde Resumenes2026.xlsx'
                    : 'Calendario base de referencia 2026'}
                </p>
              </div>
            </div>
            <CopyImageButton
              targetRef={scheduleRef}
              fileName="Programacion_Inventarios_2026.png"
              contextLabel="Programación de Inventarios 2026"
              label="Imagen"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Sucursal</th>
                  <th className="px-3 py-2.5 font-semibold">Inicio</th>
                  <th className="px-3 py-2.5 font-semibold">Fin</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Estatus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.schedule.map((row, idx) => {
                  const isDone =
                    row.estatus.toLowerCase().includes('realiz') || row.loaded;
                  const statusLabel = row.loaded
                    ? 'Cargado'
                    : row.estatus || 'Programado';
                  return (
                    <tr key={`${row.sucursalLabel}-${idx}`} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {row.branchCode && row.loaded ? (
                          <button
                            type="button"
                            onClick={() => onSelectBranch(row.branchCode!)}
                            className="text-sky-700 hover:underline"
                          >
                            {row.sucursalLabel}
                          </button>
                        ) : (
                          row.sucursalLabel
                        )}
                        {row.country && (
                          <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                            {row.country}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {formatScheduleDate(row.fechaInicio)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {formatScheduleDate(row.fechaFin)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right whitespace-nowrap font-medium ${
                          row.loaded
                            ? 'text-emerald-700'
                            : isDone
                            ? 'text-sky-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {statusLabel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Per-Country Branch Cards */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {COUNTRY_CODES.map((country) => (
          <CountryBreakdownCard
            key={country}
            country={country}
            summary={summary}
            onSelectBranch={onSelectBranch}
            className={
              country === 'ES'
                ? 'xl:col-span-5'
                : country === 'GT'
                ? 'xl:col-span-3'
                : 'xl:col-span-4'
            }
          />
        ))}
      </div>

      {/* Rotation / Tipo Breakdown */}
      <section ref={rotationRef} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Desglose por Rotación / Tipo
            </h2>
            <p className="text-[11px] text-slate-500">
              Resumen monetario y exactitud por clasificación de producto (TIPO 1–5, TIPO L)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2" data-copy-hide="true">
            <select
              value={rotationScope}
              onChange={(e) => setRotationScope(e.target.value)}
              aria-label="Filtrar desglose por rotación"
              className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-sky-600 focus:outline-none"
            >
              {rotationScopeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <CopyImageButton
              targetRef={rotationRef}
              fileName={`Rotacion_${rotationScope.replace(':', '_')}_2026.png`}
              contextLabel={`Desglose por Rotación / Tipo · ${
                rotationScopeOptions.find((o) => o.value === rotationScope)?.label ?? rotationScope
              }`}
              label="Imagen"
            />
          </div>
        </div>

        {activeRotationRows.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500">
            Aún no hay archivos Excel 2026 cargados para este país o bodega.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Rotación / Tipo</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Códigos</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Inv Total</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Físico</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Faltante</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Sobrante</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Neto</th>
                  <th className="px-3 py-2.5 text-right font-semibold">ERI $$$</th>
                  <th className="px-5 py-2.5 text-right font-semibold">ERI ITEMS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeRotationRows.map((row) => (
                  <tr key={row.tipo} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                      {row.tipo}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {formatNum(row.codigos)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {formatMoney(row.invTotal)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatMoney(row.fisicoTotal)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${row.faltante < -0.005 ? 'text-red-600' : 'text-slate-400'}`}>
                      {formatMoney(row.faltante)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${row.sobrante > 0.005 ? 'text-blue-600' : 'text-slate-400'}`}>
                      {formatMoney(row.sobrante)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${moneySignClass(row.neto)}`}>
                      {formatMoney(row.neto)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${eriToneClass(row.eriMoney)}`}>
                      {formatPct(row.eriMoney)}
                    </td>
                    <td className={`px-5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${eriToneClass(row.eriItems)}`}>
                      {formatPct(row.eriItems)}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-slate-200 bg-slate-50 font-semibold">
                  <td className="px-5 py-3 text-slate-900">Total</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-900">
                    {formatNum(rotationTotals.codigos)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                    {formatMoney(rotationTotals.invTotal)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                    {formatMoney(rotationTotals.fisicoTotal)}
                  </td>
                  <td className={`px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap ${rotationTotals.faltante < -0.005 ? 'text-red-600' : 'text-slate-500'}`}>
                    {formatMoney(rotationTotals.faltante)}
                  </td>
                  <td className={`px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap ${rotationTotals.sobrante > 0.005 ? 'text-blue-600' : 'text-slate-500'}`}>
                    {formatMoney(rotationTotals.sobrante)}
                  </td>
                  <td className={`px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap ${moneySignClass(rotationTotals.neto)}`}>
                    {formatMoney(rotationTotals.neto)}
                  </td>
                  <td className={`px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap ${eriToneClass(rotationTotals.eriMoney)}`}>
                    {formatPct(rotationTotals.eriMoney)}
                  </td>
                  <td className={`px-5 py-3 text-right font-mono tabular-nums whitespace-nowrap ${eriToneClass(rotationTotals.eriItems)}`}>
                    {formatPct(rotationTotals.eriItems)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
