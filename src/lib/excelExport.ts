import writeXlsxFile, { type Row, type SheetData } from 'write-excel-file/browser';

export type ExcelColumnKind = 'code10' | 'text' | 'int' | 'decimal' | 'money';

export interface ExcelColumnDef {
  header: string;
  width?: number;
  kind?: ExcelColumnKind;
}

export function formatCode10(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^\d+$/.test(s) && s.length < 10) {
    return s.padStart(10, '0');
  }
  return s;
}

export async function downloadExcelFile(opts: {
  fileName: string;
  sheetName: string;
  columns: ExcelColumnDef[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
}): Promise<void> {
  const { fileName, sheetName, columns, rows } = opts;
  const safeSheetName = sheetName.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Datos';

  const headerRow: Row = columns.map((col) => ({
    value: col.header,
    type: String,
    fontWeight: 'bold',
    backgroundColor: '#f1f5f9',
    color: '#0f172a',
  }));

  const dataRows: Row[] = rows.map((rowValues) =>
    columns.map((col, idx) => {
      const raw = rowValues[idx];
      const kind = col.kind ?? 'text';

      if (kind === 'code10') {
        return {
          value: formatCode10(raw),
          type: String,
          format: '@',
        };
      }

      if (kind === 'int' || kind === 'decimal' || kind === 'money') {
        if (typeof raw === 'number' && Number.isFinite(raw)) {
          return {
            value: raw,
            type: Number,
            format:
              kind === 'money'
                ? '$#,##0.00'
                : kind === 'decimal'
                ? '#,##0.00'
                : '#,##0',
          };
        }
        return {
          value: raw === null || raw === undefined ? '' : String(raw),
          type: String,
        };
      }

      return {
        value: raw === null || raw === undefined ? '' : String(raw),
        type: String,
      };
    })
  );

  const sheetData: SheetData = [headerRow, ...dataRows];

  await writeXlsxFile(sheetData, {
    sheet: safeSheetName,
    columns: columns.map((c) => ({ width: c.width ?? Math.max(12, c.header.length + 4) })),
    stickyRowsCount: 1,
  }).toFile(fileName);
}
