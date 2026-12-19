import React, { useEffect, useState } from 'react';
import { isOlliEnabled } from '@/lib/olli';

/**
 * Ollis Sprechblase auf "Heute": ein Satz zur aktuellen Lage.
 * Optik wie in der Gäste-App — dunkle Blase, SAVO-blauer Rand, 13,5 px, Radius 16.
 * Ist Olli in den Einstellungen ausgeschaltet, bleibt die Blase weg.
 */
export default function OlliBubble({ text, onClick }) {
    const [enabled, setEnabled] = useState(isOlliEnabled);

    useEffect(() => {
        const update = () => setEnabled(isOlliEnabled());
        window.addEventListener('olli-pref-change', update);
        window.addEventListener('storage', update);
        return () => {
            window.removeEventListener('olli-pref-change', update);
            window.removeEventListener('storage', update);
        };
    }, []);

    if (!enabled || !text) return null;

    return (
        <button
            type="button"
            onClick={onClick}
            aria-label="Olli fragen"
            className="olli-bubble mt-2 max-w-full rounded-[16px] px-3 py-2 text-left text-[13.5px] leading-snug transition-transform active:scale-[0.98]"
        >
            {text}
        </button>
    );
}