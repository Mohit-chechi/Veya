import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { Express, Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler } from './middleware/error-handler';
import { notFoundHandler } from './middleware/not-found';
import { healthRouter } from './routes/health.routes';
import { callsRouter } from './routes/calls.routes';
import { settingsRouter } from './routes/settings.routes';
import { logger } from './utils/logger';
import { clinicRouter } from './routes/clinic/clinic.routes';

export const app: Express = express();

// Trust first reverse-proxy hop in production (or when explicitly enabled) so req.ip rate limiting is accurate
if (env.NODE_ENV === 'production' || process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1);
}

// Security headers
app.use(helmet());

// CORS configuration restricted to exact allowed frontend origin
app.use(
  cors({
    origin: env.FRONTEND_ORIGIN,
    credentials: true,
  })
);

// Body parsing with 100 KB payload limit
app.use(express.json({ limit: '100kb' }));

// Structured request logging middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  const requestId = randomUUID();
  res.setHeader('X-Request-Id', requestId);
  (req as unknown as { id?: string }).id = requestId;

  const startNs = process.hrtime.bigint();
  let logged = false;

  const logResponse = () => {
    if (logged) return;
    logged = true;

    const elapsedNs = process.hrtime.bigint() - startNs;
    const durationMs = Number(elapsedNs) / 1_000_000;

    // Structured logging: avoid bodies, auth headers, cookies, sensitive query params
    logger.info(
      {
        requestId,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      },
      'HTTP request completed'
    );
  };

  res.on('finish', logResponse);
  res.on('close', logResponse);

  next();
});

// API routes
app.use('/api', healthRouter);
// Gate unauthenticated legacy CallSathi routes out of production unless explicitly enabled
if (env.NODE_ENV !== 'production' || process.env.ENABLE_LEGACY_CALLSATHI === 'true') {
  app.use('/api/calls', callsRouter);
  app.use('/api/settings', settingsRouter);
}
app.use('/api/clinic', clinicRouter);

// 404 handler for unknown routes
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);
