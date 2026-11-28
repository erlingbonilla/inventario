import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleApiRequest } from '../lib/apiRouter.ts';

interface VercelRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
}

async function readJsonBody(req: VercelRequest): Promise<unknown> {
  if (req.body !== undefined) return req.body;
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return undefined;

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > 16 * 1024) {
        reject(new Error('Payload demasiado grande'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('JSON inválido en el cuerpo de la solicitud'));
      }
    });
    req.on('error', reject);
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const rawUrl = req.url || '/api/health';
  const parsed = new URL(rawUrl, 'http://localhost');

  const queryObj: Record<string, string | string[] | undefined> = {};
  for (const [k, v] of parsed.searchParams.entries()) {
    queryObj[k] = v;
  }
  if (req.query) {
    for (const [k, v] of Object.entries(req.query)) {
      if (v !== undefined) queryObj[k] = v;
    }
  }

  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.statusCode = 400;
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Solicitud inválida' }));
    return;
  }

  const rawAuth = req.headers.authorization;
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  const result = await handleApiRequest(
    parsed.pathname,
    queryObj,
    req.method || 'GET',
    body,
    authHeader
  );
  for (const [k, v] of Object.entries(result.headers)) {
    res.setHeader(k, v);
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = result.status;
  res.end(JSON.stringify(result.body));
}
