'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PhoneCall, History, RotateCw, SlidersHorizontal } from 'lucide-react';
import { useBackendStatus } from '@/components/backend-status-provider';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const STATUS_LABELS = {
  checking: 'Checking',
  online: 'Online',
  unavailable: 'Unavailable',
} as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { status, runHealthCheck } = useBackendStatus();

  const isCallsRoute = pathname?.startsWith('/calls') ?? false;
  const isSettingsRoute = pathname?.startsWith('/settings') ?? false;
  const isHomeRoute = !isCallsRoute && !isSettingsRoute;

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4 sm:gap-6 min-w-0">
            <Link
              href="/dev/voice"
              className="flex items-center gap-2.5 text-foreground hover:opacity-90 transition-opacity shrink-0"
            >
              <span
                className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"
                aria-hidden="true"
              >
                <PhoneCall className="size-4" />
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-[15px] font-semibold tracking-tight">CallSathi</span>
                <span className="text-[11px] text-muted-foreground hidden sm:inline">
                  AI Call Receptionist
                </span>
              </span>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="flex items-center gap-0.5 sm:gap-1 rounded-lg border border-border bg-secondary/70 p-0.5"
            >
              <Link
                href="/dev/voice"
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs sm:px-3 sm:text-sm font-medium transition-colors',
                  isHomeRoute
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                aria-current={isHomeRoute ? 'page' : undefined}
              >
                <PhoneCall className="size-3.5" />
                <span>Call</span>
              </Link>
              <Link
                href="/calls"
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs sm:px-3 sm:text-sm font-medium transition-colors',
                  isCallsRoute
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                aria-current={isCallsRoute ? 'page' : undefined}
              >
                <History className="size-3.5" />
                <span>Calls</span>
              </Link>
              <Link
                href="/settings"
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs sm:px-3 sm:text-sm font-medium transition-colors',
                  isSettingsRoute
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                aria-current={isSettingsRoute ? 'page' : undefined}
              >
                <SlidersHorizontal className="size-3.5" />
                <span>Settings</span>
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className={cn(
                'status-pill inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium',
                status === 'online' && 'border-emerald-200 bg-emerald-50 text-emerald-900',
                status === 'checking' && 'border-amber-200 bg-amber-50 text-amber-900',
                status === 'unavailable' && 'border-rose-200 bg-rose-50 text-rose-900'
              )}
              role="status"
              aria-label={`Backend connection status: ${STATUS_LABELS[status]}`}
            >
              <span
                className={cn(
                  'status-dot size-1.5 rounded-full shrink-0',
                  status === 'online' && 'bg-emerald-600',
                  status === 'checking' && 'bg-amber-500 animate-pulse',
                  status === 'unavailable' && 'bg-rose-600'
                )}
                aria-hidden="true"
              />
              <span className="status-text">{STATUS_LABELS[status]}</span>
            </div>

            {status === 'unavailable' && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-7 rounded-full"
                onClick={() => void runHealthCheck()}
                aria-label="Retry backend connection from header"
                title="Retry backend connection"
              >
                <RotateCw className="size-3.5" />
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t border-border/70 py-4">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-1 px-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>CallSathi · Answering calls in Hindi &amp; Hinglish on behalf of the owner</span>
          <span>Local workspace</span>
        </div>
      </footer>
    </div>
  );
}
