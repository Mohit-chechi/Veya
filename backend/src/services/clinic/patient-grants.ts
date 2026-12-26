import { randomUUID } from 'node:crypto';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { ClinicService, staff } from './clinic-service';
import { ClinicAuth, hash } from './auth';
import { mutateLedger } from './store';
import { ClinicError } from './types';
/** Explicit reception-approved grants: contact matches never automatically expose records. */
export function createPatientGrantRouter(service: ClinicService, auth: ClinicAuth) { const r = Router(); r.post('/:id/grant', async (req: Request, res: Response) => { try {
    const actor = await auth.resolve(req);
    if (!actor)
        throw new ClinicError(401, 'SESSION_REQUIRED', 'Staff sign-in required.');
    staff(actor, ['reception']);
    const data = z.object({ verifiedContact: z.string().email().max(100), relationship: z.string().trim().min(3).max(100), identityChecked: z.literal(true), patientAuthorized: z.literal(true) }).strict().parse(req.body);
    const safeRel = data.relationship.replace(/[^a-zA-Z0-9 .,'/-]/g, '').slice(0, 60) || 'verified_relationship';
    const result = await mutateLedger(service.store, l => { const p = l.patients.find(p => p.id === req.params.id && p.clinicId === actor.clinicId); if (!p)
        throw new ClinicError(404, 'NOT_FOUND', 'Patient not found.'); const accountId = `patient-${hash(`${actor.clinicId}:${data.verifiedContact.toLowerCase().trim()}`).slice(0, 24)}`; if (!p.grantActorIds.includes(accountId))
        p.grantActorIds.push(accountId); l.events.push({ id: randomUUID(), type: 'patient_grant_added', at: new Date().toISOString(), actorId: actor.id, recordId: p.id, reason: `reception_checked: ${safeRel}` }); return { granted: true, patientId: p.id }; });
    res.json({ success: true, data: result });
}
catch (e) {
    res.status(e instanceof ClinicError ? e.status : 400).json({ success: false, error: { code: e instanceof ClinicError ? e.code : 'INVALID_GRANT', message: e instanceof ClinicError ? e.message : 'Confirm the contact, relationship and authorization before granting access.' } });
} }); return r; }
