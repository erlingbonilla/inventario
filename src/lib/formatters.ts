export function formatNum(val: number, decimals = 0): string {
  if (!Number.isFinite(val)) return '0';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatSignedNum(val: number, decimals = 0): string {
  if (!Number.isFinite(val) || Math.abs(val) < 1e-9) {
    return decimals > 0 ? (0).toFixed(decimals) : '0';
  }
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${formatNum(val, decimals)}`;
}

export function formatMoney(val: number, decimals = 2): string {
  if (!Number.isFinite(val)) return '$0.00';
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (val < -0.0001) return `-$${formatted}`;
  return `$${formatted}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function matchesNumericFilter(value: number, expr: string): boolean {
  const raw = expr.trim().replace(/,/g, '');
  if (!raw) return true;

  const opMatch = /^(<=|>=|!=|<>|=|<|>)\s*(-?\d+(?:\.\d+)?)$/.exec(raw);
  if (opMatch) {
    const op = opMatch[1];
    const target = Number(opMatch[2]);
    if (!Number.isFinite(target)) return true;
    if (op === '>') return value > target;
    if (op === '>=') return value >= target;
    if (op === '<') return value < target;
    if (op === '<=') return value <= target;
    if (op === '=') return Math.abs(value - target) < 0.0001;
    if (op === '!=' || op === '<>') return Math.abs(value - target) >= 0.0001;
  }

  const numOnly = Number(raw);
  if (Number.isFinite(numOnly) && /^-?\d+(?:\.\d+)?$/.test(raw)) {
    return Math.abs(value - numOnly) < 0.0001 || String(value).includes(raw);
  }

  return String(value).toLowerCase().includes(raw.toLowerCase());
}

export function formatDateTimeLocal(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-SV', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
