import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';

const PRESETS = [
    { key: 'stempel', label: 'Stempel vergessen', text: 'Ich habe vergessen zu stempeln. Bitte die Zeit nachtragen.' },
];

/**
 * Notiz an den Chef: legt eine Aufgabe für die Leitung an.
 */
export default function NoteToBossSheet({ open, onOpenChange, authorName, assignedTo, currentUserEmail }) {
    const queryClient = useQueryClient();
    const [text, setText] = useState('');

    const send = useMutation({
        mutationFn: (description) => base44.entities.TodoItem.create({
            title: `Notiz von ${authorName || 'Team'}`,
            description,
            status: 'offen',
            category: 'aufgabe',
            priority: 'mittel',
            assigned_to: assignedTo,
            created_by: currentUserEmail,
            created_at_time: format(new Date(), 'HH:mm'),
        }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['todos'] });
            queryClient.invalidateQueries({ queryKey: ['heute-todos'] });
            setText('');
            toast.success('Notiz gesendet');
            onOpenChange(false);
        },
        onError: () => toast.error('Notiz konnte nicht gesendet werden'),
    });

    const handleSubmit = () => {
        const description = text.trim();
        if (!description) return;
        send.mutate(description);
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="bottom" className="rounded-t-2xl px-5 pt-5 pb-10">
                <SheetHeader>
                    <SheetTitle className="text-[15px] font-semibold text-left">Notiz an Chef</SheetTitle>
                </SheetHeader>

                <div className="mt-4 space-y-3">
                    <textarea
                        value={text}
                        onChange={e => setText(e.target.value)}
                        rows={4}
                        placeholder="Was soll die Leitung wissen?"
                        className="w-full rounded-xl bg-surface border border-border px-3 py-2.5 text-[13.5px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 resize-none"
                    />

                    <div className="flex flex-wrap gap-2">
                        {PRESETS.map(p => (
                            <button
                                key={p.key}
                                onClick={() => setText(p.text)}
                                className="chip bg-secondary text-muted-foreground hover:text-foreground px-3 py-1.5"
                            >
                                {p.label}
                            </button>
                        ))}
                    </div>

                    <Button
                        onClick={handleSubmit}
                        disabled={!text.trim() || send.isPending}
                        className="w-full h-11 rounded-xl bg-primary text-primary-foreground"
                    >
                        {send.isPending ? 'Wird gesendet…' : 'Senden'}
                    </Button>
                </div>
            </SheetContent>
        </Sheet>
    );
}