/**
 * Umsatz-Analyse — Monatsanalyse (Umsatz, Zahlarten, Personal) für Manager,
 * darunter der bestehende Mehrjahres-Vergleich.
 */
import React from 'react';
import MonatsAnalyse from '@/components/revenue/MonatsAnalyse';
import MultiYearHistory from '@/components/revenue/MultiYearHistory';

export default function RevenueHistory() {
    return (
        <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-6">
            <MonatsAnalyse />
            <MultiYearHistory />
        </div>
    );
}