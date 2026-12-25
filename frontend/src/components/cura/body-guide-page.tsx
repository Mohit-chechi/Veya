'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  AudioLines,
  Search,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ErrorBox, PageLoading, useClinic } from './provider';

interface AreaMeta {
  tag: string;
  view: 'front' | 'back' | 'both' | 'list';
  cx?: number;
  cy?: number;
  note: string;
  suggestedSpecialties: string[];
}

// Deliberate educational intake groupings mapped to Veya's 13 clinic bodyAreas tags.
// Not anatomical diagnoses or organ locations.
const AREA_META: AreaMeta[] = [
  {
    tag: 'Head / face',
    view: 'front',
    cx: 120,
    cy: 48,
    note: 'General intake grouping for head or facial concerns you want to discuss with a clinician.',
    suggestedSpecialties: ['Family medicine', 'Internal medicine'],
  },
  {
    tag: 'Eyes',
    view: 'front',
    cx: 109,
    cy: 56,
    note: 'General intake grouping for eye-related concerns. Ask reception if a specialist referral is needed.',
    suggestedSpecialties: ['Family medicine'],
  },
  {
    tag: 'Ear / nose / throat',
    view: 'front',
    cx: 132,
    cy: 64,
    note: 'Intake grouping for ear, nose, sinus, or throat topics you would like evaluated in person.',
    suggestedSpecialties: ['Family medicine', 'Internal medicine'],
  },
  {
    tag: 'Teeth / mouth',
    view: 'front',
    cx: 120,
    cy: 74,
    note: 'Intake grouping for mouth or dental topics. Check with reception for dental availability.',
    suggestedSpecialties: ['Family medicine'],
  },
  {
    tag: 'Chest',
    view: 'front',
    cx: 120,
    cy: 128,
    note: 'Intake grouping only. For sudden chest pain or breathing difficulty, call 112 immediately instead of booking.',
    suggestedSpecialties: ['Internal medicine', 'Family medicine'],
  },
  {
    tag: 'Abdomen',
    view: 'front',
    cx: 120,
    cy: 184,
    note: 'Intake grouping for digestive or abdominal concerns you plan to share with your doctor.',
    suggestedSpecialties: ['Internal medicine', 'Family medicine'],
  },
  {
    tag: 'Back / neck',
    view: 'back',
    cx: 120,
    cy: 136,
    note: 'Intake grouping for upper, mid, lower back, or neck discomfort and mobility questions.',
    suggestedSpecialties: ['Orthopaedics', 'Family medicine'],
  },
  {
    tag: 'Shoulder / arm / hand',
    view: 'both',
    cx: 74,
    cy: 136,
    note: 'Intake grouping for shoulder, arm, elbow, wrist, or hand concerns — side details stay editable.',
    suggestedSpecialties: ['Orthopaedics', 'Family medicine'],
  },
  {
    tag: 'Knee / leg',
    view: 'both',
    cx: 100,
    cy: 292,
    note: 'Intake grouping for knee, thigh, or lower-leg concerns — record left or right side during booking.',
    suggestedSpecialties: ['Orthopaedics', 'Family medicine'],
  },
  {
    tag: 'Hip / foot',
    view: 'both',
    cx: 140,
    cy: 230,
    note: 'Intake grouping for hip, ankle, or foot movement and comfort topics.',
    suggestedSpecialties: ['Orthopaedics', 'Family medicine'],
  },
  {
    tag: 'Skin / hair',
    view: 'list',
    note: 'Non-localized intake grouping for skin, rash, or hair topics across any area.',
    suggestedSpecialties: ['Family medicine', 'Internal medicine'],
  },
  {
    tag: 'General / multiple areas',
    view: 'list',
    note: 'Choose this when a concern spans multiple regions or feels general (such as fatigue or fever).',
    suggestedSpecialties: ['Family medicine', 'Internal medicine'],
  },
  {
    tag: 'Unsure',
    view: 'list',
    note: 'Choose this anytime you prefer not to tag an area or want help deciding during your consultation.',
    suggestedSpecialties: ['Family medicine'],
  },
];

export function BodyGuidePage() {
  const { clinic, loading, error, refresh } = useClinic();
  const [view, setView] = useState<'front' | 'back'>('front');
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState('Knee / leg');

  const allowedTags = clinic?.bodyAreas ?? AREA_META.map(a => a.tag);
  const availableAreas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allowedTags.map(tag => {
      const meta = AREA_META.find(m => m.tag === tag) || {
        tag,
        view: 'list' as const,
        note: 'Patient-reported intake grouping configured by the clinic.',
        suggestedSpecialties: ['Family medicine'],
      };
      return meta;
    }).filter(item => !q || item.tag.toLowerCase().includes(q) || item.note.toLowerCase().includes(q));
  }, [allowedTags, search]);

  if (loading) return <PageLoading variant="split" />;
  if (!clinic) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 lg:px-8">
        <ErrorBox message={error || 'Body guide unavailable'} retry={() => void refresh()} showSupport />
      </div>
    );
  }

  const activeDoctors = clinic.doctors.filter(d => d.active);
  const selected =
    availableAreas.find(a => a.tag === selectedTag) ||
    AREA_META.find(a => a.tag === selectedTag) ||
    availableAreas[0] ||
    AREA_META[0];

  const matchingDoctors = activeDoctors.filter(d =>
    selected.suggestedSpecialties.some(s => s.toLowerCase() === d.specialty.toLowerCase())
  );
  const displayDoctors = matchingDoctors.length > 0 ? matchingDoctors : activeDoctors.slice(0, 2);

  const visiblePins = AREA_META.filter(
    a =>
      allowedTags.includes(a.tag) &&
      typeof a.cx === 'number' &&
      typeof a.cy === 'number' &&
      (a.view === view || a.view === 'both')
  );

  return (
    <div className="bg-[#F8FAFC] text-[#0F172A]">
      <section className="mx-auto w-full max-w-[1280px] px-4 pt-10 pb-6 sm:px-6 lg:px-8">
        <div className="rounded-[28px] border border-[#DBEAFE] bg-[linear-gradient(135deg,#EFF6FF_0%,#F2FAF7_55%,#F8FAFC_100%)] px-6 py-9 sm:px-10">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-white px-3 py-1 text-[11px] font-semibold text-[#1D4ED8]">
            <ShieldCheck size={13} /> Educational intake guide · Not a diagnosis
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold tracking-[-0.025em] text-[#0F172A] sm:text-4xl">
            Explore Topics by Body Area
          </h1>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#475569] sm:text-base">
            Select an area to see how this clinic organizes patient-reported intake tags and which listed specialties you may consider booking. This tool does <strong>not</strong> diagnose conditions, locate organs, or replace a doctor.
          </p>
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-[1280px] gap-6 px-4 pb-8 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
        {/* Interactive Static Inline SVG Figure */}
        <div className="rounded-[24px] border border-[#E2E8F0] bg-[linear-gradient(145deg,#EFF6FF_0%,#F2FAF7_60%,#FFFFFF_100%)] p-6 shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F172A]">Body View</h2>
              <p className="text-xs text-[#64748B]">Click a pin or use the accessible list beside it</p>
            </div>
            <div className="inline-flex rounded-full border border-[#CBD5E1] bg-white p-1" role="tablist" aria-label="Body figure view">
              {(['front', 'back'] as const).map(v => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={view === v}
                  onClick={() => setView(v)}
                  className={cn(
                    'rounded-full px-3.5 py-1 text-xs font-semibold capitalize transition',
                    view === v ? 'bg-[#2563EB] text-white' : 'text-[#475569] hover:text-[#0F172A]'
                  )}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <div className="relative mx-auto mt-6 flex max-w-[300px] items-center justify-center">
            <svg
              viewBox="0 0 240 420"
              className="h-auto w-full max-w-[270px]"
              role="img"
              aria-label={`Stylized ${view} human body outline with selectable intake grouping pins`}
            >
              {/* Soft stylized human silhouette */}
              <g fill="#E0F2FE" fillOpacity="0.65" stroke="#60A5FA" strokeWidth="1.8" strokeLinejoin="round">
                <circle cx="120" cy="52" r="26" />
                <rect x="108" y="78" width="24" height="18" rx="6" />
                <path d="M84 96 C92 92 148 92 156 96 C168 102 174 120 178 164 L184 222 C185 230 173 232 171 224 L162 172 L156 144 L154 228 L148 390 C148 398 130 398 128 390 L122 252 L118 252 L112 390 C110 398 92 398 92 390 L86 228 L84 144 L78 172 L69 224 C67 232 55 230 56 222 L62 164 C66 120 72 102 84 96 Z" />
              </g>
              {view === 'back' && (
                <line x1="120" y1="96" x2="120" y2="210" stroke="#3B82F6" strokeDasharray="4 4" strokeWidth="1.5" />
              )}

              {visiblePins.map(pin => {
                const isActive = selected.tag === pin.tag;
                return (
                  <g
                    key={pin.tag}
                    transform={`translate(${pin.cx}, ${pin.cy})`}
                    role="button"
                    tabIndex={0}
                    aria-label={`Select intake area: ${pin.tag}`}
                    aria-pressed={isActive}
                    onClick={() => setSelectedTag(pin.tag)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedTag(pin.tag);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    <circle
                      r={isActive ? 16 : 12}
                      fill={isActive ? '#2563EB' : '#FFFFFF'}
                      fillOpacity={isActive ? 0.22 : 0.85}
                    />
                    <circle
                      r={isActive ? 8 : 6}
                      fill={isActive ? '#2563EB' : '#0EA5E9'}
                      stroke="#FFFFFF"
                      strokeWidth="2.5"
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          <p className="mt-4 text-center text-xs text-[#64748B]">
            Stylized educational outline · Not a medical scan, anatomy atlas, or diagnosis.
          </p>
        </div>

        {/* Accessible Searchable Tag List + Selected Area Detail Panel */}
        <div className="flex flex-col gap-5">
          {/* Search + all 13 clinic bodyAreas chips */}
          <div className="rounded-[24px] border border-[#E2E8F0] bg-white p-6 shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
            <label htmlFor="body-area-search" className="text-xs font-semibold uppercase tracking-[0.06em] text-[#475569]">
              Accessible area list ({allowedTags.length} clinic intake tags)
            </label>
            <div className="relative mt-2.5">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
              <input
                id="body-area-search"
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search areas (e.g., knee, back, eyes, unsure)…"
                className="h-10 w-full rounded-xl border border-[#CBD5E1] bg-white pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {availableAreas.map(area => {
                const isActive = selected.tag === area.tag;
                return (
                  <button
                    key={area.tag}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setSelectedTag(area.tag);
                      if (area.view === 'front' || area.view === 'back') setView(area.view);
                    }}
                    className={cn(
                      'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition',
                      isActive
                        ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-xs'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#BFDBFE] hover:bg-[#EFF6FF]'
                    )}
                  >
                    {area.tag}
                  </button>
                );
              })}
              {availableAreas.length === 0 && (
                <p className="text-xs text-[#64748B]">
                  No intake tags match “{search}”.{' '}
                  <button type="button" onClick={() => setSearch('')} className="font-semibold text-[#2563EB] underline">
                    Reset
                  </button>
                </p>
              )}
            </div>
          </div>

          {/* Detail Card */}
          <div className="rounded-[24px] border border-[#E2E8F0] bg-white p-6 shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
            <span className="inline-flex rounded-full bg-[#EFF6FF] px-3 py-1 text-xs font-semibold text-[#1D4ED8]">
              Selected intake grouping
            </span>
            <h2 className="mt-3 font-display text-2xl font-bold text-[#0F172A]">{selected.tag}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#475569]">{selected.note}</p>

            <div className="mt-5 border-t border-[#F1F5F9] pt-4">
              <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#64748B]">
                Listed clinic options to consider
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {displayDoctors.map(d => (
                  <div key={d.id} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8]">
                      <Stethoscope size={13} /> {d.specialty}
                    </p>
                    <p className="mt-1 text-sm font-bold text-[#0F172A]">{d.name}</p>
                    <p className="mt-0.5 text-xs tabular-nums text-[#64748B]">
                      ₹{d.fees.consultation} · {d.languages.join(' · ')}
                    </p>
                    <Link
                      href={`/book?doctor=${encodeURIComponent(d.id)}`}
                      className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
                    >
                      Book with doctor <ArrowRight size={12} />
                    </Link>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/book"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[#2563EB] px-5 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
              >
                Book Manually <ArrowRight size={14} />
              </Link>
              <Link
                href="/assistant"
                className="inline-flex h-10 items-center gap-2 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-5 text-xs font-semibold text-[#1D4ED8] transition hover:bg-[#DBEAFE]"
              >
                <AudioLines size={14} /> Mention by Voice
              </Link>
            </div>
          </div>

          {/* Emergency Disclaimer */}
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <p>
              <strong>Immediate help comes first.</strong> {clinic.immediateHelp}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
