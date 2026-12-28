import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { apiRouter } from './routes/api.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '..', 'public');

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', apiRouter());

  // Unknown API routes return JSON 404s.
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Serve the vanilla HTML/CSS/JS frontend.
  app.use(express.static(publicDir, { extensions: ['html'] }));

  // Any other GET request falls back to the dashboard shell.
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.use((error, req, res, next) => {
    console.error(error);
    if (res.headersSent) return next(error);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
