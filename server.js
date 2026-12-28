import { createApp } from './src/app.js';
import { startDevReload } from './src/dev-reload.js';

const port = Number.parseInt(process.env.PORT ?? '6996', 10);
const host = process.env.HOST ?? '127.0.0.1';
const isDev = process.env.NODE_ENV !== 'production';

const app = createApp();

const server = app.listen(port, host, () => {
  const mode = isDev ? 'dev, hot reload on' : 'production';
  console.log(`YurDashboard running at http://${host}:${port} (${mode})`);
});

if (isDev) {
  startDevReload();
}

function shutdown(signal) {
  console.log(`\n${signal} received, shutting down YurDashboard…`);
  server.close(() => process.exit(0));
  server.closeAllConnections?.();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
