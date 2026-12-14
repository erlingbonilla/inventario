import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './lib/apiRouter.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.all('/api/*', async (req, res) => {
    try {
      const query: Record<string, string | string[] | undefined> = {};
      for (const [k, v] of Object.entries(req.query)) {
        if (typeof v === 'string' || Array.isArray(v)) {
          query[k] = v as string | string[];
        }
      }
      const authHeader =
        typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
      const result = await handleApiRequest(req.path, query, req.method, req.body, authHeader);
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
      res.status(result.status).json(result.body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error interno del servidor';
      res.setHeader('Cache-Control', 'no-store');
      res.status(500).json({ error: msg });
    }
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(400).json({ error: 'Solicitud inválida al servidor' });
      return;
    }
    next(err);
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Inventory server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
