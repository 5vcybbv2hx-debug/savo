import React from 'react';
import { Check, User2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const RHYTHM_LABEL = {
    keine: 'einmalig',
    wöchentlich: 'wöchentlich',
    zweiwöchentlich: 'alle 2 Wochen',
    monatlich: 'monatlich',
};

/** Manager-Ansicht: aus Aushilfen-Vorschlägen annehmen oder ablehnen. */
export default function ZuverdienstVorschlaege({ proposals, onApprove, onReject }) {
    return (
        <section className="space-y-2">
            <div className="px-1">
                <p className="text-[13.5px] font-medium text-foreground tracking-tight">Vorschläge</p>
                <p className="text-[11.5px] text-muted-foreground">Von Aushilfen eingereicht — annehmen oder ablehnen</p>
            </div>
            {proposals.map(todo => (
                <Card key={todo.id} className="p-4 space-y-3">
                    <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground leading-snug">{todo.title}</p>
                        {todo.description && (
                            <p className="text-[12px] text-muted-foreground mt-1 whitespace-pre-line">{todo.description}</p>
                        )}
                        <div className="flex flex-wrap gap-1.5 mt-2">
                            <span className="chip bg-surface text-muted-foreground">{RHYTHM_LABEL[todo.recurrence] || 'einmalig'}</span>
                            {todo.created_by_name && (
                                <span className="chip bg-surface text-muted-foreground flex items-center gap-1">
                                    <User2 className="w-3 h-3" />
                                    {todo.created_by_name}
                                </span>
                            )}
                        </div>
                    </div>
                    <div className="flex gap-2">
                        <Button onClick={() => onApprove(todo)} className="h-10 flex-1">
                            <Check className="w-4 h-4 mr-1.5" />
                            Annehmen
                        </Button>
                        <Button onClick={() => onReject(todo)} variant="outline" className="h-10 flex-1">
                            Ablehnen
                        </Button>
                    </div>
                </Card>
            ))}
        </section>
    );
}