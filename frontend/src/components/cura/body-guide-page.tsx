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
import { AREA_META, metaForTag } from './body-areas';
import { AnatomyStage } from './anatomy-viewer-loader';
import { BodyOutlineSvg } from './body-outline-svg';
import { ErrorBox, PageLoading, useClinic } from './provider';

export function BodyGuidePage() {
  const { clinic, loading, error, refresh } = useClinic();
  const [view, setView] = useState<'front' | 'back'>('front');
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState('Knee / leg');
  const [selectedStructureLabel, setSelectedStructureLabel] = useState<string | null>(null);

  const allowedTags = clinic?.bodyAreas ?? AREA_META.map(a => a.tag);
  const availableAreas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allowedTags
      .map(metaForTag)
      .filter(item => !q || item.tag.toLowerCase().includes(q) || item.note.toLowerCase().includes(q));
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

      <section className="mx-auto grid w-full max-w-[1280px] min-w-0 gap-6 px-4 pb-8 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
        {/* Interactive 3D / 2D Body View */}
        <div className="min-w-0 overflow-hidden rounded-[24px] border border-[#E2E8F0] bg-[linear-gradient(145deg,#EFF6FF_0%,#F2FAF7_60%,#FFFFFF_100%)] p-4 shadow-[0_10px_30px_rgba(15,23,42,0.05)] sm:p-6">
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

          <div className="mt-4">
            <AnatomyStage
              selectedTag={selected.tag}
              allowedTags={allowedTags}
              view={view}
              onViewChange={setView}
              onSelectTag={(tag, structureLabel) => {
                setSelectedTag(tag);
                setSelectedStructureLabel(structureLabel || null);
              }}
              fallback2D={
                <div className="mx-auto flex max-w-[300px] flex-col items-center justify-center py-2">
                  <BodyOutlineSvg
                    view={view}
                    pins={visiblePins}
                    selectedTag={selected.tag}
                    onSelect={tag => {
                      setSelectedTag(tag);
                      setSelectedStructureLabel(null);
                    }}
                  />
                  <p className="mt-3 text-center text-xs text-[#64748B]">
                    Stylized educational outline · Not a medical scan or diagnosis.
                  </p>
                </div>
              }
            />
          </div>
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
            {selectedStructureLabel && (
              <p className="mt-1 text-xs font-semibold text-[#2563EB]">
                Picked structure in 3D: {selectedStructureLabel}
              </p>
            )}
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
