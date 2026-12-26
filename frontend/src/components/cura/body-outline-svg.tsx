'use client';

import type { AreaMeta } from './body-areas';

export interface BodyOutlineSvgProps {
  view: 'front' | 'back';
  pins: AreaMeta[];
  selectedTag: string;
  onSelect: (tag: string) => void;
  noteCounts?: Map<string, number>;
  maxWidthClass?: string;
  ariaLabel?: string;
}

/**
 * Shared accessible 2D inline SVG outline used as the non-3D fallback on
 * both /body-guide and /my/body-map.
 */
export function BodyOutlineSvg({
  view,
  pins,
  selectedTag,
  onSelect,
  noteCounts,
  maxWidthClass = 'max-w-[270px]',
  ariaLabel,
}: BodyOutlineSvgProps) {
  return (
    <svg
      viewBox="0 0 240 420"
      className={`h-auto w-full ${maxWidthClass}`}
      role="img"
      aria-label={
        ariaLabel ||
        `Stylized ${view} human body outline with selectable intake grouping pins`
      }
    >
      <g fill="#E0F2FE" fillOpacity="0.65" stroke="#60A5FA" strokeWidth="1.8" strokeLinejoin="round">
        <circle cx="120" cy="52" r="26" />
        <rect x="108" y="78" width="24" height="18" rx="6" />
        <path d="M84 96 C92 92 148 92 156 96 C168 102 174 120 178 164 L184 222 C185 230 173 232 171 224 L162 172 L156 144 L154 228 L148 390 C148 398 130 398 128 390 L122 252 L118 252 L112 390 C110 398 92 398 92 390 L86 228 L84 144 L78 172 L69 224 C67 232 55 230 56 222 L62 164 C66 120 72 102 84 96 Z" />
      </g>
      {view === 'back' && (
        <line x1="120" y1="96" x2="120" y2="210" stroke="#3B82F6" strokeDasharray="4 4" strokeWidth="1.5" />
      )}
      {pins.map(pin => {
        const count = noteCounts?.get(pin.tag) || 0;
        const isActive = selectedTag === pin.tag;
        const filled = isActive || count > 0;
        return (
          <g
            key={pin.tag}
            transform={`translate(${pin.cx}, ${pin.cy})`}
            role="button"
            tabIndex={0}
            aria-label={
              noteCounts
                ? `${pin.tag}: ${count} open notes`
                : `Select intake area: ${pin.tag}`
            }
            aria-pressed={isActive}
            onClick={() => onSelect(pin.tag)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(pin.tag);
              }
            }}
            className="cursor-pointer outline-none"
          >
            <circle
              r={isActive ? 14 : 10}
              fill={filled ? '#2563EB' : '#FFFFFF'}
              fillOpacity={filled ? 0.2 : 0.85}
            />
            <circle
              r={count > 0 ? 8.5 : isActive ? 7.5 : 5.5}
              fill={filled ? '#2563EB' : '#0EA5E9'}
              stroke="#FFFFFF"
              strokeWidth="2.2"
            />
            {count > 0 && (
              <text textAnchor="middle" dy="3.2" fontSize="9" fontWeight="700" fill="#FFFFFF">
                {count}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
