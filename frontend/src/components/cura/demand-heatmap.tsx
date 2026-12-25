'use client';

import Link from 'next/link';

interface Cell {
  key: string;
  count: number;
}

/** Single-hue Royal Blue magnitude grid; values remain visible and every cell opens its source events. */
export function DemandHeatmap({
  rows,
  href,
}: {
  rows: Cell[];
  href: (day: number, hour: number) => string;
}) {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const hours = Array.from({ length: 13 }, (_, i) => i + 8);
  const max = Math.max(1, ...rows.map(r => r.count));

  return (
    <div className="demand-heatmap">
      <div className="heatmap-scroll">
        <table>
          <caption>Booking demand · clinic weekday and hour of draft creation</caption>
          <thead>
            <tr>
              <th>Day / IST</th>
              {hours.map(h => (
                <th key={h}>{h}:00</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((day, d) => (
              <tr key={day}>
                <th>{day}</th>
                {hours.map(h => {
                  const count = rows.find(r => r.key === `${d}-${String(h).padStart(2, '0')}`)?.count || 0;
                  const ratio = count / max;
                  return (
                    <td key={h}>
                      <Link
                        href={href(d, h)}
                        style={{
                          background: count ? `rgba(37, 99, 235, ${0.12 + 0.82 * ratio})` : '#F1F5F9',
                          color: ratio > 0.45 ? '#FFFFFF' : '#0F172A',
                        }}
                        aria-label={`${day}, ${h}:00 IST: ${count} drafts started, open records`}
                        title={`${day} ${h}:00 · ${count} drafts`}
                      >
                        {count}
                      </Link>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="chart-footnote">
        Darker shade means more started drafts. Zero is an observed zero, not fabricated activity. Counts and source records are available without hovering.
      </p>
    </div>
  );
}
