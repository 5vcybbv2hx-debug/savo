import React from 'react';
import { Package, Upload } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

/**
 * Ehrlicher Leerzustand: für den Zeitraum liegt kein Verkaufsbericht vor.
 * Der Knopf öffnet den Import (PDF oder CSV) — dort gibt es Vorschau und
 * Dublettenprüfung, bevor gespeichert wird.
 */
export default function SalesReportEmptyCard({ label, onUpload }) {
    return (
        <Card className="p-4">
            <p className="card-head-title">Artikel</p>
            <p className="card-head-meta">Verkaufszahlen je Artikel</p>

            <div className="flex items-start gap-3 mt-3 rounded-xl bg-surface p-3">
                <Package className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                <div className="min-w-0">
                    <p className="text-[13px] font-medium text-foreground">
                        Für {label} liegt noch keine Verkaufsübersicht vor
                    </p>
                    <p className="text-[12px] leading-relaxed text-muted-foreground mt-1">
                        Der Verkaufsbericht (PDF oder CSV) liefert die Mengen je Artikel.
                        Nach dem Hochladen wird er ausgelesen und hier einsortiert.
                    </p>
                </div>
            </div>

            <Button className="w-full mt-3" onClick={onUpload}>
                <Upload className="w-4 h-4" />
                Verkaufsbericht hochladen
            </Button>
        </Card>
    );
}