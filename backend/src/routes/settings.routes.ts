import { Router, Request, Response, NextFunction } from 'express';
import { listPersonaPresets } from '../config/assistant-persona';
import { isLocalDevRoutesEnabled } from './calls.routes';
import {
  SettingsStore,
  SettingsValidationError,
  settingsRepository,
  validateSettingsPayload,
} from '../services/settings/settings-repository';

export interface SettingsRouterOptions {
  settingsStore?: SettingsStore;
  enabled?: boolean;
}

function listPublicPersonaPresets() {
  return listPersonaPresets().map((preset) => ({
    id: preset.id,
    displayName: preset.displayName,
  }));
}

export function createSettingsRouter(options: SettingsRouterOptions = {}): Router {
  const router = Router();
  const store = options.settingsStore ?? settingsRepository;
  const checkEnabled = () => options.enabled ?? isLocalDevRoutesEnabled();

  router.use((_req: Request, res: Response, next: NextFunction) => {
    if (!checkEnabled()) {
      res.status(404).json({
        success: false,
        error: {
          code: 'ENDPOINT_DISABLED',
          message: 'Settings API is only available in local development mode.',
        },
      });
      return;
    }
    next();
  });

  // GET /api/settings
  router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const settings = await store.getSettings();
      res.status(200).json({
        success: true,
        data: {
          settings,
          presets: listPublicPersonaPresets(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/settings
  router.put('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const validated = validateSettingsPayload(req.body);
      const settings = await store.updateSettings(validated);
      res.status(200).json({
        success: true,
        data: {
          settings,
          presets: listPublicPersonaPresets(),
        },
      });
    } catch (err) {
      if (err instanceof SettingsValidationError) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_SETTINGS',
            message: err.message,
          },
        });
        return;
      }
      next(err);
    }
  });

  return router;
}

export const settingsRouter = createSettingsRouter();
