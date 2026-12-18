import {
  patchBaseUnidadMedidaBatchInXlsx,
  patchBaseUnidadMedidaInXlsx,
  readSelectedSheetsFast,
  readSheetRawGridFast,
} from './xlsxFastReader.ts';
import {
  ALL_BRANCHES,
  BRANCH_META,
  BRANCHES,
  COUNTRY_CODES,
  COUNTRY_META,
  type AnnualMatrixRow,
  type AuthUser,
  type AvanceSummary,
  type BaseItem,
  type BootstrapPayload,
  type BranchCode,
  type BrandDiffRow,
  type ConteoLocationRow,
  type ControlMonitorPayload,
  type CountryCode,
  type EstatusIndicatorRow,
  type ExecutiveMetricsRow,
  type ExecutiveRotationRow,
  type ExecutiveSummaryPayload,
  type FileSyncInfo,
  type IndicatorsPayload,
  type InvLocationRow,
  type InventoryScheduleRow,
  type ItemDetailPayload,
  type ItemHistoryBranchRow,
  type ItemInvLocationRow,
  type NotInBaseItem,
  type ProductivityRow,
  type RepeatedConteoCodeGroup,
  type RepeatedConteoLocationGroup,
  type SearchPayload,
} from './types.ts';

const DEFAULT_ONEDRIVE_FOLDER_URL =
  'https://1drv.ms/f/c/a97927f4218d75aa/IgDabFcCT-_2SYJaq9FhqDWLAU372k3FOaT5lkCv-kfAKXE?e=M48Nyl';

const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const CACHE_TTL_MS = 5 * 60 * 1000;

interface OneDriveFileMeta {
  Name: string;
  Length: string | number;
  TimeLastModified: string;
  UniqueId: string;
  ETag?: string;
}

interface CatalogFallbackInfo {
  descripcion: string;
  tipo: string;
  precio: number | null;
  fuente: string;
}

interface ParsedCsvFileCache {
  modifiedKey: string;
  year: number;
  fileInfo: FileSyncInfo;
  annualByBranch: Record<string, number>;
  annualMoneyByBranch: Record<string, number>;
  historyByCode: Map<string, Map<string, number>>;
  catalogByCode: Map<string, CatalogFallbackInfo>;
}

interface ParsedXlsxFileCache {
  modifiedKey: string;
  meta: OneDriveFileMeta;
  branch: string;
  fileInfo: FileSyncInfo;
  baseRows: BaseItem[];
  conteoRows: ConteoLocationRow[];
  invRows: InvLocationRow[];
  todoByCode: Map<string, CatalogFallbackInfo>;
}

interface InventoryStore {
  syncedAt: string;
  syncTimestampMs: number;
  syncVersion: number;
  warnings: string[];
  files: FileSyncInfo[];
  baseItems: BaseItem[];
  allConteoRows: ConteoLocationRow[];
  allInvRows: InvLocationRow[];
  invCountedKeys: Set<string>;
  invByCode: Map<string, InvLocationRow[]>;
  locationsByCode: Map<string, ConteoLocationRow[]>;
  baseByCode: Map<string, BaseItem[]>;
  baseCodesByBranch: Map<string, Set<string>>;
  todoByBranchAndCode: Map<string, Map<string, CatalogFallbackInfo>>;
  csvCatalogSortedYears: Array<{ year: number; map: Map<string, CatalogFallbackInfo> }>;
  historyByCode: Map<string, Map<number, Map<string, number>>>;
  descriptionsByCode: Map<string, string>;
  annualSummary: AnnualMatrixRow[];
  annualMoneySummary: AnnualMatrixRow[];
  availableDates: string[];
  loadedBranches2026: string[];
  pendingBranches2026: string[];
  avanceByBranch: Record<string, AvanceSummary>;
  executiveSummary: ExecutiveSummaryPayload;
  filterOptions: BootstrapPayload['meta']['filterOptions'];
}

interface ScheduleCacheEntry {
  modifiedKey: string;
  rows: InventoryScheduleRow[];
}

interface GlobalEngineState {
  csvCache: Map<string, ParsedCsvFileCache>;
  xlsxCache: Map<string, ParsedXlsxFileCache>;
  scheduleCache: ScheduleCacheEntry | null;
  warnings: string[];
  store: InventoryStore | null;
  pendingSync: Promise<InventoryStore> | null;
  lastCheckedMs: number;
  writeLocks: Map<string, Promise<unknown>>;
}

const g = globalThis as typeof globalThis & { __invEngineState?: GlobalEngineState };
if (!g.__invEngineState) {
  g.__invEngineState = {
    csvCache: new Map(),
    xlsxCache: new Map(),
    scheduleCache: null,
    warnings: [],
    store: null,
    pendingSync: null,
    lastCheckedMs: 0,
    writeLocks: new Map(),
  };
}
const state = g.__invEngineState;

export function normalizeCode(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  return s.length < 10 ? s.padStart(10, '0') : s;
}

function parseNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const s = String(raw ?? '').trim();
  if (!s) return 0;
  const cleaned = s.replace(/[$\s,]/g, '');
  if (!cleaned || cleaned === '-') return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function formatDateTimeFromSerial(serial: number): { fecha: string; fechaHora: string } {
  const wholeDays = Math.floor(serial);
  const fracDay = serial - wholeDays;
  const dayDate = new Date((wholeDays - 25569) * 86400 * 1000);
  const fecha = dayDate.toISOString().slice(0, 10);
  const totalSeconds = Math.round(fracDay * 86400);
  const hrs = Math.floor(totalSeconds / 3600) % 24;
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const [y, m, d] = fecha.split('-');
  const ampm = hrs >= 12 ? 'PM' : 'AM';
  const h12 = hrs % 12 === 0 ? 12 : hrs % 12;
  const fechaHora = `${d}/${m}/${y}, ${h12}:${String(mins).padStart(2, '0')} ${ampm}`;
  return { fecha, fechaHora };
}

function parseExcelDateTime(raw: unknown): { fecha: string; fechaHora: string } {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 90000) {
    return formatDateTimeFromSerial(raw);
  }
  const s = String(raw ?? '').trim();
  if (!s) return { fecha: '', fechaHora: '' };
  if (/^\d+(\.\d+)?$/.test(s)) {
    const num = Number(s);
    if (num > 20000 && num < 90000) {
      return formatDateTimeFromSerial(num);
    }
  }
  const isoTimeM = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/.exec(s);
  if (isoTimeM) {
    const [, y, m, d, hh, mm] = isoTimeM;
    const fecha = `${y}-${m}-${d}`;
    if (hh !== undefined && mm !== undefined) {
      const hrs = Number.parseInt(hh, 10);
      const ampm = hrs >= 12 ? 'PM' : 'AM';
      const h12 = hrs % 12 === 0 ? 12 : hrs % 12;
      return { fecha, fechaHora: `${d}/${m}/${y}, ${h12}:${mm} ${ampm}` };
    }
    return { fecha, fechaHora: `${d}/${m}/${y}` };
  }
  const dmyM = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:[,\s]+(\d{1,2}):(\d{2})(?:\s*(AM|PM))?)?/i.exec(s);
  if (dmyM) {
    const yr = dmyM[3].length === 2 ? `20${dmyM[3]}` : dmyM[3];
    const fecha = `${yr}-${dmyM[2].padStart(2, '0')}-${dmyM[1].padStart(2, '0')}`;
    return { fecha, fechaHora: s };
  }
  return { fecha: s.slice(0, 10), fechaHora: s };
}

export function isResumenesExcel(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  return lower.endsWith('.xlsx') && /^resumen(es)?(?:[\s._-]|\d)/.test(lower);
}

export function isNonBranchUtilityExcel(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  if (!lower.endsWith('.xlsx')) return false;
  if (isResumenesExcel(lower)) return true;
  return lower === 'inv.xlsx';
}

export function inferBranchFromFilename(fileName: string): string {
  const upper = fileName.trim().toUpperCase();
  for (const b of ALL_BRANCHES) {
    if (
      upper.startsWith(`${b} `) ||
      upper.startsWith(`${b}_`) ||
      upper.startsWith(`${b}-`) ||
      upper === `${b}.XLSX` ||
      new RegExp(`\\b${b}\\b`).test(upper)
    ) {
      return b;
    }
  }
  return 'OTRA';
}

function isCanonicalBranchExcel(fileName: string): boolean {
  const base = fileName.trim().replace(/\.xlsx$/i, '');
  for (const b of ALL_BRANCHES) {
    if (new RegExp(`^${b}\\s+inv\\s*2026$`, 'i').test(base)) {
      return true;
    }
  }
  return false;
}

function isBackupOrCopyExcel(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (lower.startsWith('~$') || lower.startsWith('_temp') || lower.startsWith('temp_')) return true;
  return (
    /\b(copia|copy|backup|respaldo|conflict|conflicto)\b/.test(lower) ||
    lower.includes(' - copia') ||
    /-(desktop|laptop|pc|win)-[a-z0-9]{4,}/.test(lower) ||
    /\(\d+\)\.xlsx$/.test(lower)
  );
}

const FALLBACK_SCHEDULE_2026: ReadonlyArray<Omit<InventoryScheduleRow, 'loaded'>> = [
  { sucursalLabel: 'GT', branchCode: 'GT', country: 'GT', fechaInicio: '2026-11-20', fechaFin: '2026-11-22', estatus: 'Realizado' },
  { sucursalLabel: 'AV', branchCode: 'AV', country: 'ES', fechaInicio: '2026-11-23', fechaFin: '2026-11-28', estatus: 'Realizado' },
  { sucursalLabel: 'FB', branchCode: 'FB', country: 'ES', fechaInicio: '2026-12-04', fechaFin: '2026-12-06', estatus: 'Realizado' },
  { sucursalLabel: 'SM', branchCode: 'SM', country: 'ES', fechaInicio: '2026-12-18', fechaFin: '2026-12-20', estatus: '' },
  { sucursalLabel: 'HN Ext', branchCode: 'EX', country: 'HN', fechaInicio: '2026-12-18', fechaFin: '2026-12-20', estatus: '' },
  { sucursalLabel: 'ST', branchCode: 'ST', country: 'ES', fechaInicio: '2026-12-26', fechaFin: '2026-12-30', estatus: '' },
  { sucursalLabel: 'HN Central', branchCode: 'SP', country: 'HN', fechaInicio: '2026-12-26', fechaFin: '2026-12-30', estatus: '' },
  { sucursalLabel: 'HN TEG', branchCode: 'TE', country: 'HN', fechaInicio: '2027-01-04', fechaFin: '2027-01-06', estatus: '' },
];

function mapScheduleLabelToBranch(label: string): { branchCode: BranchCode | null; country: CountryCode | null } {
  const norm = label.trim().toUpperCase();
  if (norm === 'AV' || norm === 'FB' || norm === 'SM' || norm === 'ST') {
    return { branchCode: norm, country: 'ES' };
  }
  if (norm === 'GT' || norm.includes('GUATE')) {
    return { branchCode: 'GT', country: 'GT' };
  }
  if (norm === 'EX' || norm.includes('EXT')) {
    return { branchCode: 'EX', country: 'HN' };
  }
  if (norm === 'SP' || norm.includes('CENTRAL') || norm === 'SPS') {
    return { branchCode: 'SP', country: 'HN' };
  }
  if (norm === 'TE' || norm.includes('TEG') || norm.includes('TGU')) {
    return { branchCode: 'TE', country: 'HN' };
  }
  return { branchCode: null, country: null };
}

function parseScheduleFromResumenes(buf: Buffer): InventoryScheduleRow[] {
  const rows = readSheetRawGridFast(buf, 'Consolidado', 40, 15);
  const headerRow = rows.find((r) =>
    Object.values(r.cells).some((v) => String(v).trim().toUpperCase() === 'SUCURSAL') &&
    Object.values(r.cells).some((v) => String(v).trim().toUpperCase().includes('FECHA INICIO'))
  );
  if (!headerRow) return [];

  const findCol = (pred: (label: string) => boolean): string | null => {
    for (const [col, val] of Object.entries(headerRow.cells)) {
      if (pred(String(val).trim().toUpperCase())) return col;
    }
    return null;
  };
  const sucCol = findCol((v) => v === 'SUCURSAL');
  const iniCol = findCol((v) => v.includes('FECHA INICIO'));
  const finCol = findCol((v) => v.includes('FECHA FIN'));
  const estCol = findCol((v) => v.includes('ESTATUS'));
  if (!sucCol || !iniCol || !finCol) return [];

  const parsed: InventoryScheduleRow[] = [];
  for (const r of rows) {
    if (r.rowNum <= headerRow.rowNum) continue;
    if (r.rowNum > headerRow.rowNum + 20) break;
    const rawSuc = r.cells[sucCol];
    const sucLabel = String(rawSuc ?? '').trim();
    if (!sucLabel) continue;
    const iniRaw = r.cells[iniCol];
    const finRaw = r.cells[finCol];
    if (iniRaw === undefined && finRaw === undefined) continue;
    const estRaw = estCol ? String(r.cells[estCol] ?? '').trim() : '';
    const fechaInicio = parseExcelDateTime(iniRaw).fecha;
    const fechaFin = parseExcelDateTime(finRaw).fecha;
    const mapped = mapScheduleLabelToBranch(sucLabel);
    parsed.push({
      sucursalLabel: sucLabel,
      branchCode: mapped.branchCode,
      country: mapped.country,
      fechaInicio,
      fechaFin,
      estatus: estRaw,
      loaded: false,
    });
  }
  return parsed;
}

function parseSemicolonCsvLine(line: string): string[] {
  const fields: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ';' && !inQuotes) {
      fields.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function parseHistoricalCsv(meta: OneDriveFileMeta, buf: Buffer): ParsedCsvFileCache {
  const text = new TextDecoder('windows-1252').decode(buf);
  const lines = text.split(/\r?\n/);
  if (lines.length === 0) {
    throw new Error(`CSV vacío: ${meta.Name}`);
  }

  const headers = parseSemicolonCsvLine(lines[0]).map((h) => h.trim());
  const idxOf = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h.toLowerCase() === c.toLowerCase()));

  const codeIdx = idxOf(['Número de artículo', 'Numero de articulo']);
  const descIdx = idxOf(['Descripción del artículo', 'Descripcion del articulo']);
  const tipoIdx = idxOf(['Tipo']);
  const precioIdx = idxOf(['Precio']);
  const difIdx = idxOf(['Dif_fisico', 'Dif fisico']);
  const difMoneyIdx = idxOf(['Dif_$$', 'Dif $$']);
  const bodegaIdx = idxOf(['Bodega']);
  const yearIdx = idxOf(['Año', 'Ano']);

  const yearMatch = /(20\d{2})/.exec(meta.Name);
  let detectedYear = yearMatch ? Number.parseInt(yearMatch[1], 10) : 0;

  const annualByBranch: Record<string, number> = { AV: 0, FB: 0, SM: 0, ST: 0 };
  const annualMoneyByBranch: Record<string, number> = { AV: 0, FB: 0, SM: 0, ST: 0 };
  const historyByCode = new Map<string, Map<string, number>>();
  const catalogByCode = new Map<string, CatalogFallbackInfo>();
  let rowCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line || !line.trim()) continue;
    const cols = parseSemicolonCsvLine(line);
    const code = normalizeCode(codeIdx >= 0 ? cols[codeIdx] : '');
    if (!code) continue;

    rowCount++;
    const desc = (descIdx >= 0 ? cols[descIdx] : '').trim();
    const tipo = (tipoIdx >= 0 ? cols[tipoIdx] : '').trim();
    const rawPrecio = precioIdx >= 0 ? cols[precioIdx].trim() : '';
    const precio = rawPrecio !== '' ? parseNumber(rawPrecio) : null;

    if (!catalogByCode.has(code)) {
      catalogByCode.set(code, {
        descripcion: desc,
        tipo,
        precio,
        fuente: `Inv ${detectedYear || 'CSV'}`,
      });
    } else {
      const existing = catalogByCode.get(code)!;
      if (!existing.descripcion && desc) existing.descripcion = desc;
      if (!existing.tipo && tipo) existing.tipo = tipo;
      if (existing.precio === null && precio !== null) existing.precio = precio;
    }

    const bodega = (bodegaIdx >= 0 ? cols[bodegaIdx] : '').trim().toUpperCase();
    const dif = parseNumber(difIdx >= 0 ? cols[difIdx] : 0);
    const difMoney = parseNumber(difMoneyIdx >= 0 ? cols[difMoneyIdx] : 0);

    if (!detectedYear && yearIdx >= 0) {
      const y = Number.parseInt((cols[yearIdx] || '').trim(), 10);
      if (y >= 2000) detectedYear = y;
    }

    if (bodega) {
      annualByBranch[bodega] = (annualByBranch[bodega] ?? 0) + dif;
      annualMoneyByBranch[bodega] = (annualMoneyByBranch[bodega] ?? 0) + difMoney;
      let branchMap = historyByCode.get(code);
      if (!branchMap) {
        branchMap = new Map();
        historyByCode.set(code, branchMap);
      }
      branchMap.set(bodega, (branchMap.get(bodega) ?? 0) + dif);
    }
  }

  return {
    modifiedKey: `${meta.UniqueId}:${meta.TimeLastModified}`,
    year: detectedYear,
    fileInfo: {
      name: meta.Name,
      size: Number(meta.Length) || buf.length,
      lastModified: meta.TimeLastModified,
      kind: 'csv',
      branchOrYear: String(detectedYear || ''),
      rowCount,
    },
    annualByBranch,
    annualMoneyByBranch,
    historyByCode,
    catalogByCode,
  };
}

function getField(row: Record<string, string | number>, names: string[]): string | number {
  for (const name of names) {
    if (name in row) return row[name];
  }
  const lowerEntries = Object.entries(row);
  for (const name of names) {
    const target = name.toLowerCase();
    const found = lowerEntries.find(([k]) => k.trim().toLowerCase() === target);
    if (found) return found[1];
  }
  return '';
}

function parseExcel2026(meta: OneDriveFileMeta, buf: Buffer): ParsedXlsxFileCache {
  const fallbackBranch = inferBranchFromFilename(meta.Name);
  const sheets = readSelectedSheetsFast(buf, ['Base', 'Conteo', 'Reconteo', 'Todo'], {
    invSheetPrefix: `Inv${fallbackBranch}`,
  });

  const rawBase = sheets['Base'] ?? [];
  const rawConteo = sheets['Conteo'] ?? [];
  const rawReconteo = sheets['Reconteo'] ?? [];
  const rawTodo = sheets['Todo'] ?? [];
  const invSheetName = sheets.detectedInvSheetName;
  const rawInv = invSheetName ? (sheets[invSheetName] ?? []) : [];

  const branchCounts = new Map<string, number>();
  for (const r of rawBase) {
    const rawBodega = String(getField(r, ['Bodega'])).trim().toUpperCase();
    if (rawBodega) {
      branchCounts.set(rawBodega, (branchCounts.get(rawBodega) ?? 0) + 1);
    }
  }
  let primaryBranch = fallbackBranch;
  let topCount = -1;
  for (const [b, c] of branchCounts) {
    if (c > topCount) {
      topCount = c;
      primaryBranch = b;
    }
  }

  const todoMap = new Map<string, { marca: string; linea: string; precio: number; tipo: string }>();
  const todoByCode = new Map<string, CatalogFallbackInfo>();
  for (const t of rawTodo) {
    const code = normalizeCode(getField(t, ['Número de artículo', 'Numero de articulo']));
    if (!code) continue;
    const descripcion = String(
      getField(t, ['Descripción del artículo', 'Descripcion del artículo', 'Descripcion del articulo'])
    ).trim();
    const marca = String(getField(t, ['Marca'])).trim();
    const linea = String(getField(t, ['Linea de Producto', 'Línea de Producto', 'Linea'])).trim();
    const rawPrecio = getField(t, ['Costo del artículo', 'Costo del articulo', 'Precio']);
    const precio = rawPrecio !== '' ? parseNumber(rawPrecio) : 0;
    const tipo = String(getField(t, ['Tipo'])).trim();

    todoMap.set(code, { marca, linea, precio, tipo });
    todoByCode.set(code, {
      descripcion,
      tipo,
      precio: rawPrecio !== '' ? precio : null,
      fuente: `Hoja Todo (${primaryBranch})`,
    });
  }

  const conteoRows: ConteoLocationRow[] = [];
  const conteoCountsByCode = new Map<string, number>();
  const conteoSumByCode = new Map<string, number>();
  const reconteoSumByCode = new Map<string, number>();

  for (const r of rawConteo) {
    const codigo = normalizeCode(getField(r, ['Código de producto', 'Codigo de producto']));
    if (!codigo) continue;

    const cant = parseNumber(getField(r, ['Cant. Contada']));
    const dt = parseExcelDateTime(getField(r, ['Fecha conteo']));
    const row: ConteoLocationRow = {
      sucursal: primaryBranch,
      codigo,
      descripcion: String(getField(r, ['Descripción del producto', 'Descripcion del producto'])).trim(),
      contadoPor: String(getField(r, ['Contado Por'])).trim() || 'Sin asignar',
      ubicacion: String(getField(r, ['Ubicación', 'Ubicacion'])).trim() || '-',
      lote: String(getField(r, ['Lote #', 'Lote'])).trim(),
      serie: String(getField(r, ['# Serie', 'Serie'])).trim(),
      conteo: cant,
      fecha: dt.fecha,
      fechaHora: dt.fechaHora,
      bodegaWms: String(getField(r, ['Bodega'])).trim(),
      publicado: String(getField(r, ['Publicado'])).trim(),
      origen: 'Conteo',
    };
    conteoRows.push(row);
    conteoCountsByCode.set(codigo, (conteoCountsByCode.get(codigo) ?? 0) + 1);
    conteoSumByCode.set(codigo, (conteoSumByCode.get(codigo) ?? 0) + cant);
  }

  for (const r of rawReconteo) {
    const codigo = normalizeCode(getField(r, ['Código de producto', 'Codigo de producto']));
    if (!codigo) continue;

    const difVal = getField(r, ['Diferencia']);
    const cantVal = getField(r, ['Cant. Contada']);
    const amt = difVal !== '' ? parseNumber(difVal) : parseNumber(cantVal);
    const dt = parseExcelDateTime(getField(r, ['Fecha conteo']));
    const row: ConteoLocationRow = {
      sucursal: primaryBranch,
      codigo,
      descripcion: String(getField(r, ['Descripción del producto', 'Descripcion del producto'])).trim(),
      contadoPor: String(getField(r, ['Contado Por'])).trim() || 'Sin asignar',
      ubicacion: String(getField(r, ['Ubicación', 'Ubicacion'])).trim() || '-',
      lote: String(getField(r, ['Lote #', 'Lote'])).trim(),
      serie: String(getField(r, ['# Serie', 'Serie'])).trim(),
      conteo: amt,
      fecha: dt.fecha,
      fechaHora: dt.fechaHora,
      bodegaWms: String(getField(r, ['Bodega'])).trim(),
      publicado: String(getField(r, ['Publicado'])).trim(),
      origen: 'Reconteo',
    };
    conteoRows.push(row);
    conteoCountsByCode.set(codigo, (conteoCountsByCode.get(codigo) ?? 0) + 1);
    reconteoSumByCode.set(codigo, (reconteoSumByCode.get(codigo) ?? 0) + amt);
  }

  const baseRows: BaseItem[] = [];
  for (const r of rawBase) {
    const codigo = normalizeCode(getField(r, ['Número de artículo', 'Numero de articulo']));
    if (!codigo) continue;

    const rawBodega = String(getField(r, ['Bodega'])).trim().toUpperCase();
    const bodega = rawBodega || primaryBranch;
    const todo = todoMap.get(codigo);

    const anioRaw = parseNumber(getField(r, ['Año', 'Ano']));
    const anio = anioRaw >= 2020 ? Math.round(anioRaw) : 2026;

    const totalAlmacen = parseNumber(getField(r, ['Total de almacén', 'Total de almacen']));
    const rawFisico = getField(r, ['Físico', 'Fisico']);
    const computedFisico = (conteoSumByCode.get(codigo) ?? 0) + (reconteoSumByCode.get(codigo) ?? 0);
    const fisico = rawFisico !== '' ? parseNumber(rawFisico) : computedFisico;

    const rawPrecio = getField(r, ['Precio']);
    const precio = rawPrecio !== '' ? parseNumber(rawPrecio) : (todo?.precio ?? 0);

    const rawDifFisico = getField(r, ['Dif_fisico', 'Dif fisico']);
    const difFisico = rawDifFisico !== '' ? parseNumber(rawDifFisico) : fisico - totalAlmacen;

    const rawMontoInv = getField(r, ['$$_Inv']);
    const montoInv = rawMontoInv !== '' ? parseNumber(rawMontoInv) : totalAlmacen * precio;

    const rawMontoFisico = getField(r, ['$$_Fisico']);
    const montoFisico = rawMontoFisico !== '' ? parseNumber(rawMontoFisico) : fisico * precio;

    const rawDifMonto = getField(r, ['Dif_$$']);
    const difMonto = rawDifMonto !== '' ? parseNumber(rawDifMonto) : montoFisico - montoInv;

    const rawEstatus = String(getField(r, ['Estatus'])).trim();
    const estatus =
      rawEstatus ||
      (Math.abs(difMonto) < 0.0001 && Math.abs(difFisico) < 0.0001
        ? 'Cuadrado'
        : difMonto > 0 || (Math.abs(difMonto) < 0.0001 && difFisico > 0)
        ? 'Sobrante'
        : 'Faltante');

    const rawMarca = String(getField(r, ['Marca'])).trim();
    const rawTipo = String(getField(r, ['Tipo'])).trim();
    const rawLinea = String(getField(r, ['Linea', 'Línea'])).trim();
    const lines = conteoCountsByCode.get(codigo) ?? 0;

    baseRows.push({
      codigo,
      descripcion: String(
        getField(r, ['Descripción del artículo', 'Descripcion del artículo', 'Descripcion del articulo'])
      ).trim(),
      unidadMedida: String(getField(r, ['Unidad de medida'])).trim(),
      totalAlmacen,
      stock: String(getField(r, ['Stock'])).trim(),
      marca: rawMarca || todo?.marca || '',
      precio,
      fisico,
      difFisico,
      montoInv,
      montoFisico,
      difMonto,
      estatus,
      tipo: rawTipo || todo?.tipo || '',
      linea: rawLinea || todo?.linea || '',
      revision: String(getField(r, ['Revisión', 'Revision'])).trim(),
      bodega,
      anio,
      inConteo: lines > 0,
      conteoLines: lines,
    });
  }

  const invRows: InvLocationRow[] = [];
  for (const r of rawInv) {
    const ubicacion = String(getField(r, ['Ubicación', 'Ubicacion'])).trim();
    const codigo = normalizeCode(getField(r, ['Producto #', 'Código de producto', 'Producto']));
    if (!ubicacion || !codigo) continue;
    invRows.push({
      sucursal: primaryBranch,
      bodegaWms: String(getField(r, ['Bodega'])).trim(),
      zona: String(getField(r, ['Zona'])).trim(),
      ubicacion,
      codigo,
      descripcion: String(getField(r, ['Descripción', 'Descripcion', 'Descripción del producto'])).trim(),
      cantidad: parseNumber(getField(r, ['Cantidad'])),
    });
  }

  return {
    modifiedKey: `${meta.UniqueId}:${meta.TimeLastModified}`,
    meta,
    branch: primaryBranch,
    fileInfo: {
      name: meta.Name,
      size: Number(meta.Length) || buf.length,
      lastModified: meta.TimeLastModified,
      kind: 'xlsx',
      branchOrYear: primaryBranch,
      rowCount: baseRows.length,
    },
    baseRows,
    conteoRows,
    invRows,
    todoByCode,
  };
}

function getAllowedOneDriveFolderUrl(): string {
  const configured = (process.env.ONEDRIVE_FOLDER_URL || '').trim();
  const target = configured || DEFAULT_ONEDRIVE_FOLDER_URL;
  const parsed = new URL(target);
  if (parsed.protocol !== 'https:') {
    throw new Error('ONEDRIVE_FOLDER_URL debe usar HTTPS');
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== '1drv.ms' && host !== 'onedrive.live.com') {
    throw new Error('Host de OneDrive no permitido');
  }
  return target;
}

async function fetchOneDriveSession(): Promise<{
  baseApiUrl: string;
  spopath: string;
  cookieHeader: string;
}> {
  let url = getAllowedOneDriveFolderUrl();
  const cookies = new Map<string, string>();
  let spopath = '';

  for (let hop = 0; hop < 6; hop++) {
    const cookieHeader = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(url, {
      redirect: 'manual',
      cache: 'no-store',
      headers: {
        'User-Agent': BROWSER_UA,
        'Cache-Control': 'no-cache',
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      },
    });

    const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
    const setCookies = typeof getSetCookie === 'function' ? getSetCookie.call(res.headers) : [];
    for (const c of setCookies) {
      const [kv] = c.split(';');
      const eq = kv.indexOf('=');
      if (eq > 0) {
        cookies.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim());
      }
    }

    const loc = res.headers.get('location');
    if (!loc) break;
    const nextUrl = new URL(loc, url);
    if (!['1drv.ms', 'onedrive.live.com'].includes(nextUrl.hostname.toLowerCase())) {
      throw new Error('Redirección fuera de dominio OneDrive');
    }
    const sp = nextUrl.searchParams.get('spopath');
    if (sp) spopath = sp;
    url = nextUrl.toString();
  }

  const cookieHeader = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  if (!spopath || !cookieHeader) {
    throw new Error('No se pudo obtener cookie de sesión o spopath de OneDrive');
  }
  const personalRoot = spopath.split('/').slice(0, 3).join('/');
  return {
    baseApiUrl: `https://onedrive.live.com${personalRoot}`,
    spopath,
    cookieHeader,
  };
}

function buildStore(): InventoryStore {
  const files: FileSyncInfo[] = [];
  const baseItems: BaseItem[] = [];
  const allConteoRows: ConteoLocationRow[] = [];
  const allInvRows: InvLocationRow[] = [];
  const invCountedKeys = new Set<string>();
  const invByCode = new Map<string, InvLocationRow[]>();
  const locationsByCode = new Map<string, ConteoLocationRow[]>();
  const baseByCode = new Map<string, BaseItem[]>();
  const baseCodesByBranch = new Map<string, Set<string>>();
  const todoByBranchAndCode = new Map<string, Map<string, CatalogFallbackInfo>>();
  const csvCatalogSortedYears: Array<{ year: number; map: Map<string, CatalogFallbackInfo> }> = [];
  const historyByCode = new Map<string, Map<number, Map<string, number>>>();
  const descriptionsByCode = new Map<string, string>();

  const annualMap = new Map<number, { AV: number; FB: number; SM: number; ST: number; isLive?: boolean }>();
  const annualMoneyMap = new Map<number, { AV: number; FB: number; SM: number; ST: number; isLive?: boolean }>();
  for (const yr of [2023, 2024, 2025]) {
    annualMap.set(yr, { AV: 0, FB: 0, SM: 0, ST: 0 });
    annualMoneyMap.set(yr, { AV: 0, FB: 0, SM: 0, ST: 0 });
  }
  annualMap.set(2026, { AV: 0, FB: 0, SM: 0, ST: 0, isLive: true });
  annualMoneyMap.set(2026, { AV: 0, FB: 0, SM: 0, ST: 0, isLive: true });

  for (const csv of state.csvCache.values()) {
    files.push(csv.fileInfo);
    if (csv.year) {
      csvCatalogSortedYears.push({ year: csv.year, map: csv.catalogByCode });
      const target = annualMap.get(csv.year) ?? { AV: 0, FB: 0, SM: 0, ST: 0 };
      const targetMoney = annualMoneyMap.get(csv.year) ?? { AV: 0, FB: 0, SM: 0, ST: 0 };
      for (const b of BRANCHES) {
        target[b] += csv.annualByBranch[b] ?? 0;
        targetMoney[b] += csv.annualMoneyByBranch[b] ?? 0;
      }
      annualMap.set(csv.year, target);
      annualMoneyMap.set(csv.year, targetMoney);

      for (const [code, branchMap] of csv.historyByCode) {
        let yrMap = historyByCode.get(code);
        if (!yrMap) {
          yrMap = new Map();
          historyByCode.set(code, yrMap);
        }
        let bAcc = yrMap.get(csv.year);
        if (!bAcc) {
          bAcc = new Map();
          yrMap.set(csv.year, bAcc);
        }
        for (const [b, val] of branchMap) {
          bAcc.set(b, (bAcc.get(b) ?? 0) + val);
        }
      }
    }
    for (const [code, cat] of csv.catalogByCode) {
      if (cat.descripcion && !descriptionsByCode.has(code)) {
        descriptionsByCode.set(code, cat.descripcion);
      }
    }
  }
  csvCatalogSortedYears.sort((a, b) => b.year - a.year);

  const loadedBranchesSet = new Set<string>();
  const dateSet = new Set<string>();
  const marcasSet = new Set<string>();
  const tiposSet = new Set<string>();
  const lineasSet = new Set<string>();
  const estatusSet = new Set<string>();
  const bodegasSet = new Set<string>();
  const umSet = new Set<string>();

  const latestXlsxByBranch = new Map<string, ParsedXlsxFileCache>();
  for (const xl of state.xlsxCache.values()) {
    const prev = latestXlsxByBranch.get(xl.branch);
    if (!prev) {
      latestXlsxByBranch.set(xl.branch, xl);
      continue;
    }
    const xlCanon = isCanonicalBranchExcel(xl.meta.Name);
    const prevCanon = isCanonicalBranchExcel(prev.meta.Name);
    if (xlCanon && !prevCanon) {
      latestXlsxByBranch.set(xl.branch, xl);
    } else if (xlCanon === prevCanon && xl.fileInfo.lastModified > prev.fileInfo.lastModified) {
      latestXlsxByBranch.set(xl.branch, xl);
    }
  }

  for (const xl of latestXlsxByBranch.values()) {
    files.push(xl.fileInfo);
    todoByBranchAndCode.set(xl.branch, xl.todoByCode);

    const branchCodes = new Set<string>();
    baseCodesByBranch.set(xl.branch, branchCodes);

    for (const item of xl.baseRows) {
      baseItems.push(item);
      branchCodes.add(item.codigo);
      loadedBranchesSet.add(item.bodega);
      bodegasSet.add(item.bodega);
      if (item.marca) marcasSet.add(item.marca);
      if (item.tipo) tiposSet.add(item.tipo);
      if (item.linea) lineasSet.add(item.linea);
      if (item.estatus) estatusSet.add(item.estatus);
      if (item.unidadMedida) umSet.add(item.unidadMedida);
      if (item.descripcion) descriptionsByCode.set(item.codigo, item.descripcion);

      let list = baseByCode.get(item.codigo);
      if (!list) {
        list = [];
        baseByCode.set(item.codigo, list);
      }
      list.push(item);

      const y2026 = annualMap.get(2026)!;
      const y2026Money = annualMoneyMap.get(2026)!;
      if (item.bodega === 'AV' || item.bodega === 'FB' || item.bodega === 'SM' || item.bodega === 'ST') {
        y2026[item.bodega] += item.difFisico;
        y2026Money[item.bodega] += item.difMonto;
      }

      let yrMap = historyByCode.get(item.codigo);
      if (!yrMap) {
        yrMap = new Map();
        historyByCode.set(item.codigo, yrMap);
      }
      let bAcc = yrMap.get(2026);
      if (!bAcc) {
        bAcc = new Map();
        yrMap.set(2026, bAcc);
      }
      bAcc.set(item.bodega, (bAcc.get(item.bodega) ?? 0) + item.difFisico);
    }

    for (const loc of xl.conteoRows) {
      allConteoRows.push(loc);
      if (loc.fecha) dateSet.add(loc.fecha);
      invCountedKeys.add(`${loc.sucursal}||${loc.ubicacion.toUpperCase()}||${loc.codigo}`);
      let locs = locationsByCode.get(loc.codigo);
      if (!locs) {
        locs = [];
        locationsByCode.set(loc.codigo, locs);
      }
      locs.push(loc);
      if (loc.descripcion && !descriptionsByCode.has(loc.codigo)) {
        descriptionsByCode.set(loc.codigo, loc.descripcion);
      }
    }

    for (const inv of xl.invRows) {
      allInvRows.push(inv);
      let invList = invByCode.get(inv.codigo);
      if (!invList) {
        invList = [];
        invByCode.set(inv.codigo, invList);
      }
      invList.push(inv);
      if (inv.descripcion && !descriptionsByCode.has(inv.codigo)) {
        descriptionsByCode.set(inv.codigo, inv.descripcion);
      }
    }
  }

  const toMatrixRows = (
    m: Map<number, { AV: number; FB: number; SM: number; ST: number; isLive?: boolean }>
  ): AnnualMatrixRow[] =>
    [...m.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([anio, v]) => ({
        anio,
        AV: v.AV,
        FB: v.FB,
        SM: v.SM,
        ST: v.ST,
        Total: v.AV + v.FB + v.SM + v.ST,
        isLive: v.isLive,
      }));

  const annualSummary = toMatrixRows(annualMap);
  const annualMoneySummary = toMatrixRows(annualMoneyMap);

  const loadedBranches2026 = [...loadedBranchesSet].sort();
  const pendingBranches2026 = ALL_BRANCHES.filter((b) => !loadedBranchesSet.has(b));

  const avanceByBranch: Record<string, AvanceSummary> = {
    ALL: computeAvance(baseItems),
  };
  for (const b of loadedBranches2026) {
    avanceByBranch[b] = computeAvance(baseItems.filter((x) => x.bodega === b));
  }

  const executiveSummary = computeExecutiveSummary(baseItems, loadedBranchesSet);

  files.sort((a, b) => a.name.localeCompare(b.name));

  return {
    syncedAt: new Date().toISOString(),
    syncTimestampMs: Date.now(),
    syncVersion: (state.store?.syncVersion ?? 0) + 1,
    warnings: [...state.warnings],
    files,
    baseItems,
    allConteoRows,
    allInvRows,
    invCountedKeys,
    invByCode,
    locationsByCode,
    baseByCode,
    baseCodesByBranch,
    todoByBranchAndCode,
    csvCatalogSortedYears,
    historyByCode,
    descriptionsByCode,
    annualSummary,
    annualMoneySummary,
    availableDates: [...dateSet].sort((a, b) => b.localeCompare(a)),
    loadedBranches2026,
    pendingBranches2026,
    avanceByBranch,
    executiveSummary,
    filterOptions: {
      marcas: [...marcasSet].sort(),
      tipos: [...tiposSet].sort(),
      lineas: [...lineasSet].sort(),
      estatus: [...estatusSet].sort(),
      bodegas: [...bodegasSet].sort(),
      unidadesMedida: [...umSet].sort((a, b) => a.localeCompare(b, 'es')),
    },
  };
}

function buildExecutiveMetricsRow(
  key: string,
  label: string,
  items: BaseItem[],
  loaded: boolean,
  country?: CountryCode
): ExecutiveMetricsRow {
  let inConteo = 0;
  let cuadrados = 0;
  let faltante = 0;
  let sobrante = 0;
  let invTotal = 0;
  let fisicoTotal = 0;

  for (const item of items) {
    if (item.inConteo) inConteo++;
    if (item.estatus === 'Cuadrado') cuadrados++;
    if (item.difMonto < 0) faltante += item.difMonto;
    else if (item.difMonto > 0) sobrante += item.difMonto;
    invTotal += item.montoInv;
    fisicoTotal += item.montoFisico;
  }

  const neto = sobrante + faltante;
  const totalItems = items.length;
  const hasInv = loaded && totalItems > 0 && Math.abs(invTotal) > 0.0001;

  return {
    key,
    label,
    country,
    loaded,
    totalItems,
    inConteo,
    cuadrados,
    faltante,
    sobrante,
    neto,
    invTotal,
    fisicoTotal,
    // Match Resumenes2026.xlsx Consolidado formulas:
    // % = (Inv Total + Neto) / Inv Total
    // ERI $$$ = 1 - (Sobrante - Faltante) / Inv Total
    // ERI ITEMS = Cuadrados / Total Items
    pctExactitud: hasInv ? ((invTotal + neto) / invTotal) * 100 : null,
    eriMoney: hasInv ? (1 - (sobrante - faltante) / invTotal) * 100 : null,
    eriItems: loaded && totalItems > 0 ? (cuadrados / totalItems) * 100 : null,
  };
}

function buildRotationRows(items: BaseItem[]): ExecutiveRotationRow[] {
  const map = new Map<
    string,
    { codigos: number; cuadrados: number; faltante: number; sobrante: number; invTotal: number; fisicoTotal: number }
  >();
  for (const item of items) {
    const tipo = (item.tipo || 'Sin Tipo').trim().toUpperCase();
    let bucket = map.get(tipo);
    if (!bucket) {
      bucket = { codigos: 0, cuadrados: 0, faltante: 0, sobrante: 0, invTotal: 0, fisicoTotal: 0 };
      map.set(tipo, bucket);
    }
    bucket.codigos++;
    if (item.estatus === 'Cuadrado') bucket.cuadrados++;
    if (item.difMonto < 0) bucket.faltante += item.difMonto;
    else if (item.difMonto > 0) bucket.sobrante += item.difMonto;
    bucket.invTotal += item.montoInv;
    bucket.fisicoTotal += item.montoFisico;
  }

  const sortOrder = (t: string): number => {
    const numM = /TIPO\s*(\d+)/i.exec(t);
    if (numM) return Number.parseInt(numM[1], 10);
    if (t.includes('TIPO L')) return 50;
    if (t === 'SIN TIPO') return 99;
    return 60;
  };

  return [...map.entries()]
    .sort((a, b) => sortOrder(a[0]) - sortOrder(b[0]) || a[0].localeCompare(b[0], 'es'))
    .map(([tipo, v]) => {
      const neto = v.sobrante + v.faltante;
      const hasInv = Math.abs(v.invTotal) > 0.0001;
      return {
        tipo,
        codigos: v.codigos,
        cuadrados: v.cuadrados,
        faltante: v.faltante,
        sobrante: v.sobrante,
        neto,
        invTotal: v.invTotal,
        fisicoTotal: v.fisicoTotal,
        eriMoney: hasInv ? (1 - (v.sobrante - v.faltante) / v.invTotal) * 100 : null,
        eriItems: v.codigos > 0 ? (v.cuadrados / v.codigos) * 100 : null,
      };
    });
}

function computeExecutiveSummary(
  baseItems: BaseItem[],
  loadedBranchesSet: Set<string>
): ExecutiveSummaryPayload {
  const byBranch = {} as Record<BranchCode, ExecutiveMetricsRow>;
  const itemsByBranch = new Map<BranchCode, BaseItem[]>();

  for (const b of ALL_BRANCHES) {
    const branchItems = baseItems.filter((item) => item.bodega === b);
    itemsByBranch.set(b, branchItems);
    byBranch[b] = buildExecutiveMetricsRow(
      b,
      BRANCH_META[b].label,
      branchItems,
      loadedBranchesSet.has(b),
      BRANCH_META[b].country
    );
  }

  const countryTotals = {} as Record<CountryCode, ExecutiveMetricsRow>;
  const byCountry: ExecutiveMetricsRow[] = [];
  const rotationByScope: Record<string, ExecutiveRotationRow[]> = {
    ALL: buildRotationRows(baseItems),
  };

  for (const c of COUNTRY_CODES) {
    const cBranches = COUNTRY_META[c].displayBranches;
    const cItems = cBranches.flatMap((b) => itemsByBranch.get(b) ?? []);
    const anyLoaded = cBranches.some((b) => loadedBranchesSet.has(b));
    const row = buildExecutiveMetricsRow(c, COUNTRY_META[c].name, cItems, anyLoaded, c);
    countryTotals[c] = row;
    byCountry.push(row);
    rotationByScope[`COUNTRY:${c}`] = buildRotationRows(cItems);
  }

  for (const b of ALL_BRANCHES) {
    if (loadedBranchesSet.has(b)) {
      rotationByScope[b] = buildRotationRows(itemsByBranch.get(b) ?? []);
    }
  }

  const total = buildExecutiveMetricsRow(
    'TOTAL',
    'Total Regional',
    baseItems,
    loadedBranchesSet.size > 0
  );

  const hasLiveSchedule = Boolean(state.scheduleCache && state.scheduleCache.rows.length > 0);
  const rawSchedule = hasLiveSchedule
    ? state.scheduleCache!.rows
    : FALLBACK_SCHEDULE_2026.map((r) => ({ ...r, loaded: false }));

  const schedule: InventoryScheduleRow[] = rawSchedule.map((row) => ({
    ...row,
    loaded: row.branchCode ? loadedBranchesSet.has(row.branchCode) : false,
  }));

  return {
    byCountry,
    total,
    byBranch,
    countryTotals,
    rotationByScope,
    schedule,
    scheduleSource: hasLiveSchedule ? 'onedrive' : 'fallback',
  };
}

function computeAvance(items: BaseItem[]): AvanceSummary {
  const totalBase = items.length;
  let inConteo = 0;
  let notInConteo = 0;
  let fisicoZeroTotal = 0;
  let fisicoZeroInConteo = 0;
  let fisicoZeroNotInConteo = 0;
  let fisicoPositive = 0;

  for (const item of items) {
    if (item.inConteo) inConteo++;
    else notInConteo++;

    if (item.fisico === 0) {
      fisicoZeroTotal++;
      if (item.inConteo) fisicoZeroInConteo++;
      else fisicoZeroNotInConteo++;
    } else if (item.fisico > 0) {
      fisicoPositive++;
    }
  }

  return {
    totalBase,
    inConteo,
    notInConteo,
    pctAvance: totalBase > 0 ? (inConteo / totalBase) * 100 : 0,
    fisicoZeroTotal,
    fisicoZeroInConteo,
    fisicoZeroNotInConteo,
    fisicoPositive,
  };
}

async function performSync(forceRefresh: boolean): Promise<InventoryStore> {
  const now = Date.now();
  if (state.store && !forceRefresh && now - state.lastCheckedMs < CACHE_TTL_MS) {
    return state.store;
  }

  if (state.pendingSync) {
    return state.pendingSync;
  }

  state.pendingSync = (async () => {
    try {
      let filesJson: { d?: { results?: OneDriveFileMeta[] } };
      let session = await fetchOneDriveSession();
      let baseApiUrl = session.baseApiUrl;
      let spopath = session.spopath;
      let cookieHeader = session.cookieHeader;

      const fetchFileList = async () => {
        const res = await fetch(
          `${baseApiUrl}/_api/web/GetFolderByServerRelativePath(decodedurl='${encodeURIComponent(spopath)}')/Files`,
          {
            cache: 'no-store',
            headers: {
              Accept: 'application/json;odata=verbose',
              'Cache-Control': 'no-cache',
              Cookie: cookieHeader,
              'User-Agent': BROWSER_UA,
            },
          }
        );
        if (!res.ok) {
          throw new Error(`OneDrive respondió HTTP ${res.status}`);
        }
        const rawText = await res.text();
        const trimmed = rawText.trimStart();
        if (!trimmed.startsWith('{')) {
          throw new Error('ONEDRIVE_NON_JSON');
        }
        return JSON.parse(rawText) as { d?: { results?: OneDriveFileMeta[] } };
      };

      try {
        filesJson = await fetchFileList();
      } catch (err) {
        if (err instanceof Error && err.message === 'ONEDRIVE_NON_JSON') {
          session = await fetchOneDriveSession();
          baseApiUrl = session.baseApiUrl;
          spopath = session.spopath;
          cookieHeader = session.cookieHeader;
          try {
            filesJson = await fetchFileList();
          } catch {
            throw new Error(
              'OneDrive devolvió una respuesta temporal en lugar de datos. Intenta sincronizar nuevamente en unos segundos.'
            );
          }
        } else {
          throw err;
        }
      }
      const remoteFiles = filesJson.d?.results ?? [];

      const activeCsvNames = new Set<string>();
      const activeXlsxNames = new Set<string>();
      const downloadTasks: Array<Promise<void>> = [];
      const syncWarnings: string[] = [];
      const failedBranches = new Set<string>();
      const backupCandidates: OneDriveFileMeta[] = [];
      let anyChanged = !state.store;

      for (const f of remoteFiles) {
        const lower = f.Name.toLowerCase();
        const modKey = `${f.UniqueId}:${f.TimeLastModified}:${f.Length}:${f.ETag ?? ''}`;

        if (lower.endsWith('.csv')) {
          activeCsvNames.add(f.Name);
          const existing = state.csvCache.get(f.Name);
          if (!existing || existing.modifiedKey !== modKey) {
            anyChanged = true;
            downloadTasks.push(
              (async () => {
                const dl = await fetch(`${baseApiUrl}/_api/web/GetFileById('${f.UniqueId}')/$value`, {
                  cache: 'no-store',
                  headers: { Cookie: cookieHeader, 'Cache-Control': 'no-cache', 'User-Agent': BROWSER_UA },
                });
                if (!dl.ok) throw new Error(`Error descargando ${f.Name}: HTTP ${dl.status}`);
                const buf = Buffer.from(await dl.arrayBuffer());
                state.csvCache.set(f.Name, parseHistoricalCsv(f, buf));
              })()
            );
          }
        } else if (lower.endsWith('.xlsx')) {
          if (lower.startsWith('~$') || lower.startsWith('_temp') || lower.startsWith('temp_')) {
            continue;
          }
          if (isResumenesExcel(f.Name)) {
            const existingSched = state.scheduleCache;
            if (!existingSched || existingSched.modifiedKey !== modKey) {
              anyChanged = true;
              downloadTasks.push(
                (async () => {
                  try {
                    const dl = await fetch(`${baseApiUrl}/_api/web/GetFileById('${f.UniqueId}')/$value`, {
                      cache: 'no-store',
                      headers: { Cookie: cookieHeader, 'Cache-Control': 'no-cache', 'User-Agent': BROWSER_UA },
                    });
                    if (!dl.ok) return;
                    const buf = Buffer.from(await dl.arrayBuffer());
                    const rows = parseScheduleFromResumenes(buf);
                    if (rows.length > 0) {
                      state.scheduleCache = { modifiedKey: modKey, rows };
                    }
                  } catch {
                    // Ignore schedule read error and keep fallback
                  }
                })()
              );
            }
            continue;
          }
          if (isNonBranchUtilityExcel(f.Name)) {
            continue;
          }
          if (isBackupOrCopyExcel(f.Name)) {
            backupCandidates.push(f);
            continue;
          }
          activeXlsxNames.add(f.Name);
          const existing = state.xlsxCache.get(f.Name);
          if (!existing || existing.modifiedKey !== modKey) {
            anyChanged = true;
            downloadTasks.push(
              (async () => {
                try {
                  const dl = await fetch(`${baseApiUrl}/_api/web/GetFileById('${f.UniqueId}')/$value`, {
                    cache: 'no-store',
                    headers: { Cookie: cookieHeader, 'Cache-Control': 'no-cache', 'User-Agent': BROWSER_UA },
                  });
                  if (!dl.ok) throw new Error(`HTTP ${dl.status}`);
                  const buf = Buffer.from(await dl.arrayBuffer());
                  const parsed = parseExcel2026(f, buf);
                  if (parsed.baseRows.length === 0 && parsed.conteoRows.length === 0) {
                    syncWarnings.push(`El archivo ${f.Name} no contiene hojas Base/Conteo.`);
                    return;
                  }
                  state.xlsxCache.set(f.Name, parsed);
                } catch (err) {
                  const msg = err instanceof Error ? err.message : 'Error leyendo Excel';
                  const branchGuess = inferBranchFromFilename(f.Name);
                  failedBranches.add(branchGuess);
                  if (existing) {
                    syncWarnings.push(
                      `El archivo ${f.Name} está incompleto o bloqueado en OneDrive (${msg}); se muestra la última versión válida en caché.`
                    );
                  } else {
                    syncWarnings.push(`No se pudo leer ${f.Name} (${msg}).`);
                  }
                }
              })()
            );
          }
        }
      }

      if (downloadTasks.length > 0) {
        await Promise.all(downloadTasks);
      }

      if (failedBranches.size > 0 && backupCandidates.length > 0) {
        const loadedBranches = new Set<string>();
        for (const xl of state.xlsxCache.values()) {
          loadedBranches.add(xl.branch);
        }
        for (const bFile of backupCandidates) {
          const bBranch = inferBranchFromFilename(bFile.Name);
          if (failedBranches.has(bBranch) && !loadedBranches.has(bBranch)) {
            try {
              activeXlsxNames.add(bFile.Name);
              const dl = await fetch(`${baseApiUrl}/_api/web/GetFileById('${bFile.UniqueId}')/$value`, {
                cache: 'no-store',
                headers: { Cookie: cookieHeader, 'Cache-Control': 'no-cache', 'User-Agent': BROWSER_UA },
              });
              if (dl.ok) {
                const buf = Buffer.from(await dl.arrayBuffer());
                const parsed = parseExcel2026(bFile, buf);
                if (parsed.baseRows.length > 0) {
                  state.xlsxCache.set(bFile.Name, parsed);
                  loadedBranches.add(parsed.branch);
                  syncWarnings.push(
                    `Se cargó respaldo temporal ${bFile.Name} porque el archivo principal presentó error de lectura.`
                  );
                }
              }
            } catch {
              // Ignore failed fallback
            }
          }
        }
      }

      for (const name of [...state.csvCache.keys()]) {
        if (!activeCsvNames.has(name)) {
          state.csvCache.delete(name);
          anyChanged = true;
        }
      }
      for (const name of [...state.xlsxCache.keys()]) {
        if (!activeXlsxNames.has(name)) {
          state.xlsxCache.delete(name);
          anyChanged = true;
        }
      }

      state.warnings = syncWarnings;
      state.lastCheckedMs = Date.now();
      if (anyChanged || !state.store || syncWarnings.length > 0) {
        state.store = buildStore();
      } else if (forceRefresh && state.store) {
        state.store = {
          ...state.store,
          syncedAt: new Date().toISOString(),
          syncTimestampMs: Date.now(),
          syncVersion: state.store.syncVersion + 1,
        };
      }
      return state.store;
    } finally {
      state.pendingSync = null;
    }
  })();

  return state.pendingSync;
}

export async function getBootstrapData(
  forceRefresh = false,
  user?: AuthUser
): Promise<BootstrapPayload> {
  const store = await performSync(forceRefresh);

  if (user?.role === 'guest' && user.branch) {
    const branch = user.branch;
    const scopedBase: BaseItem[] = [];
    const marcas = new Set<string>();
    const tipos = new Set<string>();
    const lineas = new Set<string>();
    const estatus = new Set<string>();
    const unidadesMedida = new Set<string>();

    for (const item of store.baseItems) {
      if (item.bodega !== branch) continue;
      if (item.marca) marcas.add(item.marca);
      if (item.tipo) tipos.add(item.tipo);
      if (item.linea) lineas.add(item.linea);
      if (item.estatus) estatus.add(item.estatus);
      if (item.unidadMedida) unidadesMedida.add(item.unidadMedida);

      scopedBase.push({
        ...item,
        precio: 0,
        montoInv: 0,
        montoFisico: 0,
        difMonto: 0,
      });
    }

    const scopedFiles = store.files.filter(
      (f) => f.kind === 'xlsx' && f.branchOrYear === branch
    );
    const loaded = store.loadedBranches2026.includes(branch) ? [branch] : [];

    return {
      meta: {
        syncedAt: store.syncedAt,
        syncVersion: store.syncVersion,
        loadedBranches2026: loaded,
        pendingBranches2026: [],
        warnings: store.warnings,
        files: scopedFiles,
        availableDates: [],
        filterOptions: {
          marcas: [...marcas].sort(),
          tipos: [...tipos].sort(),
          lineas: [...lineas].sort(),
          estatus: [...estatus].sort(),
          bodegas: loaded,
          unidadesMedida: [...unidadesMedida].sort((a, b) => a.localeCompare(b, 'es')),
        },
      },
      annualSummary: [],
      annualMoneySummary: [],
      avanceByBranch: store.avanceByBranch[branch]
        ? { [branch]: store.avanceByBranch[branch] }
        : {},
      base: scopedBase,
    };
  }

  return {
    meta: {
      syncedAt: store.syncedAt,
      syncVersion: store.syncVersion,
      loadedBranches2026: store.loadedBranches2026,
      pendingBranches2026: store.pendingBranches2026,
      warnings: store.warnings,
      files: store.files,
      availableDates: store.availableDates,
      filterOptions: store.filterOptions,
    },
    annualSummary: store.annualSummary,
    annualMoneySummary: store.annualMoneySummary,
    avanceByBranch: store.avanceByBranch,
    executiveSummary: store.executiveSummary,
    base: store.baseItems,
  };
}

export async function getItemDetail(
  rawCode: string,
  bodega = 'ALL',
  user?: AuthUser,
  forceRefresh = false
): Promise<ItemDetailPayload> {
  const store = await performSync(forceRefresh);
  const codigo = normalizeCode(rawCode);
  const isGuest = user?.role === 'guest' && Boolean(user.branch);
  const bodegaNorm = isGuest && user?.branch ? user.branch : bodega.trim().toUpperCase() || 'ALL';

  const rawBaseRecords = (store.baseByCode.get(codigo) ?? []).filter((b) =>
    bodegaNorm === 'ALL' ? true : b.bodega === bodegaNorm
  );
  const baseRecords = isGuest
    ? rawBaseRecords.map((b) => ({
        ...b,
        precio: 0,
        montoInv: 0,
        montoFisico: 0,
        difMonto: 0,
      }))
    : rawBaseRecords;

  const allLocs = store.locationsByCode.get(codigo) ?? [];
  const locations = allLocs.filter((loc) =>
    bodegaNorm === 'ALL' ? true : loc.sucursal === bodegaNorm
  );

  const totalConteoUnits = locations.reduce((acc, row) => acc + row.conteo, 0);

  const allInvLocs = store.invByCode.get(codigo) ?? [];
  const invLocations: ItemInvLocationRow[] = allInvLocs
    .filter((inv) => (bodegaNorm === 'ALL' ? true : inv.sucursal === bodegaNorm))
    .map((inv) => ({
      ...inv,
      counted: store.invCountedKeys.has(
        `${inv.sucursal}||${inv.ubicacion.toUpperCase()}||${inv.codigo}`
      ),
    }))
    .sort(
      (a, b) =>
        b.cantidad - a.cantidad ||
        a.sucursal.localeCompare(b.sucursal) ||
        a.ubicacion.localeCompare(b.ubicacion)
    );
  const totalInvUnits = invLocations.reduce((acc, row) => acc + row.cantidad, 0);

  const descripcion =
    baseRecords[0]?.descripcion ||
    locations[0]?.descripcion ||
    invLocations[0]?.descripcion ||
    store.descriptionsByCode.get(codigo) ||
    'Sin descripción';

  if (isGuest) {
    return {
      codigo,
      descripcion,
      bodegaFilter: bodegaNorm,
      baseRecords,
      locations,
      totalConteoUnits,
      invLocations,
      totalInvUnits,
      historyByBranch: [],
      historyTotals: {
        sucursal: 'Total',
        y2023: null,
        y2024: null,
        y2025: null,
        y2026: null,
        total: 0,
      },
    };
  }

  const yrMap = store.historyByCode.get(codigo);
  const historyByBranch: ItemHistoryBranchRow[] = BRANCHES.map((suc) => {
    const v2023 = yrMap?.get(2023)?.get(suc);
    const v2024 = yrMap?.get(2024)?.get(suc);
    const v2025 = yrMap?.get(2025)?.get(suc);
    const v2026 = yrMap?.get(2026)?.get(suc);
    const total = (v2023 ?? 0) + (v2024 ?? 0) + (v2025 ?? 0) + (v2026 ?? 0);
    return {
      sucursal: suc,
      y2023: v2023 !== undefined ? v2023 : null,
      y2024: v2024 !== undefined ? v2024 : null,
      y2025: v2025 !== undefined ? v2025 : null,
      y2026: v2026 !== undefined ? v2026 : null,
      total,
    };
  });

  const sumCol = (getter: (r: ItemHistoryBranchRow) => number | null): number | null => {
    let any = false;
    let sum = 0;
    for (const r of historyByBranch) {
      const val = getter(r);
      if (val !== null) {
        any = true;
        sum += val;
      }
    }
    return any ? sum : null;
  };

  const historyTotals: ItemHistoryBranchRow = {
    sucursal: 'Total',
    y2023: sumCol((r) => r.y2023),
    y2024: sumCol((r) => r.y2024),
    y2025: sumCol((r) => r.y2025),
    y2026: sumCol((r) => r.y2026),
    total: historyByBranch.reduce((acc, r) => acc + r.total, 0),
  };

  return {
    codigo,
    descripcion,
    bodegaFilter: bodegaNorm,
    baseRecords,
    locations,
    totalConteoUnits,
    invLocations,
    totalInvUnits,
    historyByBranch,
    historyTotals,
  };
}

export async function searchItemsAndLocations(
  rawQuery: string,
  bodega = 'ALL',
  limit = 250,
  forceRefresh = false
): Promise<SearchPayload> {
  const store = await performSync(forceRefresh);
  const q = rawQuery.trim().toLowerCase();
  const qNormalizedCode = normalizeCode(rawQuery).toLowerCase();
  const bodegaNorm = bodega.trim().toUpperCase() || 'ALL';
  const safeLimit = Math.min(Math.max(limit, 10), 500);

  const scopedBase =
    bodegaNorm === 'ALL'
      ? store.baseItems
      : store.baseItems.filter((item) => item.bodega === bodegaNorm);

  const scopedConteo =
    bodegaNorm === 'ALL'
      ? store.allConteoRows
      : store.allConteoRows.filter((loc) => loc.sucursal === bodegaNorm);

  if (!q) {
    return {
      query: rawQuery,
      bodega: bodegaNorm,
      matchedItems: scopedBase.slice(0, 40),
      locations: scopedConteo.slice(0, 100),
      totalLocationsMatched: scopedConteo.length,
    };
  }

  const terms = q.split(/\s+/).filter(Boolean);
  const matchesText = (code: string, desc: string): boolean => {
    const cLow = code.toLowerCase();
    const dLow = desc.toLowerCase();
    if (cLow.includes(q) || (qNormalizedCode && cLow === qNormalizedCode)) return true;
    return terms.every((t) => dLow.includes(t) || cLow.includes(t));
  };

  const matchedItems = scopedBase
    .filter((item) => matchesText(item.codigo, item.descripcion))
    .slice(0, 120);

  const matchedLocationsAll = scopedConteo.filter((loc) =>
    matchesText(loc.codigo, loc.descripcion)
  );

  return {
    query: rawQuery,
    bodega: bodegaNorm,
    matchedItems,
    locations: matchedLocationsAll.slice(0, safeLimit),
    totalLocationsMatched: matchedLocationsAll.length,
  };
}

export async function getIndicatorsData(
  bodega = 'ALL',
  selectedDate = 'ALL',
  forceRefresh = false
): Promise<IndicatorsPayload> {
  const store = await performSync(forceRefresh);
  const bodegaNorm = bodega.trim().toUpperCase() || 'ALL';
  const dateNorm = selectedDate.trim() || 'ALL';

  const scopedBase =
    bodegaNorm === 'ALL'
      ? store.baseItems
      : store.baseItems.filter((item) => item.bodega === bodegaNorm);

  const scopedConteo =
    bodegaNorm === 'ALL'
      ? store.allConteoRows
      : store.allConteoRows.filter((loc) => loc.sucursal === bodegaNorm);

  const avance = computeAvance(scopedBase);

  const estatusMap = new Map<
    'Cuadrado' | 'Faltante' | 'Sobrante',
    { items: number; montoInv: number; montoFisico: number; diferencia: number }
  >([
    ['Cuadrado', { items: 0, montoInv: 0, montoFisico: 0, diferencia: 0 }],
    ['Faltante', { items: 0, montoInv: 0, montoFisico: 0, diferencia: 0 }],
    ['Sobrante', { items: 0, montoInv: 0, montoFisico: 0, diferencia: 0 }],
  ]);

  for (const item of scopedBase) {
    const key: 'Cuadrado' | 'Faltante' | 'Sobrante' =
      item.estatus === 'Cuadrado'
        ? 'Cuadrado'
        : item.estatus === 'Sobrante'
        ? 'Sobrante'
        : 'Faltante';
    const bucket = estatusMap.get(key)!;
    bucket.items++;
    bucket.montoInv += item.montoInv;
    bucket.montoFisico += item.montoFisico;
    bucket.diferencia += item.difMonto;
  }

  const totalItems = scopedBase.length || 1;
  const estatusSummary: EstatusIndicatorRow[] = (['Cuadrado', 'Faltante', 'Sobrante'] as const).map(
    (st) => {
      const b = estatusMap.get(st)!;
      return {
        estatus: st,
        items: b.items,
        pctItems: (b.items / totalItems) * 100,
        montoInv: b.montoInv,
        montoFisico: b.montoFisico,
        diferencia: b.diferencia,
      };
    }
  );

  estatusSummary.push({
    estatus: 'Total',
    items: scopedBase.length,
    pctItems: scopedBase.length > 0 ? 100 : 0,
    montoInv: estatusSummary.reduce((a, r) => a + r.montoInv, 0),
    montoFisico: estatusSummary.reduce((a, r) => a + r.montoFisico, 0),
    diferencia: estatusSummary.reduce((a, r) => a + r.diferencia, 0),
  });

  const buildBrandTable = (items: BaseItem[]): BrandDiffRow[] => {
    const map = new Map<string, BrandDiffRow>();
    for (const item of items) {
      const marca = item.marca || 'Sin Marca';
      let row = map.get(marca);
      if (!row) {
        row = { marca, faltante: 0, sobrante: 0, total: 0, itemCount: 0 };
        map.set(marca, row);
      }
      row.itemCount++;
      if (item.estatus === 'Faltante' || item.difMonto < 0) {
        row.faltante += item.difMonto;
      } else if (item.estatus === 'Sobrante' || item.difMonto > 0) {
        row.sobrante += item.difMonto;
      }
      row.total += item.difMonto;
    }
    return [...map.values()]
      .filter((r) => Math.abs(r.total) > 0.005 || Math.abs(r.faltante) > 0.005 || Math.abs(r.sobrante) > 0.005)
      .sort((a, b) => a.total - b.total);
  };

  const brandDiffAll = buildBrandTable(scopedBase);
  const brandDiffZero = buildBrandTable(scopedBase.filter((item) => item.fisico === 0));

  const dateSet = new Set<string>();
  for (const loc of scopedConteo) {
    if (loc.fecha) dateSet.add(loc.fecha);
  }
  const availableDates = [...dateSet].sort((a, b) => b.localeCompare(a));

  const selectedDatesSet =
    dateNorm && dateNorm !== 'ALL'
      ? new Set(
          dateNorm
            .split('|')
            .map((d) => d.trim())
            .filter(Boolean)
        )
      : null;

  const prodMap = new Map<string, { lineas: number; codes: Set<string>; unidades: number }>();
  for (const loc of scopedConteo) {
    if (loc.origen !== 'Conteo') continue;
    if (selectedDatesSet && selectedDatesSet.size > 0 && !selectedDatesSet.has(loc.fecha)) continue;

    const person = loc.contadoPor || 'Sin asignar';
    let entry = prodMap.get(person);
    if (!entry) {
      entry = { lineas: 0, codes: new Set(), unidades: 0 };
      prodMap.set(person, entry);
    }
    entry.lineas++;
    entry.codes.add(loc.codigo);
    entry.unidades += loc.conteo;
  }

  const productivity: ProductivityRow[] = [...prodMap.entries()]
    .map(([contadoPor, val]) => ({
      contadoPor,
      lineas: val.lineas,
      codigosUnicos: val.codes.size,
      unidades: val.unidades,
    }))
    .sort((a, b) => b.lineas - a.lineas);

  return {
    bodega: bodegaNorm,
    selectedDate: dateNorm,
    availableDates,
    avance,
    estatusSummary,
    brandDiffAll,
    brandDiffZero,
    productivity,
  };
}

export async function getControlMonitorData(opts: {
  bodega?: string;
  q?: string;
  zona?: string;
  bodegaWms?: string;
  page?: number;
  pageSize?: number;
  exportAll?: boolean;
  forceRefresh?: boolean;
}): Promise<ControlMonitorPayload> {
  const store = await performSync(Boolean(opts.forceRefresh));
  const bodegaNorm = (opts.bodega || 'ALL').trim().toUpperCase() || 'ALL';
  const q = (opts.q || '').trim().toLowerCase();
  const zonaSet = new Set(
    (opts.zona || '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  const bodegaWmsSetFilter = new Set(
    (opts.bodegaWms || '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  const page = Math.max(1, opts.page || 1);
  const pageSize = Math.min(Math.max(10, opts.pageSize || 100), 250);

  const scopedConteo =
    bodegaNorm === 'ALL'
      ? store.allConteoRows
      : store.allConteoRows.filter((r) => r.sucursal === bodegaNorm);

  // 1) Duplicate keys in Conteo: Bodega + Código + Ubicación + Lote # + # Serie
  const dupKeyBuckets = new Map<string, ConteoLocationRow[]>();
  for (const row of scopedConteo) {
    if (row.origen !== 'Conteo') continue;
    const key = `${row.sucursal}||${row.bodegaWms.toUpperCase()}||${row.codigo}||${row.ubicacion.toUpperCase()}||${row.lote.toUpperCase()}||${row.serie.toUpperCase()}`;
    let list = dupKeyBuckets.get(key);
    if (!list) {
      list = [];
      dupKeyBuckets.set(key, list);
    }
    list.push(row);
  }

  const locGroupMap = new Map<string, RepeatedConteoLocationGroup>();
  let repeatedCount = 0;

  for (const rows of dupKeyBuckets.values()) {
    if (rows.length < 2) continue;
    repeatedCount++;
    const first = rows[0];
    const locMapKey = `${first.sucursal}||${first.bodegaWms.toUpperCase()}||${first.ubicacion}`;
    let locGroup = locGroupMap.get(locMapKey);
    if (!locGroup) {
      locGroup = {
        sucursal: first.sucursal,
        bodegaWms: first.bodegaWms,
        ubicacion: first.ubicacion,
        totalUbicacion: 0,
        codes: [],
      };
      locGroupMap.set(locMapKey, locGroup);
    }

    const totalContado = rows.reduce((a, r) => a + r.conteo, 0);
    locGroup.totalUbicacion += totalContado;

    const codeGroup: RepeatedConteoCodeGroup = {
      bodegaWms: first.bodegaWms,
      codigo: first.codigo,
      descripcion: first.descripcion,
      lote: first.lote,
      serie: first.serie,
      totalContado,
      entries: rows.map((r) => ({
        contadoPor: r.contadoPor,
        fechaHora: r.fechaHora || r.fecha || '—',
        conteo: r.conteo,
        lote: r.lote,
        serie: r.serie,
      })),
    };
    locGroup.codes.push(codeGroup);
  }

  const repeatedLocations = [...locGroupMap.values()].sort((a, b) =>
    `${a.sucursal}-${a.bodegaWms}-${a.ubicacion}`.localeCompare(
      `${b.sucursal}-${b.bodegaWms}-${b.ubicacion}`
    )
  );

  // 2) Codes in Conteo NOT appearing in Base (lookup in Todo -> other 2026 files -> historical CSVs -> Sin info)
  const missingAgg = new Map<string, { sucursal: string; codigo: string; unidades: number; conteoDesc: string }>();
  for (const row of scopedConteo) {
    if (row.origen !== 'Conteo') continue;
    const baseSet = store.baseCodesByBranch.get(row.sucursal);
    if (baseSet && baseSet.has(row.codigo)) continue;

    const k = `${row.sucursal}||${row.codigo}`;
    const prev = missingAgg.get(k);
    if (!prev) {
      missingAgg.set(k, {
        sucursal: row.sucursal,
        codigo: row.codigo,
        unidades: row.conteo,
        conteoDesc: row.descripcion,
      });
    } else {
      prev.unidades += row.conteo;
      if (!prev.conteoDesc && row.descripcion) prev.conteoDesc = row.descripcion;
    }
  }

  const resolveCatalogInfo = (sucursal: string, codigo: string, conteoDesc: string): CatalogFallbackInfo => {
    // 1. Same branch's Todo sheet
    const ownTodo = store.todoByBranchAndCode.get(sucursal)?.get(codigo);
    if (ownTodo && (ownTodo.tipo || ownTodo.descripcion || ownTodo.precio !== null)) {
      return {
        tipo: ownTodo.tipo || 'Sin info',
        descripcion: ownTodo.descripcion || conteoDesc || 'Sin info',
        precio: ownTodo.precio,
        fuente: ownTodo.fuente,
      };
    }

    // 2. Other loaded 2026 workbooks (Base or Todo)
    const otherBase = store.baseByCode.get(codigo);
    if (otherBase && otherBase.length > 0) {
      const b = otherBase[0];
      return {
        tipo: b.tipo || 'Sin info',
        descripcion: b.descripcion || conteoDesc || 'Sin info',
        precio: Number.isFinite(b.precio) ? b.precio : null,
        fuente: `Base 2026 (${b.bodega})`,
      };
    }
    for (const [otherBranch, map] of store.todoByBranchAndCode) {
      if (otherBranch === sucursal) continue;
      const hit = map.get(codigo);
      if (hit) {
        return {
          tipo: hit.tipo || 'Sin info',
          descripcion: hit.descripcion || conteoDesc || 'Sin info',
          precio: hit.precio,
          fuente: hit.fuente,
        };
      }
    }

    // 3. Historical CSVs (2025 -> 2024 -> 2023)
    for (const csvEntry of store.csvCatalogSortedYears) {
      const hit = csvEntry.map.get(codigo);
      if (hit) {
        return {
          tipo: hit.tipo || 'Sin info',
          descripcion: hit.descripcion || conteoDesc || 'Sin info',
          precio: hit.precio,
          fuente: hit.fuente,
        };
      }
    }

    // 4. Not found anywhere
    return {
      tipo: 'Sin info',
      descripcion: conteoDesc || 'Sin info',
      precio: null,
      fuente: 'Sin info',
    };
  };

  const notInBase: NotInBaseItem[] = [...missingAgg.values()]
    .map((m) => {
      const info = resolveCatalogInfo(m.sucursal, m.codigo, m.conteoDesc);
      const total = info.precio !== null ? info.precio * m.unidades : null;
      return {
        sucursal: m.sucursal,
        codigo: m.codigo,
        tipo: info.tipo || 'Sin info',
        descripcion: info.descripcion || 'Sin info',
        precio: info.precio,
        unidadesContadas: m.unidades,
        total,
        fuente: info.fuente,
      };
    })
    .sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || b.unidadesContadas - a.unidadesContadas);

  // 3) InvAV / InvFB / InvSM / InvST uncounted locations: Ubicación + Producto # not in Conteo
  const scopedInv =
    bodegaNorm === 'ALL'
      ? store.allInvRows
      : store.allInvRows.filter((r) => r.sucursal === bodegaNorm);

  const zonasSet = new Set<string>();
  const bodegaWmsSet = new Set<string>();
  let countedLines = 0;
  const uncountedAll: InvLocationRow[] = [];

  for (const inv of scopedInv) {
    if (inv.zona) zonasSet.add(inv.zona);
    if (inv.bodegaWms) bodegaWmsSet.add(inv.bodegaWms);
    const key = `${inv.sucursal}||${inv.ubicacion.toUpperCase()}||${inv.codigo}`;
    if (store.invCountedKeys.has(key)) {
      countedLines++;
    } else {
      uncountedAll.push(inv);
    }
  }

  const filteredUncounted = uncountedAll.filter((r) => {
    if (zonaSet.size > 0 && !zonaSet.has(r.zona)) return false;
    if (bodegaWmsSetFilter.size > 0 && !bodegaWmsSetFilter.has(r.bodegaWms)) return false;
    if (q) {
      const hay = `${r.ubicacion} ${r.codigo} ${r.descripcion} ${r.zona}`.toLowerCase();
      if (!q.split(/\s+/).every((t) => hay.includes(t))) return false;
    }
    return true;
  });

  const start = (page - 1) * pageSize;
  const uncountedLocations = opts.exportAll
    ? filteredUncounted
    : filteredUncounted.slice(start, start + pageSize);

  const totalLines = scopedInv.length;
  const uncountedLines = uncountedAll.length;

  return {
    bodega: bodegaNorm,
    repeatedCount,
    repeatedLocations,
    notInBase,
    invSummary: {
      totalLines,
      countedLines,
      uncountedLines,
      pctCounted: totalLines > 0 ? (countedLines / totalLines) * 100 : 0,
      zonas: [...zonasSet].sort(),
      bodegasWms: [...bodegaWmsSet].sort(),
    },
    uncountedTotalFiltered: filteredUncounted.length,
    uncountedLocations,
    page,
    pageSize,
  };
}

async function applyBranchUnidadMedidaUpdates(
  bodega: string,
  updates: Array<{ codigo: string; unidadMedida: string }>
): Promise<{ syncVersion: number }> {
  const prevLock = state.writeLocks.get(bodega) ?? Promise.resolve();
  const runTask = prevLock.then(async () => {
    const store = await performSync(false);
    let targetXl: ParsedXlsxFileCache | null = null;
    for (const xl of state.xlsxCache.values()) {
      if (xl.branch === bodega && !isBackupOrCopyExcel(xl.meta.Name)) {
        if (!targetXl || xl.fileInfo.lastModified > targetXl.fileInfo.lastModified) {
          targetXl = xl;
        }
      }
    }
    if (!targetXl) {
      throw new Error(
        `No hay archivo Excel 2026 principal válido para ${bodega} en OneDrive para guardar U/M.`
      );
    }

    const { baseApiUrl, spopath, cookieHeader } = await fetchOneDriveSession();

    const ctxRes = await fetch(`${baseApiUrl}/_api/contextinfo`, {
      method: 'POST',
      headers: {
        Accept: 'application/json;odata=verbose',
        Cookie: cookieHeader,
        'User-Agent': BROWSER_UA,
      },
    });
    if (!ctxRes.ok) {
      throw new Error(`No se pudo iniciar sesión de escritura en OneDrive (HTTP ${ctxRes.status})`);
    }
    const ctxJson = (await ctxRes.json()) as {
      d?: { GetContextWebInformation?: { FormDigestValue?: string } };
    };
    const digest = ctxJson.d?.GetContextWebInformation?.FormDigestValue;
    if (!digest) {
      throw new Error('OneDrive no devolvió token de escritura (FormDigestValue)');
    }

    const dlRes = await fetch(`${baseApiUrl}/_api/web/GetFileById('${targetXl.meta.UniqueId}')/$value`, {
      cache: 'no-store',
      headers: {
        Cookie: cookieHeader,
        'Cache-Control': 'no-cache',
        'User-Agent': BROWSER_UA,
      },
    });
    if (!dlRes.ok) {
      throw new Error(`Error leyendo archivo de OneDrive (HTTP ${dlRes.status})`);
    }
    const latestBuf = Buffer.from(await dlRes.arrayBuffer());
    const patchedBuf =
      updates.length === 1
        ? patchBaseUnidadMedidaInXlsx(latestBuf, updates[0].codigo, updates[0].unidadMedida)
        : patchBaseUnidadMedidaBatchInXlsx(latestBuf, updates);

    const uploadUrl = `${baseApiUrl}/_api/web/GetFolderByServerRelativePath(decodedurl='${encodeURIComponent(
      spopath
    )}')/Files/add(url='${encodeURIComponent(targetXl.meta.Name)}',overwrite=true)`;

    const upRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json;odata=verbose',
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'X-RequestDigest': digest,
        Cookie: cookieHeader,
        'User-Agent': BROWSER_UA,
      },
      body: new Uint8Array(patchedBuf),
    });

    if (upRes.status === 423) {
      throw new Error(
        `El archivo ${targetXl.meta.Name} está abierto o bloqueado en OneDrive/Excel. Ciérralo e intenta de nuevo.`
      );
    }
    if (!upRes.ok) {
      const errTxt = await upRes.text().catch(() => '');
      throw new Error(`OneDrive rechazó la escritura (HTTP ${upRes.status}): ${errTxt.slice(0, 160)}`);
    }

    const upJson = (await upRes.json().catch(() => null)) as {
      d?: { TimeLastModified?: string; Length?: string | number; UniqueId?: string; ETag?: string };
    } | null;

    const updatedMeta: OneDriveFileMeta = {
      Name: targetXl.meta.Name,
      UniqueId: upJson?.d?.UniqueId || targetXl.meta.UniqueId,
      TimeLastModified: upJson?.d?.TimeLastModified || new Date().toISOString(),
      Length: upJson?.d?.Length || patchedBuf.length,
      ETag: upJson?.d?.ETag,
    };

    state.xlsxCache.set(updatedMeta.Name, parseExcel2026(updatedMeta, patchedBuf));
    state.lastCheckedMs = Date.now();
    state.store = buildStore();

    return {
      syncVersion: state.store.syncVersion || store.syncVersion + 1,
    };
  });

  state.writeLocks.set(
    bodega,
    runTask.catch(() => undefined)
  );
  return runTask;
}

export async function updateBaseUnidadMedida(
  rawBodega: string,
  rawCodigo: string,
  rawUnidadMedida: string
): Promise<{ ok: true; bodega: string; codigo: string; unidadMedida: string; syncVersion: number }> {
  const bodega = rawBodega.trim().toUpperCase();
  const codigo = normalizeCode(rawCodigo);
  const unidadMedida = rawUnidadMedida.trim().slice(0, 40);

  if (!bodega || !codigo) {
    throw new Error('Sucursal y código son requeridos');
  }

  const { syncVersion } = await applyBranchUnidadMedidaUpdates(bodega, [
    { codigo, unidadMedida },
  ]);

  return {
    ok: true as const,
    bodega,
    codigo,
    unidadMedida,
    syncVersion,
  };
}

export async function updateBaseUnidadMedidaBatch(
  rawUpdates: Array<{ bodega: string; codigo: string; unidadMedida: string }>
): Promise<{
  ok: true;
  updated: Array<{ bodega: string; codigo: string; unidadMedida: string }>;
  syncVersion: number;
}> {
  const deduped = new Map<string, { bodega: string; codigo: string; unidadMedida: string }>();
  for (const item of rawUpdates) {
    const bodega = item.bodega.trim().toUpperCase();
    const codigo = normalizeCode(item.codigo);
    const unidadMedida = item.unidadMedida.trim().slice(0, 40);
    if (!bodega || !codigo) continue;
    deduped.set(`${bodega}||${codigo}`, { bodega, codigo, unidadMedida });
  }

  if (deduped.size === 0) {
    throw new Error('No hay artículos válidos para actualizar U/M');
  }

  const byBranch = new Map<string, Array<{ codigo: string; unidadMedida: string }>>();
  for (const entry of deduped.values()) {
    let list = byBranch.get(entry.bodega);
    if (!list) {
      list = [];
      byBranch.set(entry.bodega, list);
    }
    list.push({ codigo: entry.codigo, unidadMedida: entry.unidadMedida });
  }

  let latestSyncVersion = state.store?.syncVersion ?? 1;
  for (const [bodega, updates] of byBranch.entries()) {
    const res = await applyBranchUnidadMedidaUpdates(bodega, updates);
    latestSyncVersion = res.syncVersion;
  }

  return {
    ok: true as const,
    updated: [...deduped.values()],
    syncVersion: latestSyncVersion,
  };
}
