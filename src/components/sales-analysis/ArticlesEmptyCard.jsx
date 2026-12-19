import React from 'react';
import { Card } from '@/components/ui/card';
import { Package } from 'lucide-react';

export default function ArticlesEmptyCard() {
    return (
        <Card className="p-4">
            <p className="card-head-title">Artikel</p>
            <p className="card-head-meta">Verkaufszahlen je Artikel</p>

            <div className="flex items-start gap-3 mt-3 rounded-xl bg-surface p-3">
                <Package className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                <p className="text-[12px] leading-relaxed text-muted-foreground">
                    Zahlen je Artikel erscheinen, sobald ein Bestellbericht importiert ist.
                    Bis dahin zeigt diese Auswertung nur Umsatz, Zahlarten und Personal.
                </p>
            </div>
        </Card>
    );
}