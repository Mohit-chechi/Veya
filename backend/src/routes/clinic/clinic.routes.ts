import { randomUUID } from 'node:crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ClinicAuth, clinicAuth } from '../../services/clinic/auth';
import { ClinicService, clinicService, staff, appointmentView } from '../../services/clinic/clinic-service';
import { Actor, ClinicError, ClinicConfig, Role } from '../../services/clinic/types';
import { env } from '../../config/env';
import { conversationalBookingTurn } from '../../services/clinic/conversation';
import { createPatientGrantRouter } from '../../services/clinic/patient-grants';
import { createCompanionRouter } from '../../services/clinic/companion.routes';
import {
    assertCanManageStaff,
    defaultStaffAccountStore,
    hashPassword,
    listAllStaffSummaries,
    sanitizeStaffAccount,
    staffIdForEmail,
    type StaffAccountStore,
} from '../../services/clinic/staff-accounts';
import { CLINIC_ID } from '../../services/clinic/defaults';
const text = (max = 500) => z.string().trim().max(max);
const id = text(100).min(1);
const key = text(100).min(8);
const visit = z.enum(['consultation', 'follow_up']);
const category = z.enum(['scheduling', 'billing', 'records', 'clinical', 'complaint']);
const status = z.enum(['confirmed', 'arrived', 'in_consultation', 'completed', 'cancelled', 'no_show']);
const requestStatus = z.enum(['received', 'assigned', 'in_progress', 'waiting_patient', 'waiting_clinic', 'resolved', 'contact_attempted', 'completed']);
const patch = z.object({ doctorId: id.optional(), date: text(10).optional(), visitType: visit.optional(), slot: text(30).optional(), patientId: text(100).optional(), patientName: text(80).optional(), patientAge: z.number().int().min(0).max(120).nullable().optional(), ageSkipped: z.boolean().optional(), concern: text(700).optional(), bodyAreas: z.array(text(60)).max(8).optional(), intakeApproved: z.boolean().optional(), source: z.enum(['reception', 'walk_in']).optional() }).strict();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const doctor = z.object({ id, name: text(80).min(1), initials: text(5), specialty: text(80), qualifications: text(100), bio: text(700), experience: z.number().int().min(0).max(80), languages: z.array(text(30)).max(8), color: z.string().regex(/^#[a-fA-F0-9]{6}$/), fees: z.object({ consultation: z.number().min(0).max(100000), follow_up: z.number().min(0).max(100000) }), durations: z.object({ consultation: z.number().int().min(15).max(120).multipleOf(15), follow_up: z.number().int().min(15).max(120).multipleOf(15) }), days: z.array(z.number().int().min(0).max(6)).max(7), hours: z.array(z.object({ start: time, end: time }).refine(h => h.start < h.end, 'Opening time must precede closing time')).max(4), active: z.boolean(), demo: z.boolean().optional() }).strict();
const configSchema = z.object({ id, name: text(80).min(1), tagline: text(160), address: text(400), phone: text(40), email: text(100), timezone: z.literal('Asia/Kolkata'), hoursLabel: text(150), doctors: z.array(doctor).min(1).max(50), holidays: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(100), bookingWindowDays: z.number().int().min(1).max(90), cancellationHours: z.number().min(0).max(72), responseHours: z.number().min(1).max(168), languages: z.array(text(30)).max(10), bodyAreas: z.array(text(60)).max(30), faqs: z.array(z.object({ question: text(200), answer: text(1000) })).max(30), immediateHelp: text(1000).min(30), demo: z.boolean() }).strict().refine(c => new Set(c.doctors.map(d => d.id)).size === c.doctors.length, 'Doctor IDs must be unique');
export function createClinicRouter(
    service: ClinicService = clinicService,
    auth: ClinicAuth = clinicAuth,
    staffAccounts: StaffAccountStore = auth.staffStore ?? defaultStaffAccountStore
) {
    const router = Router();
    const attempts = new Map<string, {
        count: number;
        at: number;
    }>();
    const contactAttempts = new Map<string, { count: number; windowAt: number; lastAt: number }>();
    router.use((req, _res, next) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin !== env.FRONTEND_ORIGIN)
        return next(new ClinicError(403, 'ORIGIN_DENIED', 'Use the clinic website to perform this action.')); next(); });
    const actor = async (req: Request, res: Response) => auth.ensure(req, res);
    const run = (fn: (req: Request, res: Response, a: Actor) => Promise<unknown>) => async (req: Request, res: Response, next: NextFunction) => { try {
        const data = await fn(req, res, await actor(req, res));
        res.json({ success: true, data });
    }
    catch (e) {
        next(e);
    } };
    const limit = (req: Request) => {
        const nowMs = Date.now();
        const k = req.ip || 'unknown';
        const record = attempts.get(k);
        const current = record && nowMs - record.at < 600000 ? record : { count: 0, at: nowMs };
        current.count++;
        attempts.delete(k);
        attempts.set(k, current);
        if (attempts.size > 5000) {
            for (const [ip, entry] of attempts) {
                if (nowMs - entry.at >= 600000) attempts.delete(ip);
            }
            while (attempts.size > 5000) {
                const oldest = attempts.keys().next().value;
                if (oldest === undefined) break;
                attempts.delete(oldest);
            }
        }
        if (current.count > 20)
            throw new ClinicError(429, 'TOO_MANY_ATTEMPTS', 'Please wait before trying verification again.');
    };
    const limitContact = (contact: string) => {
        const nowMs = Date.now();
        const k = contact.trim().toLowerCase();
        const prev = contactAttempts.get(k);
        const current = prev && nowMs - prev.windowAt < 600000 ? prev : { count: 0, windowAt: nowMs, lastAt: 0 };
        if (current.lastAt && nowMs - current.lastAt < 25000 && !auth.demo)
            throw new ClinicError(429, 'CODE_COOLDOWN', 'Wait a moment before requesting another verification code.');
        current.count++;
        current.lastAt = nowMs;
        contactAttempts.delete(k);
        contactAttempts.set(k, current);
        if (contactAttempts.size > 5000) {
            for (const [email, entry] of contactAttempts) {
                if (nowMs - entry.windowAt >= 600000) contactAttempts.delete(email);
            }
            while (contactAttempts.size > 5000) {
                const oldest = contactAttempts.keys().next().value;
                if (oldest === undefined) break;
                contactAttempts.delete(oldest);
            }
        }
        if (current.count > 5)
            throw new ClinicError(429, 'TOO_MANY_ATTEMPTS', 'Too many codes requested for this email. Please wait 10 minutes.');
    };
    const filter = (req: Request) => Object.fromEntries(Object.entries(req.query).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, String(v).slice(0, 200)]));
    router.post('/assistant/request-session', run(async (_req, _res, actor) => {
        if (actor.kind !== 'patient') throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Verify your contact before starting private support.');
        return service.createDraft(actor, undefined, false, 'request');
    }));
    router.post('/assistant/conversation-turn', run(async (req, _res, actor) => {
        const input = z.object({ draftId: id, version: z.number().int().nonnegative(), text: text(1000).min(1) }).strict().parse(req.body);
        return conversationalBookingTurn(service, actor, input.draftId, input.version, input.text);
    }));
    router.use('/patients', createPatientGrantRouter(service, auth));
    router.use('/companion', createCompanionRouter(service, auth));
    router.get('/config', async (_req, res, next) => { try {
        res.json({ success: true, data: await service.config() });
    }
    catch (e) {
        next(e);
    } });
    router.get('/session', run(async (_req, _res, a) => ({ actor: a, demoAuth: auth.demo })));
    router.post('/auth/code', run(async (req, res) => { limit(req); const data = z.object({ contact: z.string().email().max(100) }).strict().parse(req.body); limitContact(data.contact); return auth.startChallenge(req, res, data.contact); }));
    router.post('/auth/verify', run(async (req, res) => { limit(req); const data = z.object({ challengeId: id, code: z.string().regex(/^\d{6}$/) }).strict().parse(req.body); const result = await auth.verify(req, res, data.challengeId, data.code); await service.adoptDrafts(result.previousOwnerId, result.actor); return { actor: result.actor }; }));
    router.post('/auth/staff', async (req, res, next) => {
        try {
            limit(req);
            const data = z.object({ email: z.string().email().max(100), password: z.string().min(1).max(200) }).strict().parse(req.body);
            res.json({ success: true, data: { actor: await auth.signIn(req, res, data.email, data.password) } });
        } catch (e) {
            next(e);
        }
    });
    router.post('/auth/sign-out', run(async (req, res) => { await auth.signOut(req, res); return { signedOut: true }; }));
    router.get('/slots', run(async (req) => { const data = z.object({ doctorId: id, date: text(10), visitType: visit }).parse(req.query); return service.availability(data.doctorId, data.date, data.visitType); }));
    router.get('/patients', run(async (req, _res, a) => service.patients(a, filter(req).search)));
    router.post('/patients', run(async (req, _res, a) => { const data = z.object({ name: text(80).min(2), contact: text(100).optional() }).strict().parse(req.body); return service.createPatient(a, data.name, data.contact); }));
    router.get('/patients/:id', run(async (req, _res, a) => {
        const result = await service.patientHistory(a, req.params.id);
        if (a.kind === 'staff') {
            void service.recordView(a, req.params.id, true).catch(() => {});
        }
        return result;
    }));
    router.get('/drafts/current', run(async (_req, _res, a) => service.latestDraft(a)));
    router.post('/drafts', run(async (req, _res, a) => { const data = z.object({ doctorId: id.optional(), reception: z.boolean().optional() }).strict().parse(req.body); return service.createDraft(a, data.doctorId, data.reception); }));
    router.get('/drafts/:id', run(async (req, _res, a) => service.draft(a, req.params.id)));
    router.patch('/drafts/:id', run(async (req, _res, a) => { const data = z.object({ version: z.number().int().min(0), patch }).strict().parse(req.body); return service.patchDraft(a, req.params.id, data.version, data.patch); }));
    router.post('/drafts/:id/acknowledge-help', run(async (req, _res, a) => { z.object({ acknowledged: z.literal(true) }).strict().parse(req.body); return service.acknowledgeImmediateHelp(a, req.params.id); }));
    router.post('/drafts/:id/review', run(async (req, _res, a) => service.review(a, req.params.id)));
    router.post('/drafts/:id/confirm', run(async (req, _res, a) => { const data = z.object({ token: id, key, confirmed: z.boolean() }).strict().parse(req.body); return appointmentView(await service.confirm(a, req.params.id, data.token, data.key, data.confirmed), a); }));
    router.get('/appointments', run(async (req, _res, a) => service.appointments(a, filter(req))));
    router.get('/appointments/:id', run(async (req, _res, a) => service.appointment(a, req.params.id)));
    router.post('/appointments/:id/change', run(async (req, _res, a) => { const data = z.object({ action: z.enum(['cancel', 'reschedule', 'status']), key, details: z.object({ version: z.number().int().min(0), confirmed: z.boolean(), doctorId: id.optional(), date: text(10).optional(), slot: text(30).optional(), status: status.optional() }).strict() }).strict().parse(req.body); return appointmentView(await service.changeAppointment(a, req.params.id, data.action, data.key, data.details), a); }));
    router.get('/requests', run(async (req, _res, a) => service.requests(a, filter(req))));
    router.post('/requests', run(async (req, _res, a) => { const data = z.object({ key, data: z.object({ patientId: id, appointmentId: id.optional(), category, summary: text(1500).min(5), desiredResolution: text(700), replyChannel: text(80), amount: z.number().min(0).max(1000000).optional(), confirmed: z.boolean() }).strict() }).strict().parse(req.body); return service.createRequest(a, data.key, data.data); }));
    router.get('/requests/:id', run(async (req, _res, a) => service.request(a, req.params.id)));
    router.post('/requests/:id/update', run(async (req, _res, a) => { const data = z.object({ key, data: z.object({ version: z.number().int().min(0), text: text(1500).optional(), private: z.boolean().optional(), status: requestStatus.optional(), assign: z.boolean().optional(), nextAction: text(300).optional(), reopen: z.boolean().optional() }).strict() }).strict().parse(req.body); return service.updateRequest(a, req.params.id, data.key, data.data); }));
    router.put('/config', run(async (req, _res, a) => service.updateConfig(a, configSchema.parse(req.body) as ClinicConfig)));
    router.get('/overview', run(async (req, _res, a) => service.overview(a, filter(req).date)));
    router.get('/analytics', run(async (req, _res, a) => service.analytics(a, filter(req))));
    router.get('/staff', run(async (req, _res, a) => {
        assertCanManageStaff(a);
        const f = filter(req);
        const [accounts, cfg, overviewData] = await Promise.all([
            listAllStaffSummaries(staffAccounts, auth.demo),
            service.config(),
            service.overview(a, f.date),
        ]);
        const filtered = accounts.filter(acc => {
            if (f.role && acc.role !== f.role) return false;
            if (f.status && acc.status !== f.status) return false;
            if (f.search && !`${acc.name} ${acc.email} ${acc.role}`.toLowerCase().includes(f.search.toLowerCase())) return false;
            return true;
        });
        const workloadByDoctor = new Map(overviewData.doctorWorkload.map(w => [w.doctorId, w]));
        return {
            stats: {
                total: accounts.length,
                active: accounts.filter(acc => acc.status === 'active').length,
                inactive: accounts.filter(acc => acc.status === 'inactive').length,
                managed: accounts.filter(acc => acc.source === 'managed').length,
                doctorsActive: cfg.doctors.filter(d => d.active).length,
                doctorsWorkingToday: overviewData.doctorWorkload.filter(w => w.workingToday).length,
            },
            accounts: filtered.map(acc => ({
                ...acc,
                ...(acc.doctorId && workloadByDoctor.has(acc.doctorId)
                    ? { workloadToday: workloadByDoctor.get(acc.doctorId) }
                    : {}),
            })),
            doctors: overviewData.doctorWorkload,
            currentActorId: a.id,
        };
    }));
    router.get('/staff/:id', run(async (req, _res, a) => {
        assertCanManageStaff(a);
        const accounts = await listAllStaffSummaries(staffAccounts, auth.demo);
        const found = accounts.find(acc => acc.id === req.params.id);
        if (!found) throw new ClinicError(404, 'NOT_FOUND', 'Staff account not found.');
        const events = await staffAccounts.listStaffAudit(CLINIC_ID, [found.id]);
        const overviewData = await service.overview(a);
        const workload = found.doctorId ? overviewData.doctorWorkload.find(w => w.doctorId === found.doctorId) : undefined;
        return { account: found, workloadToday: workload, recentActivity: events };
    }));
    router.post('/staff', run(async (req, _res, a) => {
        assertCanManageStaff(a);
        const input = z.object({
            name: text(80).min(2),
            email: z.string().trim().email().max(100),
            role: z.enum(['reception', 'clinical', 'billing', 'records', 'manager']),
            doctorId: id.optional(),
            password: z.string().min(10).max(200).refine(s => s.trim().length >= 10, 'Password must contain at least 10 non-space characters.'),
        }).strict().parse(req.body);
        const normalizedEmail = input.email.toLowerCase();
        const cfg = await service.config();
        let doctorId: string | undefined;
        if (input.role === 'clinical') {
            doctorId = input.doctorId;
            if (!doctorId || !cfg.doctors.some(d => d.id === doctorId && d.active)) {
                throw new ClinicError(400, 'DOCTOR_REQUIRED', 'Assign clinical staff to an active clinic doctor.');
            }
        }
        const existing = await staffAccounts.findByEmail(CLINIC_ID, normalizedEmail);
        if (existing) throw new ClinicError(409, 'EMAIL_EXISTS', 'A managed staff account with this email already exists.');
        const staffId = staffIdForEmail(normalizedEmail);
        const { salt, passwordHash } = hashPassword(input.password);
        const nowIso = new Date().toISOString();
        const record = {
            _id: staffId,
            id: staffId,
            clinicId: CLINIC_ID,
            email: normalizedEmail,
            name: input.name,
            role: input.role as Role,
            ...(doctorId ? { doctorId } : {}),
            status: 'active' as const,
            salt,
            passwordHash,
            createdAt: nowIso,
            updatedAt: nowIso,
            createdBy: a.id,
        };
        await staffAccounts.save(record);
        await staffAccounts.appendAudit({
            id: randomUUID(),
            type: 'staff_created',
            at: nowIso,
            actorId: a.id,
            recordId: staffId,
            reason: `role:${input.role}`,
        });
        return sanitizeStaffAccount(record);
    }));
    router.patch('/staff/:id', run(async (req, _res, a) => {
        assertCanManageStaff(a);
        const input = z.object({
            name: text(80).min(2).optional(),
            role: z.enum(['reception', 'clinical', 'billing', 'records', 'manager']).optional(),
            doctorId: id.nullable().optional(),
            password: z.string().min(10).max(200).refine(s => s.trim().length >= 10, 'Password must contain at least 10 non-space characters.').optional(),
        }).strict().parse(req.body);
        let existing = await staffAccounts.findById(CLINIC_ID, req.params.id);
        if (!existing) {
            throw new ClinicError(404, 'NOT_MANAGED', 'Only managed database staff accounts can be edited here. Demo/env accounts are configured via environment.');
        }
        const nextRole = (input.role ?? existing.role) as Role;
        if (existing.id === a.id && existing.role === 'manager' && nextRole !== 'manager') {
            throw new ClinicError(409, 'CANNOT_DEMOTE_SELF', 'You cannot remove your own manager role.');
        }
        const all = await listAllStaffSummaries(staffAccounts, auth.demo);
        const activeManagers = all.filter(acc => acc.role === 'manager' && acc.status === 'active');
        if (existing.role === 'manager' && nextRole !== 'manager' && activeManagers.length <= 1) {
            throw new ClinicError(409, 'LAST_MANAGER', 'At least one active manager account is required.');
        }
        const cfg = await service.config();
        let nextDoctorId = input.doctorId === null ? undefined : input.doctorId ?? existing.doctorId;
        if (nextRole === 'clinical') {
            if (!nextDoctorId || !cfg.doctors.some(d => d.id === nextDoctorId && d.active)) {
                throw new ClinicError(400, 'DOCTOR_REQUIRED', 'Assign clinical staff to an active clinic doctor.');
            }
        } else {
            nextDoctorId = undefined;
        }
        const creds = input.password ? hashPassword(input.password) : { salt: existing.salt, passwordHash: existing.passwordHash };
        const nowIso = new Date().toISOString();
        const updated = {
            ...existing,
            name: input.name ?? existing.name,
            role: nextRole,
            salt: creds.salt,
            passwordHash: creds.passwordHash,
            updatedAt: nowIso,
        };
        if (nextDoctorId) updated.doctorId = nextDoctorId;
        else delete updated.doctorId;
        await staffAccounts.save(updated);
        if (input.password || nextRole !== existing.role || nextDoctorId !== existing.doctorId) {
            await auth.store.deleteSessionsByActor(updated.id);
        }
        await staffAccounts.appendAudit({
            id: randomUUID(),
            type: 'staff_updated',
            at: nowIso,
            actorId: a.id,
            recordId: updated.id,
            reason: `role:${nextRole}${input.password ? ',password_reset' : ''}`,
        });
        return sanitizeStaffAccount(updated);
    }));
    router.post('/staff/:id/status', run(async (req, _res, a) => {
        assertCanManageStaff(a);
        const input = z.object({ status: z.enum(['active', 'inactive']) }).strict().parse(req.body);
        const existing = await staffAccounts.findById(CLINIC_ID, req.params.id);
        if (!existing) {
            throw new ClinicError(404, 'NOT_MANAGED', 'Only managed database staff accounts can be activated or deactivated here.');
        }
        if (input.status === 'inactive') {
            if (existing.id === a.id) {
                throw new ClinicError(409, 'CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own active manager account.');
            }
            const all = await listAllStaffSummaries(staffAccounts, auth.demo);
            const activeManagers = all.filter(acc => acc.role === 'manager' && acc.status === 'active');
            if (existing.role === 'manager' && activeManagers.length <= 1) {
                throw new ClinicError(409, 'LAST_MANAGER', 'At least one active manager account is required.');
            }
        }
        const nowIso = new Date().toISOString();
        const updated = { ...existing, status: input.status, updatedAt: nowIso };
        await staffAccounts.save(updated);
        if (input.status === 'inactive') {
            await auth.store.deleteSessionsByActor(updated.id);
        }
        await staffAccounts.appendAudit({
            id: randomUUID(),
            type: input.status === 'active' ? 'staff_activated' : 'staff_deactivated',
            at: nowIso,
            actorId: a.id,
            recordId: updated.id,
            reason: `status:${input.status}`,
        });
        return sanitizeStaffAccount(updated);
    }));
    router.get('/events', run(async (req, _res, a) => service.eventRecords(a, filter(req))));
    router.post('/events', run(async (req, _res, a) => { const data = z.object({ type: z.enum(['manual_switch', 'voice_started', 'voice_failed', 'ai_handoff', 'no_availability']), recordId: id, reason: z.enum(['technical', 'patient_choice', 'clinical', 'clinic_info', 'no_slot']).optional() }).strict().parse(req.body); await service.recordEvent(a, data.type, data.recordId, data.reason); return { recorded: true }; }));
    router.use((e: Error, _req: Request, res: Response, _next: NextFunction) => { if (e instanceof ClinicError) {
        res.status(e.status).json({ success: false, error: { code: e.code, message: e.message } });
        return;
    } if (e instanceof z.ZodError) {
        res.status(400).json({ success: false, error: { code: 'INVALID_INPUT', message: e.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ').slice(0, 500) } });
        return;
    } res.status(503).json({ success: false, error: { code: 'CLINIC_UNAVAILABLE', message: 'The clinic system is temporarily unavailable. Retry to recover your saved action.' } }); });
    return router;
}
export const clinicRouter = createClinicRouter();
