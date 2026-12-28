import { serve } from '@hono/node-server';
import { app } from './app.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { startIndexer, stopIndexer } from './indexer/poller.js';
import { closeDb } from './db/client.js';
import { startClaimer, stopClaimer } from './claimer/poller.js';
import {
  startAutoReleaseWorker,
  stopAutoReleaseWorker,
} from './workers/autoRelease.js';

const port = config.PORT;

logger.info(
  {
    port,
    env: config.NODE_ENV,
    amanaCoreId: config.AMANA_CORE_ID,
  },
  'Starting Amana relayer'
);

serve(
  {
    fetch: app.fetch,
    port,
    hostname: '0.0.0.0',
  },
  (info) => {
    logger.info(`Listening on http://0.0.0.0:${info.port}`);
    if (config.DATABASE_URL) {
      startIndexer();
      if (config.DATABASE_URL && config.RELAYER_SECRET_KEY) {
        startClaimer();
        if (
          config.DATABASE_URL &&
          config.RELAYER_SECRET_KEY &&
          config.CLAIM_SECRET_ENCRYPTION_KEY &&
          config.PRIVATE_GEMINI_API_KEY
        ) {
          startAutoReleaseWorker();
        } else {
          logger.warn(
            'Auto-release worker not started (need DB + RELAYER_SECRET_KEY + CLAIM_SECRET_ENCRYPTION_KEY + PRIVATE_GEMINI_API_KEY)'
          );
        }
      } else {
        logger.warn('Claimer not started (need DATABASE_URL + RELAYER_SECRET_KEY)');
      }
    } else {
      logger.warn('DATABASE_URL missing — indexer not started');
    }
  }
);

async function shutdown() {
  logger.info('Shutting down…');
  stopIndexer();
  stopClaimer();
  stopAutoReleaseWorker();
  await closeDb();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());