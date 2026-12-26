export type Role = 'reception' | 'clinical' | 'billing' | 'records' | 'manager';
export type VisitType = 'consultation' | 'follow_up';
export type AppointmentStatus = 'confirmed' | 'arrived' | 'in_consultation' | 'completed' | 'cancelled' | 'no_show';
export type BookingSource = 'manual_web' | 'ai_web' | 'reception' | 'walk_in';
export type RequestCategory = 'scheduling' | 'billing' | 'records' | 'clinical' | 'complaint';
export type RequestStatus = 'received' | 'assigned' | 'in_progress' | 'waiting_patient' | 'waiting_clinic' | 'resolved' | 'contact_attempted' | 'completed';
export interface Actor {
    id: string;
    clinicId: string;
    kind: 'patient' | 'staff' | 'guest';
    role?: Role;
    doctorId?: string;
    contact?: string;
}
export interface Doctor {
    id: string;
    name: string;
    initials: string;
    specialty: string;
    qualifications: string;
    bio: string;
    experience: number;
    languages: string[];
    color: string;
    fees: Record<VisitType, number>;
    durations: Record<VisitType, number>;
    days: number[];
    hours: {
        start: string;
        end: string;
    }[];
    active: boolean;
    demo?: boolean;
}
export interface ClinicConfig {
    id: string;
    name: string;
    tagline: string;
    address: string;
    phone: string;
    email: string;
    timezone: 'Asia/Kolkata';
    hoursLabel: string;
    doctors: Doctor[];
    holidays: string[];
    bookingWindowDays: number;
    cancellationHours: number;
    responseHours: number;
    languages: string[];
    bodyAreas: string[];
    faqs: {
        question: string;
        answer: string;
    }[];
    immediateHelp: string;
    demo: boolean;
}
export interface WorkflowEvent {
    id: string;
    type: string;
    at: string;
    actorId: string;
    recordId?: string;
    doctorId?: string;
    source?: BookingSource;
    category?: RequestCategory;
    reason?: string;
}
export interface HistoryEntry {
    at: string;
    action: string;
    actorId: string;
    detail?: string;
}
export interface Appointment {
    id: string;
    reference: string;
    clinicId: string;
    patientId: string;
    patientName: string;
    patientAge?: number;
    contact: string;
    doctorId: string;
    visitType: VisitType;
    date: string;
    start: string;
    end: string;
    fee: number;
    source: BookingSource;
    status: AppointmentStatus;
    concern: string;
    bodyAreas: string[];
    intakeApproved: boolean;
    createdAt: string;
    updatedAt: string;
    version: number;
    history: HistoryEntry[];
    demo: boolean;
}
export interface Patient {
    id: string;
    clinicId: string;
    name: string;
    contact: string;
    grantActorIds: string[];
    createdBy: string;
    createdAt: string;
    demo: boolean;
}
export interface BookingDraft {
    id: string;
    clinicId: string;
    ownerId: string;
    version: number;
    doctorId: string;
    visitType: VisitType;
    date: string;
    slot: string;
    patientId: string;
    patientName: string;
    concern: string;
    bodyAreas: string[];
    intakeApproved: boolean;
    source: BookingSource;
    provenance: Record<string, 'patient' | 'assistant'>;
    expiresAt: string;
    review?: {
        token: string;
        version: number;
        actorId: string;
        hash: string;
        expiresAt: string;
    };
    appointmentId?: string;
    immediateHelpPaused?: boolean;
    guidedConcern?: 'more' | 'done';
    guidedPatientNeedsName?: boolean;
    patientAge?: number;
    ageSkipped?: boolean;
    purpose?: 'appointment' | 'request';
}
export interface ClinicRequest {
    id: string;
    reference: string;
    clinicId: string;
    patientId: string;
    patientName: string;
    appointmentId?: string;
    category: RequestCategory;
    summary: string;
    desiredResolution: string;
    replyChannel: string;
    amount?: number;
    status: RequestStatus;
    ownerId?: string;
    createdAt: string;
    updatedAt: string;
    firstHumanResponseAt?: string;
    resolvedAt?: string;
    nextAction: string;
    messages: {
        id: string;
        at: string;
        actorId: string;
        author: string;
        text: string;
        private: boolean;
    }[];
    history: HistoryEntry[];
    version: number;
    demo: boolean;
}
export interface OperationReceipt {
    key: string;
    actorId: string;
    hash: string;
    resultId: string;
    kind: string;
    at: string;
    result?: unknown;
}
export interface ClinicLedger {
    _id: string;
    version: number;
    config: ClinicConfig;
    appointments: Appointment[];
    patients: Patient[];
    drafts: BookingDraft[];
    requests: ClinicRequest[];
    receipts: OperationReceipt[];
    events: WorkflowEvent[];
}
export interface Slot {
    start: string;
    end: string;
    time: string;
    date: string;
    doctorId: string;
    fee: number;
}
export class ClinicError extends Error {
    constructor(public status: number, public code: string, message: string) { super(message); }
}
