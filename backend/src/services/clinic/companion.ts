import { randomUUID } from 'node:crypto';
import { CLINIC_ID } from './defaults';
import { clinicDatabase } from './store';
import { ClinicService } from './clinic-service';
import { Actor, ClinicError, WorkflowEvent } from './types';

export type ConcernSeverity = 'mild' | 'moderate' | 'severe';
export type ConcernPattern = 'occasional' | 'recurring' | 'constant';
export type ConcernStatus = 'open' | 'resolved';
export type PreferredLanguage = 'en' | 'hi-Latn' | 'hi';

/**
 * Strictly patient-reported V2 concern — never auto-converted to a clinical diagnosis.
 * Stored in normalized `patient_concerns` collection, completely outside `ClinicLedger`.
 */
export interface PatientConcern {
    id: string;
    clinicId: string;
    patientId: string;
    regionTag: string;
    description: string;
    onsetDate?: string;
    patientReportedSeverity?: ConcernSeverity;
    pattern?: ConcernPattern;
    status: ConcernStatus;
    sharedWithDoctorIds: string[];
    provenance: 'patient';
    createdAt: string;
    updatedAt: string;
}

/** Non-clinical account preferences for a verified patient actor (`patient_profiles` collection). */
export interface PatientProfilePreferences {
    actorId: string;
    clinicId: string;
    preferredLanguage: PreferredLanguage;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    inAppReminders: boolean;
    updatedAt: string;
}

export interface HealthHistoryItem {
    id: string;
    kind: 'appointment' | 'request' | 'concern' | 'audit';
    title: string;
    summary: string;
    eventDate: string;
    entryDate: string;
    source: 'patient' | 'clinic' | 'system';
    href?: string;
    status?: string;
    regionTag?: string;
}

export interface PatientDoctorLink {
    doctorId: string;
    name: string;
    initials: string;
    specialty: string;
    visitCount: number;
    lastVisitDate?: string;
    nextVisitDate?: string;
    sharedConcernsCount: number;
}

export interface CompanionStore {
    listConcerns(clinicId: string): Promise<PatientConcern[]>;
    getConcern(id: string): Promise<PatientConcern | null>;
    saveConcern(c: PatientConcern): Promise<void>;
    deleteConcern(id: string): Promise<void>;
    getProfile(actorId: string): Promise<PatientProfilePreferences | null>;
    saveProfile(p: PatientProfilePreferences): Promise<void>;
    listPatientAuditEvents(recordIds: string[]): Promise<WorkflowEvent[]>;
    appendAudit(event: WorkflowEvent): Promise<void>;
}

const AUDIT_TTL_MS = 365 * 24 * 60 * 60 * 1000;

export class MongoCompanionStore implements CompanionStore {
    private indexed = false;

    private async concernsCol() {
        const db = await clinicDatabase();
        const col = db.collection<PatientConcern & { _id: string }>('patient_concerns');
        if (!this.indexed) {
            await col.createIndex({ clinicId: 1, patientId: 1, regionTag: 1 }, { name: 'idx_concerns_patient_region' });
            await col.createIndex({ clinicId: 1, sharedWithDoctorIds: 1 }, { name: 'idx_concerns_shared_doctors' });
            this.indexed = true;
        }
        return col;
    }

    private async profilesCol() {
        const db = await clinicDatabase();
        return db.collection<PatientProfilePreferences & { _id: string }>('patient_profiles');
    }

    private strip<T extends Record<string, unknown>>(doc: T): Omit<T, '_id'> {
        const copy = { ...doc };
        delete copy._id;
        return copy;
    }

    async listConcerns(clinicId: string) {
        const rows = await (await this.concernsCol()).find({ clinicId }).sort({ updatedAt: -1 }).toArray();
        return rows.map(r => this.strip(r) as PatientConcern);
    }

    async getConcern(id: string) {
        const row = await (await this.concernsCol()).findOne({ _id: id });
        return row ? (this.strip(row) as PatientConcern) : null;
    }

    async saveConcern(c: PatientConcern) {
        await (await this.concernsCol()).replaceOne({ _id: c.id }, c, { upsert: true });
    }

    async deleteConcern(id: string) {
        await (await this.concernsCol()).deleteOne({ _id: id });
    }

    async getProfile(actorId: string) {
        const row = await (await this.profilesCol()).findOne({ _id: actorId });
        return row ? (this.strip(row) as PatientProfilePreferences) : null;
    }

    async saveProfile(p: PatientProfilePreferences) {
        await (await this.profilesCol()).replaceOne({ _id: p.actorId }, p, { upsert: true });
    }

    async listPatientAuditEvents(recordIds: string[]) {
        if (!recordIds.length) return [];
        const db = await clinicDatabase();
        const rows = await db
            .collection<WorkflowEvent & { _id: string; expiresAtDate?: Date }>('audit_events')
            .find({
                recordId: { $in: recordIds },
                type: {
                    $in: [
                        'booking_confirmed',
                        'request_received',
                        'request_resolved',
                        'record_viewed',
                        'patient_grant_added',
                        'patient_concern_created',
                        'patient_concern_updated',
                        'patient_concern_deleted',
                    ],
                },
            })
            .sort({ at: -1 })
            .limit(100)
            .toArray();
        return rows.map(r => {
            const copy = { ...r };
            delete (copy as { _id?: string })._id;
            delete (copy as { expiresAtDate?: Date }).expiresAtDate;
            return copy as WorkflowEvent;
        });
    }

    async appendAudit(event: WorkflowEvent) {
        const db = await clinicDatabase();
        const atMs = Date.parse(event.at);
        await db.collection<WorkflowEvent & { _id: string; expiresAtDate: Date }>('audit_events').insertOne({
            ...event,
            _id: event.id,
            expiresAtDate: new Date((Number.isFinite(atMs) ? atMs : Date.now()) + AUDIT_TTL_MS),
        });
    }
}

export class MemoryCompanionStore implements CompanionStore {
    concerns = new Map<string, PatientConcern>();
    profiles = new Map<string, PatientProfilePreferences>();
    events: WorkflowEvent[] = [];

    async listConcerns(clinicId: string) {
        return [...this.concerns.values()]
            .filter(c => c.clinicId === clinicId)
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            .map(c => structuredClone(c));
    }
    async getConcern(id: string) {
        const c = this.concerns.get(id);
        return c ? structuredClone(c) : null;
    }
    async saveConcern(c: PatientConcern) {
        this.concerns.set(c.id, structuredClone(c));
    }
    async deleteConcern(id: string) {
        this.concerns.delete(id);
    }
    async getProfile(actorId: string) {
        const p = this.profiles.get(actorId);
        return p ? structuredClone(p) : null;
    }
    async saveProfile(p: PatientProfilePreferences) {
        this.profiles.set(p.actorId, structuredClone(p));
    }
    async listPatientAuditEvents(recordIds: string[]) {
        const ids = new Set(recordIds);
        return this.events
            .filter(e => e.recordId && ids.has(e.recordId))
            .sort((a, b) => b.at.localeCompare(a.at))
            .slice(0, 100);
    }
    async appendAudit(event: WorkflowEvent) {
        this.events.push(structuredClone(event));
    }
}

export class CompanionService {
    constructor(
        public clinic: ClinicService,
        public store: CompanionStore = new MongoCompanionStore()
    ) {}

    private requirePatient(actor: Actor) {
        if (actor.clinicId !== CLINIC_ID) throw new ClinicError(404, 'NOT_FOUND', 'Clinic scope not found.');
        if (actor.kind !== 'patient') {
            throw new ClinicError(
                actor.kind === 'guest' ? 401 : 403,
                actor.kind === 'guest' ? 'NEEDS_VERIFICATION' : 'FORBIDDEN',
                'Sign in as a verified patient to manage personal health companion records.'
            );
        }
    }

    private async grantedPatientIds(actor: Actor): Promise<Set<string>> {
        const patients = await this.clinic.patients(actor);
        return new Set(patients.map(p => p.id));
    }

    async listConcerns(actor: Actor, filter: { patientId?: string; regionTag?: string } = {}) {
        if (actor.clinicId !== CLINIC_ID) throw new ClinicError(404, 'NOT_FOUND', 'Not found.');
        if (actor.kind === 'guest') throw new ClinicError(401, 'NEEDS_VERIFICATION', 'Verify your email first.');
        const all = await this.store.listConcerns(actor.clinicId);
        if (actor.kind === 'staff') {
            // ONLY clinicians explicitly listed in `sharedWithDoctorIds` may view a concern.
            // Reception, manager, billing, and records have ZERO access.
            if (actor.role !== 'clinical' || !actor.doctorId) {
                throw new ClinicError(403, 'FORBIDDEN', 'Patient-reported concerns are restricted to explicitly shared clinicians.');
            }
            return all.filter(
                c =>
                    c.sharedWithDoctorIds.includes(actor.doctorId!) &&
                    (!filter.patientId || c.patientId === filter.patientId) &&
                    (!filter.regionTag || c.regionTag === filter.regionTag)
            );
        }
        const granted = await this.grantedPatientIds(actor);
        return all.filter(
            c =>
                granted.has(c.patientId) &&
                (!filter.patientId || c.patientId === filter.patientId) &&
                (!filter.regionTag || c.regionTag === filter.regionTag)
        );
    }

    async createConcern(
        actor: Actor,
        input: {
            patientId: string;
            regionTag: string;
            description: string;
            onsetDate?: string;
            patientReportedSeverity?: ConcernSeverity;
            pattern?: ConcernPattern;
            sharedWithDoctorIds?: string[];
        }
    ) {
        this.requirePatient(actor);
        const granted = await this.grantedPatientIds(actor);
        if (!granted.has(input.patientId)) {
            throw new ClinicError(404, 'NOT_FOUND', 'Choose a patient profile linked to your account.');
        }
        const cfg = await this.clinic.config();
        if (!cfg.bodyAreas.includes(input.regionTag)) {
            throw new ClinicError(400, 'INVALID_REGION', 'Choose one of the clinic body-area groupings.');
        }
        const allowedDoctors = new Set(cfg.doctors.filter(d => d.active).map(d => d.id));
        const shared = [...new Set(input.sharedWithDoctorIds || [])].filter(id => allowedDoctors.has(id));
        const nowIso = new Date().toISOString();
        const concern: PatientConcern = {
            id: randomUUID(),
            clinicId: actor.clinicId,
            patientId: input.patientId,
            regionTag: input.regionTag,
            description: input.description,
            ...(input.onsetDate ? { onsetDate: input.onsetDate } : {}),
            ...(input.patientReportedSeverity ? { patientReportedSeverity: input.patientReportedSeverity } : {}),
            ...(input.pattern ? { pattern: input.pattern } : {}),
            status: 'open',
            sharedWithDoctorIds: shared,
            provenance: 'patient',
            createdAt: nowIso,
            updatedAt: nowIso,
        };
        await this.store.saveConcern(concern);
        await this.store.appendAudit({
            id: randomUUID(),
            type: 'patient_concern_created',
            at: nowIso,
            actorId: actor.id,
            recordId: concern.id,
        });
        return concern;
    }

    async updateConcern(
        actor: Actor,
        id: string,
        patch: {
            description?: string;
            onsetDate?: string | null;
            patientReportedSeverity?: ConcernSeverity | null;
            pattern?: ConcernPattern | null;
            status?: ConcernStatus;
            sharedWithDoctorIds?: string[];
        }
    ) {
        this.requirePatient(actor);
        const existing = await this.store.getConcern(id);
        if (!existing || existing.clinicId !== actor.clinicId) {
            throw new ClinicError(404, 'NOT_FOUND', 'Concern not found.');
        }
        const granted = await this.grantedPatientIds(actor);
        if (!granted.has(existing.patientId)) {
            throw new ClinicError(404, 'NOT_FOUND', 'Concern not found.');
        }
        const cfg = await this.clinic.config();
        const allowedDoctors = new Set(cfg.doctors.filter(d => d.active).map(d => d.id));
        const updated: PatientConcern = {
            ...existing,
            description: patch.description ?? existing.description,
            status: patch.status ?? existing.status,
            sharedWithDoctorIds:
                patch.sharedWithDoctorIds !== undefined
                    ? [...new Set(patch.sharedWithDoctorIds)].filter(docId => allowedDoctors.has(docId))
                    : existing.sharedWithDoctorIds,
            updatedAt: new Date().toISOString(),
        };
        if (patch.onsetDate === null) delete updated.onsetDate;
        else if (patch.onsetDate !== undefined) updated.onsetDate = patch.onsetDate;
        if (patch.patientReportedSeverity === null) delete updated.patientReportedSeverity;
        else if (patch.patientReportedSeverity !== undefined) updated.patientReportedSeverity = patch.patientReportedSeverity;
        if (patch.pattern === null) delete updated.pattern;
        else if (patch.pattern !== undefined) updated.pattern = patch.pattern;

        await this.store.saveConcern(updated);
        await this.store.appendAudit({
            id: randomUUID(),
            type: 'patient_concern_updated',
            at: updated.updatedAt,
            actorId: actor.id,
            recordId: updated.id,
        });
        return updated;
    }

    async deleteConcern(actor: Actor, id: string) {
        this.requirePatient(actor);
        const existing = await this.store.getConcern(id);
        if (!existing || existing.clinicId !== actor.clinicId) {
            throw new ClinicError(404, 'NOT_FOUND', 'Concern not found.');
        }
        const granted = await this.grantedPatientIds(actor);
        if (!granted.has(existing.patientId)) {
            throw new ClinicError(404, 'NOT_FOUND', 'Concern not found.');
        }
        await this.store.deleteConcern(id);
        await this.store.appendAudit({
            id: randomUUID(),
            type: 'patient_concern_deleted',
            at: new Date().toISOString(),
            actorId: actor.id,
            recordId: id,
        });
        return { deleted: true, id };
    }

    async healthHistory(actor: Actor): Promise<HealthHistoryItem[]> {
        this.requirePatient(actor);
        const [cfg, appointments, requests, concerns] = await Promise.all([
            this.clinic.config(),
            this.clinic.appointments(actor),
            this.clinic.requests(actor),
            this.listConcerns(actor),
        ]);
        const recordIds = [
            ...appointments.map(a => a.id),
            ...requests.map(r => r.id),
            ...concerns.map(c => c.id),
        ];
        const patients = await this.clinic.patients(actor);
        const auditEvents = await this.store.listPatientAuditEvents([...recordIds, ...patients.map(p => p.id)]);

        const docName = (id: string) => cfg.doctors.find(d => d.id === id)?.name || id;
        const items: HealthHistoryItem[] = [];

        for (const a of appointments) {
            items.push({
                id: `appt-${a.id}`,
                kind: 'appointment',
                title: `${docName(a.doctorId)} · ${a.reference}`,
                summary: `${a.patientName} · ${a.visitType.replace('_', ' ')}${a.intakeApproved && a.concern ? ` — “${a.concern}”` : ''}`,
                eventDate: a.start,
                entryDate: a.createdAt,
                source: 'clinic',
                href: `/my/appointments/${a.id}`,
                status: a.status,
                regionTag: a.bodyAreas[0],
            });
        }
        for (const r of requests) {
            items.push({
                id: `req-${r.id}`,
                kind: 'request',
                title: `${r.category[0].toUpperCase()}${r.category.slice(1)} request · ${r.reference}`,
                summary: r.summary,
                eventDate: r.createdAt,
                entryDate: r.createdAt,
                source: 'patient',
                href: `/my/requests/${r.id}`,
                status: r.status,
            });
        }
        for (const c of concerns) {
            items.push({
                id: `concern-${c.id}`,
                kind: 'concern',
                title: `Self-reported note · ${c.regionTag}`,
                summary: c.description,
                eventDate: c.onsetDate ? `${c.onsetDate}T00:00:00.000Z` : c.createdAt,
                entryDate: c.createdAt,
                source: 'patient',
                href: `/my/body-map/${encodeURIComponent(regionSlug(c.regionTag))}`,
                status: c.status,
                regionTag: c.regionTag,
            });
        }
        for (const e of auditEvents) {
            if (e.type === 'record_viewed' || e.type === 'patient_grant_added') {
                items.push({
                    id: `audit-${e.id}`,
                    kind: 'audit',
                    title: e.type === 'record_viewed' ? 'Record viewed by authorized team' : 'Caregiver access grant recorded',
                    summary: e.reason ? e.reason.replaceAll('_', ' ') : 'Logged automatically by the clinic system.',
                    eventDate: e.at,
                    entryDate: e.at,
                    source: 'system',
                });
            }
        }
        return items.sort((a, b) => b.eventDate.localeCompare(a.eventDate));
    }

    async myDoctors(actor: Actor): Promise<PatientDoctorLink[]> {
        this.requirePatient(actor);
        const [cfg, appointments, concerns] = await Promise.all([
            this.clinic.config(),
            this.clinic.appointments(actor),
            this.listConcerns(actor),
        ]);
        const today = new Date().toISOString();
        const links = new Map<string, PatientDoctorLink>();
        for (const a of appointments) {
            const doc = cfg.doctors.find(d => d.id === a.doctorId);
            if (!doc) continue;
            const current = links.get(doc.id) ?? {
                doctorId: doc.id,
                name: doc.name,
                initials: doc.initials,
                specialty: doc.specialty,
                visitCount: 0,
                sharedConcernsCount: concerns.filter(c => c.sharedWithDoctorIds.includes(doc.id)).length,
            };
            current.visitCount++;
            if (a.start >= today && a.status !== 'cancelled') {
                if (!current.nextVisitDate || a.start < current.nextVisitDate) current.nextVisitDate = a.start;
            } else if (a.status === 'completed') {
                if (!current.lastVisitDate || a.start > current.lastVisitDate) current.lastVisitDate = a.start;
            }
            links.set(doc.id, current);
        }
        return [...links.values()];
    }

    async getProfile(actor: Actor): Promise<PatientProfilePreferences> {
        this.requirePatient(actor);
        const existing = await this.store.getProfile(actor.id);
        return (
            existing ?? {
                actorId: actor.id,
                clinicId: actor.clinicId,
                preferredLanguage: 'en',
                inAppReminders: true,
                updatedAt: new Date().toISOString(),
            }
        );
    }

    async saveProfile(
        actor: Actor,
        patch: {
            preferredLanguage?: PreferredLanguage;
            emergencyContactName?: string | null;
            emergencyContactPhone?: string | null;
            inAppReminders?: boolean;
        }
    ): Promise<PatientProfilePreferences> {
        this.requirePatient(actor);
        const current = await this.getProfile(actor);
        const next: PatientProfilePreferences = {
            ...current,
            preferredLanguage: patch.preferredLanguage ?? current.preferredLanguage,
            inAppReminders: patch.inAppReminders ?? current.inAppReminders,
            updatedAt: new Date().toISOString(),
        };
        if (patch.emergencyContactName === null) delete next.emergencyContactName;
        else if (patch.emergencyContactName !== undefined) next.emergencyContactName = patch.emergencyContactName;
        if (patch.emergencyContactPhone === null) delete next.emergencyContactPhone;
        else if (patch.emergencyContactPhone !== undefined) next.emergencyContactPhone = patch.emergencyContactPhone;
        await this.store.saveProfile(next);
        return next;
    }

    async privacySummary(actor: Actor) {
        this.requirePatient(actor);
        const [cfg, patients, concerns] = await Promise.all([
            this.clinic.config(),
            this.clinic.patients(actor),
            this.listConcerns(actor),
        ]);
        const events = await this.store.listPatientAuditEvents([
            ...patients.map(p => p.id),
            ...concerns.map(c => c.id),
        ]);
        return {
            voiceRetention: { rawAudioStored: false, transcriptsStored: false },
            profiles: patients,
            doctors: cfg.doctors.filter(d => d.active).map(d => ({ id: d.id, name: d.name, specialty: d.specialty })),
            sharedConcerns: concerns.map(c => ({
                id: c.id,
                regionTag: c.regionTag,
                status: c.status,
                sharedWithDoctorIds: c.sharedWithDoctorIds,
                updatedAt: c.updatedAt,
            })),
            accessLog: events
                .filter(e => ['record_viewed', 'patient_grant_added', 'patient_concern_created', 'patient_concern_updated', 'patient_concern_deleted'].includes(e.type))
                .slice(0, 30)
                .map(({ actorId: _actor, ...rest }) => rest),
        };
    }

    async notifications(actor: Actor) {
        this.requirePatient(actor);
        const [profile, cfg, appointments, requests] = await Promise.all([
            this.getProfile(actor),
            this.clinic.config(),
            this.clinic.appointments(actor),
            this.clinic.requests(actor),
        ]);
        const smsEmailActive = Boolean(process.env.CURAAI_VERIFY_DELIVERY_URL);
        if (!profile.inAppReminders) {
            return { inAppReminders: false, externalDeliveryConfigured: smsEmailActive, items: [] };
        }
        const nowMs = Date.now();
        const weekAheadMs = nowMs + 7 * 24 * 60 * 60 * 1000;
        const items: Array<{ id: string; kind: 'visit_reminder' | 'request_update'; title: string; detail: string; at: string; href: string }> = [];

        for (const a of appointments) {
            const startMs = Date.parse(a.start);
            if (a.status === 'confirmed' && startMs > nowMs && startMs <= weekAheadMs) {
                const doc = cfg.doctors.find(d => d.id === a.doctorId)?.name || 'your doctor';
                items.push({
                    id: `rem-${a.id}`,
                    kind: 'visit_reminder',
                    title: `Upcoming visit · ${a.reference}`,
                    detail: `${doc} (${a.patientName}) — check clinic arrival details.`,
                    at: a.start,
                    href: `/my/appointments/${a.id}`,
                });
            }
        }
        for (const r of requests) {
            if (!['resolved', 'completed'].includes(r.status)) {
                items.push({
                    id: `reqn-${r.id}`,
                    kind: 'request_update',
                    title: `Open request · ${r.reference}`,
                    detail: `Status: ${r.status.replaceAll('_', ' ')} — ${r.nextAction}.`,
                    at: r.updatedAt,
                    href: `/my/requests/${r.id}`,
                });
            }
        }
        items.sort((a, b) => a.at.localeCompare(b.at));
        return { inAppReminders: true, externalDeliveryConfigured: smsEmailActive, items };
    }
}

export function regionSlug(tag: string): string {
    return tag.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
