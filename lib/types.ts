// El Salvador historical/annual comparison branches (kept untouched for Comparativo Anual 2023–2026)
export const BRANCHES = ['AV', 'FB', 'SM', 'ST'] as const;
export type EsBranchCode = (typeof BRANCHES)[number];

export const COUNTRY_CODES = ['ES', 'GT', 'HN'] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];

export const ALL_BRANCHES = ['AV', 'FB', 'SM', 'ST', 'GT', 'EX', 'SP', 'TE'] as const;
export type BranchCode = (typeof ALL_BRANCHES)[number];

export interface CountryMeta {
  code: CountryCode;
  name: string;
  displayBranches: readonly BranchCode[];
}

export const COUNTRY_META: Record<CountryCode, CountryMeta> = {
  ES: { code: 'ES', name: 'El Salvador', displayBranches: ['SM', 'AV', 'FB', 'ST'] },
  GT: { code: 'GT', name: 'Guatemala', displayBranches: ['GT'] },
  HN: { code: 'HN', name: 'Honduras', displayBranches: ['EX', 'SP', 'TE'] },
};

export interface BranchMeta {
  code: BranchCode;
  label: string;
  shortLabel: string;
  country: CountryCode;
  countryName: string;
  fileHint: string;
}

export const BRANCH_META: Record<BranchCode, BranchMeta> = {
  AV: { code: 'AV', label: 'El Salvador · AV', shortLabel: 'AV', country: 'ES', countryName: 'El Salvador', fileHint: 'AV Inv2026' },
  FB: { code: 'FB', label: 'El Salvador · FB', shortLabel: 'FB', country: 'ES', countryName: 'El Salvador', fileHint: 'FB Inv2026' },
  SM: { code: 'SM', label: 'El Salvador · SM', shortLabel: 'SM', country: 'ES', countryName: 'El Salvador', fileHint: 'SM Inv2026' },
  ST: { code: 'ST', label: 'El Salvador · ST', shortLabel: 'ST', country: 'ES', countryName: 'El Salvador', fileHint: 'ST Inv2026' },
  GT: { code: 'GT', label: 'Guatemala · GT', shortLabel: 'GT', country: 'GT', countryName: 'Guatemala', fileHint: 'GT Inv2026' },
  EX: { code: 'EX', label: 'Honduras · EX (SPS Ext)', shortLabel: 'EX', country: 'HN', countryName: 'Honduras', fileHint: 'EX Inv2026' },
  SP: { code: 'SP', label: 'Honduras · SP (SPS Central)', shortLabel: 'SP', country: 'HN', countryName: 'Honduras', fileHint: 'SP Inv2026' },
  TE: { code: 'TE', label: 'Honduras · TE (TGU)', shortLabel: 'TE', country: 'HN', countryName: 'Honduras', fileHint: 'TE Inv2026' },
};

export type UserRole = 'master' | 'guest';

export interface AuthUser {
  username: string;
  role: UserRole;
  branch: BranchCode | null;
}

export interface AuthAccountSpec extends AuthUser {
  envVar: string;
}

export interface AuthStatusPayload {
  needsInitialSetup: boolean;
  accounts: Array<{
    username: string;
    role: UserRole;
    branch: BranchCode | null;
    configured: boolean;
  }>;
}

export interface BaseItem {
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  totalAlmacen: number;
  stock: string;
  marca: string;
  precio: number;
  fisico: number;
  difFisico: number;
  montoInv: number;
  montoFisico: number;
  difMonto: number;
  estatus: string;
  tipo: string;
  linea: string;
  revision: string;
  bodega: string;
  anio: number;
  inConteo: boolean;
  conteoLines: number;
}

export interface ConteoLocationRow {
  sucursal: string;
  codigo: string;
  descripcion: string;
  contadoPor: string;
  ubicacion: string;
  lote: string;
  serie: string;
  conteo: number;
  fecha: string;
  fechaHora: string;
  bodegaWms: string;
  publicado: string;
  origen: 'Conteo' | 'Reconteo';
}

export interface InvLocationRow {
  sucursal: string;
  bodegaWms: string;
  zona: string;
  ubicacion: string;
  codigo: string;
  descripcion: string;
  cantidad: number;
}

export interface FileSyncInfo {
  name: string;
  size: number;
  lastModified: string;
  kind: 'csv' | 'xlsx';
  branchOrYear: string;
  rowCount: number;
}

export interface AnnualMatrixRow {
  anio: number;
  AV: number;
  FB: number;
  SM: number;
  ST: number;
  Total: number;
  isLive?: boolean;
}

export interface ItemHistoryBranchRow {
  sucursal: string;
  y2023: number | null;
  y2024: number | null;
  y2025: number | null;
  y2026: number | null;
  total: number;
}

export interface ItemInvLocationRow extends InvLocationRow {
  counted: boolean;
}

export interface ItemDetailPayload {
  codigo: string;
  descripcion: string;
  bodegaFilter: string;
  baseRecords: BaseItem[];
  locations: ConteoLocationRow[];
  totalConteoUnits: number;
  invLocations: ItemInvLocationRow[];
  totalInvUnits: number;
  historyByBranch: ItemHistoryBranchRow[];
  historyTotals: ItemHistoryBranchRow;
}

export interface AvanceSummary {
  totalBase: number;
  inConteo: number;
  notInConteo: number;
  pctAvance: number;
  fisicoZeroTotal: number;
  fisicoZeroInConteo: number;
  fisicoZeroNotInConteo: number;
  fisicoPositive: number;
}

export interface EstatusIndicatorRow {
  estatus: 'Cuadrado' | 'Faltante' | 'Sobrante' | 'Total';
  items: number;
  pctItems: number;
  montoInv: number;
  montoFisico: number;
  diferencia: number;
}

export interface BrandDiffRow {
  marca: string;
  faltante: number;
  sobrante: number;
  total: number;
  itemCount: number;
}

export interface ProductivityRow {
  contadoPor: string;
  lineas: number;
  codigosUnicos: number;
  unidades: number;
}

export interface IndicatorsPayload {
  bodega: string;
  selectedDate: string;
  availableDates: string[];
  avance: AvanceSummary;
  estatusSummary: EstatusIndicatorRow[];
  brandDiffAll: BrandDiffRow[];
  brandDiffZero: BrandDiffRow[];
  productivity: ProductivityRow[];
}

export interface RepeatedConteoEntry {
  contadoPor: string;
  fechaHora: string;
  conteo: number;
  lote: string;
  serie: string;
}

export interface RepeatedConteoCodeGroup {
  bodegaWms: string;
  codigo: string;
  descripcion: string;
  lote: string;
  serie: string;
  totalContado: number;
  entries: RepeatedConteoEntry[];
}

export interface RepeatedConteoLocationGroup {
  sucursal: string;
  bodegaWms: string;
  ubicacion: string;
  totalUbicacion: number;
  codes: RepeatedConteoCodeGroup[];
}

export interface NotInBaseItem {
  sucursal: string;
  codigo: string;
  tipo: string;
  descripcion: string;
  precio: number | null;
  unidadesContadas: number;
  total: number | null;
  fuente: string;
}

export interface ControlMonitorPayload {
  bodega: string;
  repeatedCount: number;
  repeatedLocations: RepeatedConteoLocationGroup[];
  notInBase: NotInBaseItem[];
  invSummary: {
    totalLines: number;
    countedLines: number;
    uncountedLines: number;
    pctCounted: number;
    zonas: string[];
    bodegasWms: string[];
  };
  uncountedTotalFiltered: number;
  uncountedLocations: InvLocationRow[];
  page: number;
  pageSize: number;
}

export interface ExecutiveMetricsRow {
  key: string;
  label: string;
  country?: CountryCode;
  loaded: boolean;
  totalItems: number;
  inConteo: number;
  cuadrados: number;
  faltante: number;
  sobrante: number;
  neto: number;
  invTotal: number;
  fisicoTotal: number;
  pctExactitud: number | null;
  eriMoney: number | null;
  eriItems: number | null;
}

export interface ExecutiveRotationRow {
  tipo: string;
  codigos: number;
  cuadrados: number;
  faltante: number;
  sobrante: number;
  neto: number;
  invTotal: number;
  fisicoTotal: number;
  eriMoney: number | null;
  eriItems: number | null;
}

export interface InventoryScheduleRow {
  sucursalLabel: string;
  branchCode: BranchCode | null;
  country: CountryCode | null;
  fechaInicio: string;
  fechaFin: string;
  estatus: string;
  loaded: boolean;
}

export interface ExecutiveSummaryPayload {
  byCountry: ExecutiveMetricsRow[];
  total: ExecutiveMetricsRow;
  byBranch: Record<BranchCode, ExecutiveMetricsRow>;
  countryTotals: Record<CountryCode, ExecutiveMetricsRow>;
  rotationByScope: Record<string, ExecutiveRotationRow[]>;
  schedule: InventoryScheduleRow[];
  scheduleSource: 'onedrive' | 'fallback';
}

export interface BootstrapPayload {
  meta: {
    syncedAt: string;
    syncVersion: number;
    loadedBranches2026: string[];
    pendingBranches2026: string[];
    warnings?: string[];
    files: FileSyncInfo[];
    availableDates: string[];
    filterOptions: {
      marcas: string[];
      tipos: string[];
      lineas: string[];
      estatus: string[];
      bodegas: string[];
      unidadesMedida: string[];
    };
  };
  annualSummary: AnnualMatrixRow[];
  annualMoneySummary: AnnualMatrixRow[];
  avanceByBranch: Record<string, AvanceSummary>;
  executiveSummary?: ExecutiveSummaryPayload;
  base: BaseItem[];
}

export interface SearchPayload {
  query: string;
  bodega: string;
  matchedItems: BaseItem[];
  locations: ConteoLocationRow[];
  totalLocationsMatched: number;
}
