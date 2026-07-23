import http from 'node:http';
import { createSyncService } from './sync-service.js';

const port = Number.parseInt(process.env.SYNC_PORT || '7788', 10);
const service = createSyncService();
const server = http.createServer((req, res) => {
  if (service.matchesHttp(req)) {
    service.handleHttp(req, res);
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.on('upgrade', (req, socket, head) => {
  if (!service.handleUpgrade(req, socket, head)) socket.destroy();
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Lianshen sync service listening on http://127.0.0.1:${port}`);
});

function shutdown() {
  service.close();
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
