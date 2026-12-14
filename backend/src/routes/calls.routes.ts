import { Router, Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { CallStore, callRepository } from '../services/calls/call-repository';

export interface CallsRouterOptions {
  /** Development-only guard until authentication is added (default: development/test). */
  enabled?: boolean;
  /** Optional CallStore override for offline tests. */
  callStore?: CallStore;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sendJsonError(
  res: Response,
  statusCode: number,
  code: string,
  message: string
): void {
  res.status(statusCode).json({
    success: false,
    error: { code, message },
  });
}

function validateCallIdParam(callId: string | undefined): string | null {
  if (!callId || callId.length > 64 || !UUID_REGEX.test(callId)) {
    return null;
  }
  return callId;
}

export function isLocalDevRoutesEnabled(): boolean {
  return env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
}

/**
 * Builds the V3/V4 saved conversations API router used by CallSathi's dashboard.
 */
export function createCallsRouter(options: CallsRouterOptions = {}): Router {
  const router = Router();
  const isEnabled = options.enabled ?? isLocalDevRoutesEnabled();
  const store = options.callStore ?? callRepository;

  // Enforce development-only local scope until user authentication exists
  router.use((_req: Request, res: Response, next: NextFunction) => {
    if (!isEnabled) {
      sendJsonError(
        res,
        404,
        'NOT_FOUND',
        'Calls API is disabled outside local development mode.'
      );
      return;
    }
    next();
  });

  // GET /api/calls?limit=20&cursor=...
  router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      let limit = 20;
      if (req.query.limit !== undefined) {
        const raw = String(req.query.limit).trim();
        if (!/^\d+$/.test(raw)) {
          sendJsonError(res, 400, 'INVALID_QUERY', 'Query parameter "limit" must be an integer between 1 and 100.');
          return;
        }
        limit = Number(raw);
        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
          sendJsonError(res, 400, 'INVALID_QUERY', 'Query parameter "limit" must be between 1 and 100.');
          return;
        }
      }

      let cursor: string | undefined;
      if (req.query.cursor !== undefined) {
        const rawCursor = String(req.query.cursor).trim();
        if (!rawCursor || rawCursor.length > 512) {
          sendJsonError(res, 400, 'INVALID_QUERY', 'Query parameter "cursor" is invalid.');
          return;
        }
        cursor = rawCursor;
      }

      let result;
      try {
        result = await store.listCalls(limit, cursor);
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('Invalid pagination cursor')) {
          sendJsonError(res, 400, 'INVALID_CURSOR', err.message);
          return;
        }
        throw err;
      }

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/calls/:callId
  router.get('/:callId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawId = Array.isArray(req.params.callId) ? req.params.callId[0] : req.params.callId;
      const callId = validateCallIdParam(rawId);
      if (!callId) {
        sendJsonError(res, 400, 'INVALID_CALL_ID', 'Invalid callId parameter; expected a UUID.');
        return;
      }

      const call = await store.getCallById(callId);
      if (!call) {
        sendJsonError(res, 404, 'CALL_NOT_FOUND', `Call "${callId}" was not found.`);
        return;
      }

      res.status(200).json({
        success: true,
        data: { call },
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/calls/:callId/transcript
  router.get('/:callId/transcript', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawId = Array.isArray(req.params.callId) ? req.params.callId[0] : req.params.callId;
      const callId = validateCallIdParam(rawId);
      if (!callId) {
        sendJsonError(res, 400, 'INVALID_CALL_ID', 'Invalid callId parameter; expected a UUID.');
        return;
      }

      const call = await store.getCallById(callId);
      if (!call) {
        sendJsonError(res, 404, 'CALL_NOT_FOUND', `Call "${callId}" was not found.`);
        return;
      }

      const entries = await store.getCallTranscript(callId);
      res.status(200).json({
        success: true,
        data: {
          callId,
          transcriptState: call.transcriptState,
          entries,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/calls/:callId/audio/:track (caller | assistant)
  const serveTrack = (track: 'caller' | 'assistant') => {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const rawId = Array.isArray(req.params.callId) ? req.params.callId[0] : req.params.callId;
        const callId = validateCallIdParam(rawId);
        if (!callId) {
          sendJsonError(res, 400, 'INVALID_CALL_ID', 'Invalid callId parameter; expected a UUID.');
          return;
        }

        const call = await store.getCallById(callId);
        if (!call) {
          sendJsonError(res, 404, 'CALL_NOT_FOUND', `Call "${callId}" was not found.`);
          return;
        }

        const audioMeta = track === 'caller' ? call.callerAudio : call.assistantAudio;
        if (audioMeta.state !== 'ready' || !audioMeta.fileId) {
          sendJsonError(
            res,
            404,
            'RECORDING_NOT_FOUND',
            `No ${track} recording is available for call "${callId}" (state: ${audioMeta.state}).`
          );
          return;
        }

        const download = await store.openAudioDownload(audioMeta.fileId);
        if (!download) {
          sendJsonError(
            res,
            404,
            'RECORDING_NOT_FOUND',
            `Stored ${track} audio file for call "${callId}" could not be found.`
          );
          return;
        }

        res.status(200);
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('Content-Length', String(download.length));
        res.setHeader(
          'Content-Disposition',
          `inline; filename="${callId}-${track}.wav"`
        );

        download.stream.once('error', (streamErr) => {
          if (!res.headersSent) {
            next(streamErr);
          } else {
            res.destroy(streamErr instanceof Error ? streamErr : undefined);
          }
        });

        res.once('close', () => {
          if (typeof (download.stream as unknown as { destroy?: () => void }).destroy === 'function') {
            (download.stream as unknown as { destroy: () => void }).destroy();
          }
        });

        download.stream.pipe(res);
      } catch (err) {
        next(err);
      }
    };
  };

  router.get('/:callId/audio/caller', serveTrack('caller'));
  router.get('/:callId/audio/assistant', serveTrack('assistant'));

  // DELETE /api/calls/:callId
  router.delete('/:callId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawId = Array.isArray(req.params.callId) ? req.params.callId[0] : req.params.callId;
      const callId = validateCallIdParam(rawId);
      if (!callId) {
        sendJsonError(res, 400, 'INVALID_CALL_ID', 'Invalid callId parameter; expected a UUID.');
        return;
      }

      if (typeof store.deleteCall !== 'function') {
        sendJsonError(res, 501, 'NOT_IMPLEMENTED', 'Call deletion is not supported by the active store.');
        return;
      }

      const deleted = await store.deleteCall(callId);
      if (!deleted) {
        sendJsonError(res, 404, 'CALL_NOT_FOUND', `Call "${callId}" was not found.`);
        return;
      }

      res.status(200).json({
        success: true,
        data: { deleted: true, callId },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export const callsRouter = createCallsRouter();
