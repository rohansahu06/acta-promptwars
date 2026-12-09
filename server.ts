import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/src/app.js';
import { config } from './server/src/config/env.js';
import { attachLiveVoiceServer } from './server/src/services/live.service.js';
import { logEvent } from './server/src/utils/logger.js';

async function bootstrap(): Promise<void> {
  const app = createApp();
  const httpServer = http.createServer(app);

  attachLiveVoiceServer(httpServer);

  if (config.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(config.port, '0.0.0.0', () => {
    logEvent('INFO', 'server_started', {
      port: config.port,
      nodeEnv: config.nodeEnv,
      model: config.geminiModel,
      liveModel: 'gemini-4-live',
      geminiConfigured: Boolean(config.geminiApiKey),
    });
  });
}

bootstrap().catch((err) => {
  logEvent('ERROR', 'server_bootstrap_failed', {
    message: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
