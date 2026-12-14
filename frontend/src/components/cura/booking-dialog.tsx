'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function BookingDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const dialog = ref.current;
        if (!dialog || dialog.open) return;
        dialog.showModal();
        return () => { if (dialog.open) dialog.close(); };
    }, []);
    return <dialog ref={ref} className="veya-dialog" aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }}>
        <button className="icon-button veya-dialog-close" type="button" onClick={onClose} aria-label="Close dialog"><X size={20}/></button>
        {children}
    </dialog>;
}
