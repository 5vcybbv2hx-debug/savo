import React, { useEffect, useRef, useState } from 'react';
import { OLLI_IMAGE, pickPhrase } from '@/lib/olli';
import { cn } from '@/lib/utils';

/**
 * Zeigt Ollis kurze Reaktionen (Hüpfer/Nicken + Spruch) als Overlay.
 * - max. 2 s (Stempeln) bzw. 1,5 s (Aufgabe), nicht blockierend (pointer-events-none)
 * - kein Ton, keine Vollbild-Anzeige
 * - bei reduzierter Bewegung nur Text, keine Animation
 * - nie über offenen Dialogen/Sheets oder während der Fokus in einem Eingabefeld liegt
 */
const DURATION = { clock_in: 2000, clock_out: 2000, task_done: 1500 };

function motionReduced() {
    return typeof window !== 'undefined'
        && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function blockedByForm() {
    if (document.querySelector('[role="dialog"], [data-radix-dialog-content]')) return true;
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export default function OlliReactions() {
    const [reaction, setReaction] = useState(null);
    const timerRef = useRef(null);

    useEffect(() => {
        const onReact = (event) => {
            const detail = event.detail || {};
            const kind = detail.kind || 'task_done';
            if (blockedByForm()) return;

            let text;
            if (kind === 'clock_out') {
                const hours = Number(detail.hours) || 0;
                const earned = Number(detail.earned) || 0;
                text = `Feierabend! ${hours.toFixed(2).replace('.', ',')} h · ${earned.toFixed(2).replace('.', ',')} €`;
            } else {
                text = detail.text || pickPhrase(kind);
            }

            clearTimeout(timerRef.current);
            setReaction({ kind, text, animate: !motionReduced(), id: Date.now() });
            timerRef.current = setTimeout(() => setReaction(null), DURATION[kind] || 2000);
        };

        window.addEventListener('olli-react', onReact);
        return () => {
            window.removeEventListener('olli-react', onReact);
            clearTimeout(timerRef.current);
        };
    }, []);

    if (!reaction) return null;

    return (
        <div
            key={reaction.id}
            className="fixed left-1/2 -translate-x-1/2 top-[calc(4.5rem+env(safe-area-inset-top))] md:top-6 z-[60] pointer-events-none flex items-center gap-2 max-w-[92vw]"
            role="status"
            aria-live="polite"
        >
            <img
                src={OLLI_IMAGE}
                alt=""
                aria-hidden="true"
                className={cn(
                    'w-11 h-11 shrink-0 object-contain drop-shadow-lg',
                    reaction.animate && (reaction.kind === 'task_done' ? 'olli-nod' : 'olli-hop')
                )}
            />
            <p className={cn(
                'rounded-2xl bg-card border border-border shadow-lg px-3 py-2 text-[13px] font-medium text-foreground leading-snug',
                reaction.animate && 'animate-fade-in'
            )}>
                {reaction.text}
            </p>
        </div>
    );
}