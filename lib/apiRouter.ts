import {
  getBootstrapData,
  getControlMonitorData,
  getIndicatorsData,
  getItemDetail,
  searchItemsAndLocations,
  updateBaseUnidadMedida,
} from './inventoryEngine.ts';

export interface ApiResponse {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

function sanitizeParam(raw: unknown, maxLen = 120): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

export async function handleApiRequest(
  pathname: string,
  query: Record<string, string | string[] | undefined>,
  method = 'GET',
  body?: unknown
): Promise<ApiResponse> {
  const getQuery = (key: string): string => {
    const val = query[key];
    if (Array.isArray(val)) return sanitizeParam(val[0]);
    return sanitizeParam(val);
  };

  const upperMethod = method.toUpperCase();

  try {
    if (pathname === '/api/health') {
      return {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
        body: { ok: true, timestamp: new Date().toISOString() },
      };
    }

    if (pathname === '/api/bootstrap' && upperMethod === 'GET') {
      const forceRefresh = getQuery('refresh') === '1';
      const data = await getBootstrapData(forceRefresh);
      return {
        status: 200,
        headers: {
          'Cache-Control': forceRefresh
            ? 'no-store'
            : 'public, s-maxage=60, stale-while-revalidate=300',
        },
        body: data,
      };
    }

    if (pathname === '/api/item' && upperMethod === 'GET') {
      const code = getQuery('code');
      if (!code || !/^[a-zA-Z0-9._-]+$/.test(code)) {
        return {
          status: 400,
          headers: { 'Cache-Control': 'no-store' },
          body: { error: 'Código de artículo inválido' },
        };
      }
      const bodega = getQuery('bodega') || 'ALL';
      const data = await getItemDetail(code, bodega);
      return {
        status: 200,
        headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
        body: data,
      };
    }

    if (pathname === '/api/search' && upperMethod === 'GET') {
      const q = getQuery('q');
      const bodega = getQuery('bodega') || 'ALL';
      const limitRaw = Number.parseInt(getQuery('limit') || '250', 10);
      const limit = Number.isFinite(limitRaw) ? limitRaw : 250;
      const data = await searchItemsAndLocations(q, bodega, limit);
      return {
        status: 200,
        headers: { 'Cache-Control': 'public, s-maxage=45, stale-while-revalidate=180' },
        body: data,
      };
    }

    if (pathname === '/api/indicators' && upperMethod === 'GET') {
      const bodega = getQuery('bodega') || 'ALL';
      const date = getQuery('date') || 'ALL';
      const data = await getIndicatorsData(bodega, date);
      return {
        status: 200,
        headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
        body: data,
      };
    }

    if (pathname === '/api/control' && upperMethod === 'GET') {
      const bodega = getQuery('bodega') || 'ALL';
      const q = getQuery('q');
      const zona = getQuery('zona');
      const bodegaWms = getQuery('bodegaWms');
      const pageRaw = Number.parseInt(getQuery('page') || '1', 10);
      const pageSizeRaw = Number.parseInt(getQuery('pageSize') || '100', 10);
      const exportAll = getQuery('export') === '1';

      const data = await getControlMonitorData({
        bodega,
        q,
        zona,
        bodegaWms,
        page: Number.isFinite(pageRaw) ? pageRaw : 1,
        pageSize: Number.isFinite(pageSizeRaw) ? pageSizeRaw : 100,
        exportAll,
      });

      return {
        status: 200,
        headers: {
          'Cache-Control': exportAll
            ? 'no-store'
            : 'public, s-maxage=45, stale-while-revalidate=180',
        },
        body: data,
      };
    }

    if (pathname === '/api/um' && (upperMethod === 'POST' || upperMethod === 'PATCH')) {
      const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      const bodega = sanitizeParam(payload.bodega, 12).toUpperCase();
      const codigo = sanitizeParam(payload.codigo, 40);
      const rawUm = typeof payload.unidadMedida === 'string' ? payload.unidadMedida : '';
      const unidadMedida = rawUm.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);

      if (!bodega || !/^[A-Z]{2,6}$/.test(bodega)) {
        return {
          status: 400,
          headers: { 'Cache-Control': 'no-store' },
          body: { error: 'Sucursal inválida para actualizar U/M' },
        };
      }
      if (!codigo || !/^[a-zA-Z0-9._-]+$/.test(codigo)) {
        return {
          status: 400,
          headers: { 'Cache-Control': 'no-store' },
          body: { error: 'Código de artículo inválido' },
        };
      }

      const result = await updateBaseUnidadMedida(bodega, codigo, unidadMedida);
      return {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
        body: result,
      };
    }

    return {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
      body: { error: 'Endpoint no encontrado' },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error interno del servidor';
    const isLocked = message.includes('bloqueado') || message.includes('423');
    return {
      status: isLocked ? 423 : 500,
      headers: { 'Cache-Control': 'no-store' },
      body: { error: message },
    };
  }
}
