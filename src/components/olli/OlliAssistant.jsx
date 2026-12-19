import React, { useState } from 'react';
import { OLLI_IMAGE } from '@/lib/olli';
import OlliSheet from '@/components/olli/OlliSheet';

/**
 * Runder Avatar-Button unten rechts (ca. 56 px). Tippen öffnet Ollis Chat.
 * Kein Vollbild, kein eigener Menüpunkt.
 */
export default function OlliAssistant() {
    const [open, setOpen] = useState(false);

    return (
        <>
            <button
                onClick={() => setOpen(true)}
                aria-label="Olli fragen"
                title="Olli fragen"
                className="fixed right-4 bottom-[calc(9.5rem+env(safe-area-inset-bottom))] md:bottom-24 z-40 w-14 h-14 rounded-full bg-card border border-border shadow-lg flex items-center justify-center overflow-hidden active:scale-95 transition-transform"
            >
                <img
                    src={OLLI_IMAGE}
                    alt="Olli"
                    className="w-full h-full object-contain p-0.5"
                />
            </button>
            <OlliSheet open={open} onOpenChange={setOpen} />
        </>
    );
}