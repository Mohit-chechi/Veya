'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Box, Image as ImageIcon, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ANATOMY_ATTRIBUTION } from './anatomy-region-map';
import type { AnatomyViewer3DProps } from './anatomy-viewer-3d';

const LazyAnatomyViewer3D = dynamic(() => import('./anatomy-viewer-3d'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[430px] flex-col items-center justify-center gap-2 rounded-2xl border border-[#DBEAFE] bg-[radial-gradient(circle_at_50%_30%,#FFFFFF_0%,#EFF6FF_58%,#EBFBF4_100%)] text-center sm:h-[500px]">
      <Loader2 size={24} className="animate-spin text-[#2563EB]" />
      <p className="text-xs font-semibold text-[#0F172A]">Preparing interactive 3D viewer…</p>
      <p className="text-[11px] text-[#64748B]">Lazy-loaded only on this page</p>
    </div>
  ),
});

function detectWebGL(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

export interface AnatomyStageProps
  extends Omit<AnatomyViewer3DProps, 'onFallbackTo2D'> {
  fallback2D: React.ReactNode;
}

/**
 * Hosts the lazy-loaded CC BY 4.0 3D anatomy viewer with a persistent 2D SVG
 * alternative and automatic WebGL fallback. Only ever imported on
 * /body-guide and /my/body-map.
 */
export function AnatomyStage({
  fallback2D,
  selectedTag,
  onSelectTag,
  allowedTags,
  noteCounts,
  view,
  onViewChange,
  compact = false,
}: AnatomyStageProps) {
  const [mode, setMode] = useState<'3d' | '2d'>('3d');
  const [webglStatus, setWebglStatus] = useState<'checking' | 'ok' | 'unavailable'>('checking');
  const [fallbackReason, setFallbackReason] = useState('');

  useEffect(() => {
    const supported = detectWebGL();
    if (supported) {
      setWebglStatus('ok');
    } else {
      setWebglStatus('unavailable');
      setFallbackReason('Interactive 3D requires WebGL, which is unavailable on this browser or device.');
      setMode('2d');
    }
  }, []);

  const show3D = mode === '3d' && webglStatus === 'ok';

  return (
    <div className="min-w-0 space-y-3">
      {/* Mode toggle (3D Model vs accessible 2D outline) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex rounded-full border border-[#CBD5E1] bg-white p-0.5"
          role="group"
          aria-label="Body view mode"
        >
          <button
            type="button"
            aria-pressed={show3D}
            disabled={webglStatus !== 'ok'}
            onClick={() => {
              setFallbackReason('');
              setMode('3d');
            }}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition disabled:opacity-45',
              show3D ? 'bg-[#2563EB] text-white' : 'text-[#475569] hover:text-[#0F172A]'
            )}
          >
            <Box size={12} aria-hidden="true" />
            3D Anatomy
          </button>
          <button
            type="button"
            aria-pressed={!show3D}
            onClick={() => setMode('2d')}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition',
              !show3D ? 'bg-[#2563EB] text-white' : 'text-[#475569] hover:text-[#0F172A]'
            )}
          >
            <ImageIcon size={12} aria-hidden="true" />
            2D Outline
          </button>
        </div>

        <span className="text-[11px] font-medium text-[#64748B]">
          Educational only · Not a diagnosis
        </span>
      </div>

      {fallbackReason && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900"
        >
          {fallbackReason} Showing the accessible 2D outline instead.
        </div>
      )}

      {show3D ? (
        <LazyAnatomyViewer3D
          selectedTag={selectedTag}
          onSelectTag={onSelectTag}
          allowedTags={allowedTags}
          noteCounts={noteCounts}
          view={view}
          onViewChange={onViewChange}
          compact={compact}
          onFallbackTo2D={reason => {
            setFallbackReason(reason || '3D rendering fell back to the 2D outline.');
            setMode('2d');
          }}
        />
      ) : (
        <div className="space-y-2">
          {fallback2D}
          <p className="text-center text-[10px] leading-relaxed text-[#64748B]">
            3D anatomy data option: {ANATOMY_ATTRIBUTION}
          </p>
        </div>
      )}
    </div>
  );
}
