import React, { useState } from 'react';
import { OLLI_IMAGE } from '@/lib/olli';
import OlliSheet from '@/components/olli/OlliSheet';

/**
 * Ollis Avatar für die Kopfzeile (56 px). Bild freigestellt und transparent,
 * ohne Ring, Rahmen oder Fläche dahinter. Tippen öffnet Ollis Chat.
 */
export default function OlliAssistant({ open: openProp, onOpenChange }) {
    const [internalOpen, setInternalOpen] = useState(false);
    const open = openProp ?? internalOpen;
    const setOpen = onOpenChange ?? setInternalOpen;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label="Olli fragen"
                title="Olli fragen"
                className="w-14 h-14 shrink-0 flex items-center justify-center bg-transparent active:scale-95 transition-transform"
            >
                <img
                    src={OLLI_IMAGE}
                    alt="Olli"
                    width="56"
                    height="56"
                    draggable={false}
                    className="w-14 h-14 object-contain select-none"
                />
            </button>
            <OlliSheet open={open} onOpenChange={setOpen} />
        </>
    );
}