'use client';
import { getApiBaseUrl } from './health';
export type Role = 'reception' | 'clinical' | 'billing' | 'records' | 'manager';
export type VisitType = 'consultation' | 'follow_up';
export interface Actor {
    id: string;
    clinicId: string;
    kind: 'guest' | 'patient' | 'staff';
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
export interface Clinic {
    id: string;
    name: string;
    tagline: string;
    address: string;
    phone: string;
    email: string;
    timezone: string;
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
export interface Draft {
    id: string;
    version: number;
    doctorId: string;
    visitType: VisitType;
    date: string;
    slot: string;
    patientId: string;
    patientName: string;
    patientAge?: number;
    ageSkipped?: boolean;
    concern: string;
    bodyAreas: string[];
    intakeApproved: boolean;
    source: string;
    provenance: Record<string, string>;
    review?: {
        token: string;
        version: number;
        expiresAt: string;
    };
    appointmentId?: string;
    immediateHelpPaused?: boolean;
}
export interface Slot {
    start: string;
    end: string;
    time: string;
    date: string;
    doctorId: string;
    fee: number;
}
export interface Patient {
    id: string;
    name: string;
    contact?: string;
    createdAt?: string;
    visitCount?: number;
    lastVisitDate?: string;
    nextVisitDate?: string;
    openRequestsCount?: number;
}
export interface DoctorWorkload {
    doctorId: string;
    name: string;
    initials: string;
    specialty: string;
    color: string;
    active: boolean;
    workingToday: boolean;
    hoursLabel: string;
    totalVisits: number;
    confirmed: number;
    arrived: number;
    inConsultation: number;
    completed: number;
}
export interface StaffOverview {
    date: string;
    refreshedAt: string;
    demo: boolean;
    role: Role;
    counts: {
        visitsToday: number;
        confirmed: number;
        arrived: number;
        inConsultation: number;
        completed: number;
        cancelled: number;
        noShow: number;
        arrivingNext60m: number;
        overdueConfirmed: number;
        openRequests: number;
        unassignedRequests: number;
        waitingClinic: number;
        totalOpenBacklog: number;
        overdueBacklog72h: number;
    };
    arrivingSoon: Appointment[];
    overdueConfirmed: Appointment[];
    doctorWorkload: DoctorWorkload[];
    sevenDayTrend: { date: string; appointments: number; requests: number }[];
    recentActivity: { id: string; type: string; at: string; recordId?: string; category?: string; reason?: string; doctorId?: string }[];
}
export interface StaffAccountSummary {
    id: string;
    email: string;
    name: string;
    role: Role;
    doctorId?: string;
    status: 'active' | 'inactive';
    source: 'managed' | 'env' | 'demo';
    createdAt?: string;
    updatedAt?: string;
    permissions: string[];
    workloadToday?: DoctorWorkload;
}
export interface StaffDirectoryResponse {
    stats: {
        total: number;
        active: number;
        inactive: number;
        managed: number;
        doctorsActive: number;
        doctorsWorkingToday: number;
    };
    accounts: StaffAccountSummary[];
    doctors: DoctorWorkload[];
    currentActorId: string;
}
export interface Appointment {
    id: string;
    reference: string;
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
    source: string;
    status: string;
    concern: string;
    bodyAreas: string[];
    intakeApproved: boolean;
    createdAt: string;
    updatedAt: string;
    version: number;
    history: {
        at: string;
        action: string;
        detail?: string;
    }[];
    demo: boolean;
}
export interface ClinicRequest {
    id: string;
    reference: string;
    patientId: string;
    patientName: string;
    appointmentId?: string;
    category: string;
    summary: string;
    desiredResolution: string;
    replyChannel: string;
    amount?: number;
    status: string;
    ownerId?: string;
    createdAt: string;
    updatedAt: string;
    firstHumanResponseAt?: string;
    resolvedAt?: string;
    nextAction: string;
    messages: {
        id: string;
        at: string;
        author: string;
        text: string;
        private: boolean;
    }[];
    history: {
        at: string;
        action: string;
    }[];
    version: number;
    demo: boolean;
}
export class ApiError extends Error {
    code: string;
    status: number;
    constructor(code: string, message: string, status: number) { super(message); this.code = code; this.status = status; }
}
export async function api<T>(path: string, options: {
    method?: string;
    body?: unknown;
    signal?: AbortSignal;
} = {}): Promise<T> {
    const response = await fetch(`${getApiBaseUrl()}/api/clinic${path}`, { method: options.method || 'GET', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, credentials: 'include', cache: 'no-store', body: options.body === undefined ? undefined : JSON.stringify(options.body), signal: options.signal || AbortSignal.timeout(12000) });
    const payload = await response.json().catch(() => null) as {
        success?: boolean;
        data?: T;
        error?: {
            code: string;
            message: string;
        };
    } | null;
    if (!response.ok || !payload || payload.success !== true || !('data' in payload))
        throw new ApiError(payload?.error?.code || 'NETWORK_ERROR', payload?.error?.message || 'The clinic system could not be reached. Please retry.', response.status);
    return payload.data as T;
}
export const localDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const formatDate = (date: string, short = false) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: short ? 'short' : 'long', day: 'numeric', month: short ? 'short' : 'long', ...(short ? {} : { year: 'numeric' }) }).format(new Date(date.length === 10 ? `${date}T12:00:00+05:30` : date));
export const formatTime = (date: string) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(new Date(date));
export const label = (text: string) => ({ manual_web: 'Book myself', ai_web: 'AI-assisted web', reception: 'Reception', walk_in: 'Walk-in', consultation: 'New consultation', follow_up: 'Follow-up', no_show: 'No-show', in_consultation: 'In consultation', waiting_patient: 'Waiting for patient', waiting_clinic: 'Waiting for clinic', contact_attempted: 'Contact attempted' }[text] || text.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase()));
