import React, { useState } from 'react';
import { OLLI_IMAGE } from '@/lib/olli';
import OlliSheet from '@/components/olli/OlliSheet';

/**
 * Ollis Avatar für die Kopfzeile (ca. 40 px). Bild freigestellt und transparent,
 * kein Kasten dahinter. Tippen öffnet Ollis Chat.
 */
export default function OlliAssistant() {
    const [open, setOpen] = useState(false);

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label="Olli fragen"
                title="Olli fragen"
                className="w-10 h-10 shrink-0 flex items-center justify-center bg-transparent active:scale-95 transition-transform"
            >
                <img
                    src={OLLI_IMAGE}
                    alt="Olli"
                    width="40"
                    height="40"
                    draggable={false}
                    className="w-10 h-10 object-contain drop-shadow-sm select-none"
                />
            </button>
            <OlliSheet open={open} onOpenChange={setOpen} />
        </>
    );
}