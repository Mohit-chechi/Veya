'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertCircle, Phone, RefreshCw } from 'lucide-react';

const CLINIC_PHONE = process.env.NEXT_PUBLIC_CLINIC_PHONE || '+91 80 4000 1234';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Veya route error:', error);
  }, [error]);

  return (
    <div className="page-container">
      <div className="access-card surface-card" role="alert">
        <AlertCircle size={34} aria-hidden="true" />
        <h1>Something went wrong loading this page.</h1>
        <p>
          Try refreshing this view. If the issue continues, you can still reach clinic reception directly by phone.
        </p>
        <p className="fine-print">
          <Phone size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />
          Reception: {CLINIC_PHONE} · For immediate emergency help in India, call 112.
        </p>
        <div className="veya-actions" style={{ justifyContent: 'center', marginTop: 8 }}>
          <button type="button" className="btn primary" onClick={reset}>
            <RefreshCw size={16} /> Try again
          </button>
          <Link className="btn outline" href="/">
            Return home
          </Link>
        </div>
      </div>
    </div>
  );
}
