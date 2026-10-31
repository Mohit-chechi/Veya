import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

interface HttpError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
  body?: unknown;
}

export const errorHandler = (
  err: HttpError,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // Respect errors after response headers have already been sent
  if (res.headersSent) {
    return next(err);
  }

  const requestId = res.getHeader('X-Request-Id') || (req as unknown as { id?: string }).id;

  // Malformed JSON (body-parser entity.parse.failed / 400 SyntaxError)
  if (
    err.type === 'entity.parse.failed' ||
    (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400) && 'body' in err)
  ) {
    logger.warn({ requestId, err: err.message }, 'Malformed JSON received');
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON in request body',
      },
    });
    return;
  }

  // Oversized request bodies (body-parser entity.too.large / 413)
  if (err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413) {
    logger.warn({ requestId, err: err.message }, 'Oversized request payload received');
    res.status(413).json({
      success: false,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds the 100 KB limit',
      },
    });
    return;
  }

  // Unexpected failures: 500 / INTERNAL_SERVER_ERROR
  // Do not expose stack traces, filesystem paths, or internal exception messages in responses.
  // Log unexpected errors server-side with structured Pino logs.
  logger.error(
    {
      requestId,
      err: {
        name: err.name,
        message: err.message,
        stack: err.stack,
      },
      method: req.method,
      path: req.path,
    },
    'Internal server error occurred'
  );

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal server error occurred',
    },
  });
};
