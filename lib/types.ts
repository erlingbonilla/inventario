export const BRANCHES = ['AV', 'FB', 'SM', 'ST'] as const;
export type BranchCode = (typeof BRANCHES)[number];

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
  base: BaseItem[];
}

export interface SearchPayload {
  query: string;
  bodega: string;
  matchedItems: BaseItem[];
  locations: ConteoLocationRow[];
  totalLocationsMatched: number;
}
