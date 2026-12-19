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
                className="fixed right-4 bottom-[calc(9.5rem+env(safe-area-inset-bottom))] md:bottom-24 z-40 w-14 h-14 rounded-full bg-transparent flex items-center justify-center overflow-visible active:scale-95 transition-transform"
            >
                <img
                    src={OLLI_IMAGE}
                    alt="Olli"
                    width="56"
                    height="56"
                    draggable={false}
                    className="w-14 h-14 object-contain drop-shadow-lg select-none"
                />
            </button>
            <OlliSheet open={open} onOpenChange={setOpen} />
        </>
    );
}