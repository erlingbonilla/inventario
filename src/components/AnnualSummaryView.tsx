import { BRANCHES, type AnnualMatrixRow, type FileSyncInfo } from '../../lib/types';
import {
  formatBytes,
  formatDateTimeLocal,
  formatMoney,
  formatNum,
  formatSignedNum,
} from '../lib/formatters';

interface AnnualSummaryViewProps {
  rows: AnnualMatrixRow[];
  moneyRows: AnnualMatrixRow[];
  files: FileSyncInfo[];
  loadedBranches2026: string[];
  pendingBranches2026: string[];
}

export function AnnualSummaryView({
  rows,
  moneyRows,
  files,
  loadedBranches2026,
  pendingBranches2026,
}: AnnualSummaryViewProps) {
  const difClass = (v: number) => {
    if (Math.abs(v) < 0.0001) return 'text-emerald-700';
    return v < 0 ? 'text-red-600' : 'text-blue-600';
  };

  const maxAbsBranch = Math.max(
    1,
    ...rows.flatMap((r) => BRANCHES.map((b) => Math.abs(r[b])))
  );

  return (
    <div className="space-y-6">
      {/* Dual Annual Matrix Cards: Units (Dif_fisico) + Monetary (Dif_$$) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Matrix 1: Diferencias Físicas (Unidades) */}
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 bg-slate-50/60 px-6 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Consolidado Anual · Unidades (Dif_fisico)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              2023–2026 por sucursal · Negativo: faltante · Positivo (azul): sobrante
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Año</th>
                  {BRANCHES.map((b) => (
                    <th key={b} className="px-4 py-3 text-right font-semibold">
                      {b}
                    </th>
                  ))}
                  <th className="px-5 py-3 text-right font-semibold text-slate-900">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr
                    key={row.anio}
                    className={row.isLive ? 'bg-sky-50/40' : 'hover:bg-slate-50/80'}
                  >
                    <td className="px-5 py-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {row.anio}
                      {row.isLive && (
                        <span className="ml-1.5 font-sans text-xs font-normal text-sky-700">
                          (En curso)
                        </span>
                      )}
                    </td>
                    {BRANCHES.map((b) => {
                      const val = row[b];
                      const isPending2026 = row.isLive && !loadedBranches2026.includes(b);
                      return (
                        <td
                          key={b}
                          className={`px-4 py-3.5 text-right font-mono tabular-nums ${
                            isPending2026 ? 'text-slate-400' : difClass(val)
                          }`}
                        >
                          {isPending2026 ? 'Pend.' : formatSignedNum(val, 0)}
                        </td>
                      );
                    })}
                    <td className={`px-5 py-3.5 text-right font-mono font-bold tabular-nums ${difClass(row.Total)}`}>
                      {formatSignedNum(row.Total, 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Matrix 2: Diferencias Monetarias (Dif_$$) */}
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 bg-slate-50/60 px-6 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Consolidado Anual · Valorización Monetaria (Dif_$$)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Impacto económico neto 2023–2026 por sucursal · Negativo: faltante · Positivo (azul): sobrante
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Año</th>
                  {BRANCHES.map((b) => (
                    <th key={b} className="px-4 py-3 text-right font-semibold">
                      {b}
                    </th>
                  ))}
                  <th className="px-5 py-3 text-right font-semibold text-slate-900">Total $$</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {moneyRows.map((row) => (
                  <tr
                    key={row.anio}
                    className={row.isLive ? 'bg-sky-50/40' : 'hover:bg-slate-50/80'}
                  >
                    <td className="px-5 py-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {row.anio}
                      {row.isLive && (
                        <span className="ml-1.5 font-sans text-xs font-normal text-sky-700">
                          (En curso)
                        </span>
                      )}
                    </td>
                    {BRANCHES.map((b) => {
                      const val = row[b];
                      const isPending2026 = row.isLive && !loadedBranches2026.includes(b);
                      return (
                        <td
                          key={b}
                          className={`px-4 py-3.5 text-right font-mono tabular-nums whitespace-nowrap ${
                            isPending2026 ? 'text-slate-400' : difClass(val)
                          }`}
                        >
                          {isPending2026 ? 'Pend.' : formatMoney(val)}
                        </td>
                      );
                    })}
                    <td className={`px-5 py-3.5 text-right font-mono font-bold tabular-nums whitespace-nowrap ${difClass(row.Total)}`}>
                      {formatMoney(row.Total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Branch Trend Visual + OneDrive File Inventory */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-7">
          <h3 className="text-sm font-semibold text-slate-900">
            Tendencia de diferencias por sucursal (unidades)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Comparativa visual de magnitud relativa entre años 2023–2026
          </p>

          <div className="mt-5 space-y-5">
            {BRANCHES.map((branch) => (
              <div key={branch} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-800">{branch}</span>
                  {pendingBranches2026.includes(branch) && (
                    <span className="text-slate-400">Excel 2026 aún no subido</span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {rows.map((r) => {
                    const val = r[branch];
                    const widthPct = Math.min(100, (Math.abs(val) / maxAbsBranch) * 100);
                    const pending = r.isLive && !loadedBranches2026.includes(branch);
                    return (
                      <div key={r.anio} className="rounded border border-slate-100 bg-slate-50/70 p-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono text-slate-500">{r.anio}</span>
                          <span className={`font-mono font-medium tabular-nums ${pending ? 'text-slate-400' : difClass(val)}`}>
                            {pending ? '—' : formatSignedNum(val, 0)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
                          <div
                            className={`h-full ${
                              val < 0 ? 'bg-red-500' : val > 0 ? 'bg-blue-600' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${pending ? 0 : Math.max(val === 0 ? 0 : 4, widthPct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-5">
          <div className="border-b border-slate-200 bg-slate-50/60 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Archivos sincronizados en OneDrive
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Cualquier nuevo Excel 2026 (FB, ST, SM) se detecta automáticamente al sincronizar
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {files.map((f) => (
              <div key={f.name} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-mono font-medium text-slate-800">{f.name}</p>
                  <p className="mt-0.5 text-slate-500">
                    {f.kind === 'csv' ? `Histórico ${f.branchOrYear}` : `Excel 2026 · Sucursal ${f.branchOrYear}`}
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    {formatNum(f.rowCount)} filas
                  </p>
                </div>
                <div className="shrink-0 text-right text-slate-500">
                  <p className="font-mono">{formatBytes(f.size)}</p>
                  <p className="mt-0.5">{formatDateTimeLocal(f.lastModified)}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
