import { defineConfig } from 'vite';
import { createSyncService } from './server/sync-service.js';

function presentationSyncPlugin() {
  function install(server) {
    const service = createSyncService();
    server.middlewares.use((req, res, next) => {
      if (!service.matchesHttp(req)) {
        next();
        return;
      }
      service.handleHttp(req, res);
    });
    const upgrade = (req, socket, head) => service.handleUpgrade(req, socket, head);
    server.httpServer?.on('upgrade', upgrade);
    server.httpServer?.once('close', () => {
      server.httpServer?.off('upgrade', upgrade);
      service.close();
    });
  }

  return {
    name: 'lianshen-presentation-sync',
    configureServer: install,
    configurePreviewServer: install,
  };
}

export default defineConfig({
  base: './',
  plugins: [presentationSyncPlugin()],
  server: {
    host: '0.0.0.0',
    port: 7777,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 7777,
    strictPort: true,
  },
});
