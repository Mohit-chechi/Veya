import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ClinicAuth } from './auth';
import { ClinicService } from './clinic-service';
import { CompanionService, CompanionStore, MongoCompanionStore } from './companion';
import { Actor } from './types';

const text = (max = 500) => z.string().trim().max(max);
const id = text(100).min(1);
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const createConcernSchema = z
    .object({
        patientId: id,
        regionTag: text(60).min(1),
        description: text(1000).min(3),
        onsetDate: z.string().regex(dateRegex).optional(),
        patientReportedSeverity: z.enum(['mild', 'moderate', 'severe']).optional(),
        pattern: z.enum(['occasional', 'recurring', 'constant']).optional(),
        sharedWithDoctorIds: z.array(id).max(10).optional(),
    })
    .strict();

const updateConcernSchema = z
    .object({
        description: text(1000).min(3).optional(),
        onsetDate: z.string().regex(dateRegex).nullable().optional(),
        patientReportedSeverity: z.enum(['mild', 'moderate', 'severe']).nullable().optional(),
        pattern: z.enum(['occasional', 'recurring', 'constant']).nullable().optional(),
        status: z.enum(['open', 'resolved']).optional(),
        sharedWithDoctorIds: z.array(id).max(10).optional(),
    })
    .strict();

const profileSchema = z
    .object({
        preferredLanguage: z.enum(['en', 'hi-Latn', 'hi']).optional(),
        emergencyContactName: text(80).nullable().optional(),
        emergencyContactPhone: text(30).nullable().optional(),
        inAppReminders: z.boolean().optional(),
    })
    .strict();

export function createCompanionRouter(
    service: ClinicService,
    auth: ClinicAuth,
    store: CompanionStore = new MongoCompanionStore()
) {
    const companion = new CompanionService(service, store);
    const router = Router();
    const run =
        (fn: (req: Request, res: Response, a: Actor) => Promise<unknown>) =>
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const actor = await auth.ensure(req, res);
                const data = await fn(req, res, actor);
                res.json({ success: true, data });
            } catch (e) {
                next(e);
            }
        };

    router.get(
        '/concerns',
        run(async (req, _res, a) =>
            companion.listConcerns(a, {
                patientId: typeof req.query.patientId === 'string' ? req.query.patientId.slice(0, 100) : undefined,
                regionTag: typeof req.query.regionTag === 'string' ? req.query.regionTag.slice(0, 60) : undefined,
            })
        )
    );
    router.post('/concerns', run(async (req, _res, a) => companion.createConcern(a, createConcernSchema.parse(req.body))));
    router.patch(
        '/concerns/:id',
        run(async (req, _res, a) => companion.updateConcern(a, req.params.id, updateConcernSchema.parse(req.body)))
    );
    router.delete('/concerns/:id', run(async (req, _res, a) => companion.deleteConcern(a, req.params.id)));
    router.get('/health-history', run(async (_req, _res, a) => companion.healthHistory(a)));
    router.get('/doctors', run(async (_req, _res, a) => companion.myDoctors(a)));
    router.get('/profile', run(async (_req, _res, a) => companion.getProfile(a)));
    router.patch('/profile', run(async (req, _res, a) => companion.saveProfile(a, profileSchema.parse(req.body))));
    router.get('/privacy', run(async (_req, _res, a) => companion.privacySummary(a)));
    router.get('/notifications', run(async (_req, _res, a) => companion.notifications(a)));

    return router;
}
