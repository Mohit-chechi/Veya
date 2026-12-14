import { Server } from 'node:http';
import { app } from './app';
import { env } from './config/env';
import { logger } from './utils/logger';
import { sessionGateway } from './services/session/session-gateway';
import { closeDatabase } from './services/db/mongo-client';
import { closeClinicDatabase } from './services/clinic/store';

let server: Server;

try {
  server = app.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        env: env.NODE_ENV,
        origin: env.FRONTEND_ORIGIN,
      },
      `Server running on port ${env.PORT} in ${env.NODE_ENV} mode`
    );
  });

  // Attach WebSocket session gateway for /ws/session
  sessionGateway.attachToServer(server);

  server.on('error', (err: Error) => {
    logger.fatal({ err }, 'Server encountered a fatal error');
    process.exit(1);
  });
} catch (err) {
  logger.fatal({ err }, 'Failed to initialize server');
  process.exit(1);
}

let isShuttingDown = false;

const gracefulShutdown = async (signal: string): Promise<void> => {
  if (isShuttingDown) {
    logger.warn({ signal }, 'Shutdown already in progress');
    return;
  }
  isShuttingDown = true;

  logger.info({ signal }, `${signal} received. Initiating graceful shutdown...`);

  // Force termination after 10 seconds if existing requests do not finish
  const forceTimer = setTimeout(() => {
    logger.error('Graceful shutdown timeout exceeded (10s). Forcing termination.');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    // Close WebSocket gateway with bounded grace period (finalizing any active conversations)
    await sessionGateway.close(1500);
  } catch (err) {
    logger.error({ err }, 'Error closing WebSocket gateway during shutdown');
  }

  try {
    await closeDatabase();
    await closeClinicDatabase();
  } catch (err) {
    logger.error({ err }, 'Error closing MongoDB client during shutdown');
  }

  // Stop accepting new connections and close the server gracefully
  server.close((err) => {
    clearTimeout(forceTimer);
    if (err) {
      logger.error({ err }, 'Error during server shutdown');
      process.exit(1);
    }
    logger.info('Server closed gracefully. Exiting process.');
    process.exit(0);
  });
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('uncaughtException', (err: Error) => {
  logger.fatal({ err }, 'Uncaught exception occurred');
  process.exit(1);
});

process.on('unhandledRejection', (reason: unknown) => {
  logger.fatal({ reason }, 'Unhandled rejection occurred');
  process.exit(1);
});
