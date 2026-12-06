import {
  authenticateUser,
  claimInitialPasswords,
  createSessionToken,
  getPublicAccountList,
  isInitialSetupRequired,
  verifySessionToken,
} from './auth.ts';
import {
  getBootstrapData,
  getControlMonitorData,
  getIndicatorsData,
  getItemDetail,
  searchItemsAndLocations,
  updateBaseUnidadMedida,
  updateBaseUnidadMedidaBatch,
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
  body?: unknown,
  authHeader?: string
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

    if (pathname === '/api/auth/status' && upperMethod === 'GET') {
      return {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
        body: {
          needsInitialSetup: isInitialSetupRequired(),
          accounts: getPublicAccountList(),
        },
      };
    }

    if (pathname === '/api/auth/setup' && upperMethod === 'POST') {
      const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      const maestroPassword =
        typeof payload.maestroPassword === 'string' ? payload.maestroPassword : '';
      const rawGuests =
        payload.guestPasswords && typeof payload.guestPasswords === 'object'
          ? (payload.guestPasswords as Record<string, unknown>)
          : undefined;

      const guestPasswords: Record<string, string> = {};
      if (rawGuests) {
        for (const [k, v] of Object.entries(rawGuests)) {
          if (typeof v === 'string' && v.trim()) {
            guestPasswords[k] = v;
          }
        }
      }

      try {
        const user = claimInitialPasswords({ maestroPassword, guestPasswords });
        const token = createSessionToken(user);
        return {
          status: 200,
          headers: { 'Cache-Control': 'no-store' },
          body: { user, token },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error en configuración inicial';
        const isLocked = msg.includes('ya fue completada');
        return {
          status: isLocked ? 403 : 400,
          headers: { 'Cache-Control': 'no-store' },
          body: { error: msg },
        };
      }
    }

    if (pathname === '/api/auth/login' && upperMethod === 'POST') {
      const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      const username = sanitizeParam(payload.username, 40);
      const password = typeof payload.password === 'string' ? payload.password : '';

      if (!username || !password) {
        return {
          status: 400,
          headers: { 'Cache-Control': 'no-store' },
          body: { error: 'Ingresa usuario y contraseña' },
        };
      }

      const user = authenticateUser(username, password);
      if (!user) {
        return {
          status: 401,
          headers: { 'Cache-Control': 'no-store' },
          body: { error: 'Usuario o contraseña incorrectos' },
        };
      }

      const token = createSessionToken(user);
      return {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
        body: { user, token },
      };
    }

    // All remaining /api/* endpoints require valid authentication
    const sessionUser = verifySessionToken(authHeader);
    if (!sessionUser) {
      return {
        status: 401,
        headers: { 'Cache-Control': 'no-store' },
        body: { error: 'Sesión requerida o expirada. Inicia sesión nuevamente.' },
      };
    }

    if (pathname === '/api/auth/me' && upperMethod === 'GET') {
      return {
        status: 200,
        headers: { 'Cache-Control': 'private, no-store' },
        body: { user: sessionUser },
      };
    }

    if (pathname === '/api/bootstrap' && upperMethod === 'GET') {
      const forceRefresh = getQuery('refresh') === '1';
      const data = await getBootstrapData(forceRefresh, sessionUser);
      return {
        status: 200,
        headers: { 'Cache-Control': 'private, no-store' },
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
      const forceRefresh = getQuery('refresh') === '1';
      const data = await getItemDetail(code, bodega, sessionUser, forceRefresh);
      return {
        status: 200,
        headers: { 'Cache-Control': 'private, no-store' },
        body: data,
      };
    }

    // Master-only routes below
    if (sessionUser.role !== 'master') {
      return {
        status: 403,
        headers: { 'Cache-Control': 'no-store' },
        body: { error: 'Acceso restringido al rol Maestro' },
      };
    }

    if (pathname === '/api/search' && upperMethod === 'GET') {
      const q = getQuery('q');
      const bodega = getQuery('bodega') || 'ALL';
      const limitRaw = Number.parseInt(getQuery('limit') || '250', 10);
      const limit = Number.isFinite(limitRaw) ? limitRaw : 250;
      const forceRefresh = getQuery('refresh') === '1';
      const data = await searchItemsAndLocations(q, bodega, limit, forceRefresh);
      return {
        status: 200,
        headers: { 'Cache-Control': 'private, no-store' },
        body: data,
      };
    }

    if (pathname === '/api/indicators' && upperMethod === 'GET') {
      const bodega = getQuery('bodega') || 'ALL';
      const date = getQuery('date') || 'ALL';
      const forceRefresh = getQuery('refresh') === '1';
      const data = await getIndicatorsData(bodega, date, forceRefresh);
      return {
        status: 200,
        headers: { 'Cache-Control': 'private, no-store' },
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
      const forceRefresh = getQuery('refresh') === '1';

      const data = await getControlMonitorData({
        bodega,
        q,
        zona,
        bodegaWms,
        page: Number.isFinite(pageRaw) ? pageRaw : 1,
        pageSize: Number.isFinite(pageSizeRaw) ? pageSizeRaw : 100,
        exportAll,
        forceRefresh,
      });

      return {
        status: 200,
        headers: { 'Cache-Control': 'private, no-store' },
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

    if (pathname === '/api/um/batch' && (upperMethod === 'POST' || upperMethod === 'PATCH')) {
      const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      const rawItems = Array.isArray(payload.items) ? payload.items : [];
      if (rawItems.length === 0 || rawItems.length > 500) {
        return {
          status: 400,
          headers: { 'Cache-Control': 'no-store' },
          body: { error: 'Se requiere una lista válida de artículos (1 a 500)' },
        };
      }

      const validItems: Array<{ bodega: string; codigo: string; unidadMedida: string }> = [];
      for (const entry of rawItems) {
        if (!entry || typeof entry !== 'object') {
          return {
            status: 400,
            headers: { 'Cache-Control': 'no-store' },
            body: { error: 'Elemento inválido en actualización masiva de U/M' },
          };
        }
        const rec = entry as Record<string, unknown>;
        const bodega = sanitizeParam(rec.bodega, 12).toUpperCase();
        const codigo = sanitizeParam(rec.codigo, 40);
        const rawUm = typeof rec.unidadMedida === 'string' ? rec.unidadMedida : '';
        const unidadMedida = rawUm.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);

        if (!bodega || !/^[A-Z]{2,6}$/.test(bodega)) {
          return {
            status: 400,
            headers: { 'Cache-Control': 'no-store' },
            body: { error: 'Sucursal inválida en actualización masiva de U/M' },
          };
        }
        if (!codigo || !/^[a-zA-Z0-9._-]+$/.test(codigo)) {
          return {
            status: 400,
            headers: { 'Cache-Control': 'no-store' },
            body: { error: 'Código de artículo inválido en actualización masiva de U/M' },
          };
        }
        if (!unidadMedida) {
          return {
            status: 400,
            headers: { 'Cache-Control': 'no-store' },
            body: { error: 'Ingresa un valor para U/M' },
          };
        }

        validItems.push({ bodega, codigo, unidadMedida });
      }

      const result = await updateBaseUnidadMedidaBatch(validItems);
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
