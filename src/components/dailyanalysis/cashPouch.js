import { format, parseISO } from 'date-fns';
import { round2, fmtEUR, fmtSigned } from './cashBagDenoms';

/**
 * Geldbeutel-Abrechnung je Person (Tagesabschluss).
 * Soll = Wechselgeld-Sockel + Bar-Umsatz − bar ausgezahlter Lohn.
 * Ist  = nur Scheine (50/20/10/5). Münzen werden nicht gezählt.
 */

export const DEFAULT_FLOAT = 173;
export const POUCH_BILLS = [50, 20, 10, 5];

/** Lohn bar auszahlen: auf den nächsten 5 € aufrunden. */
export const roundUpTo5 = (amount) => {
    const value = round2(amount);
    if (value <= 0) return 0;
    return Math.ceil(value / 5) * 5;
};

export const pouchSoll = (floatAmount, barRevenue, wagePaid) => round2(
    (Number(floatAmount) || 0) + (Number(barRevenue) || 0) - (Number(wagePaid) || 0)
);

export const pouchIst = (row) => round2(
    POUCH_BILLS.reduce((sum, bill) => sum + bill * (Number(row?.[`n${bill}`]) || 0), 0)
);

/** Differenz nur, wenn gezählt wurde — sonst null (Zeile bleibt leer). */
export const pouchDiff = (row) => {
    if (!row?.is_counted) return null;
    return round2(pouchIst(row) - pouchSoll(row.float_amount, row.bar_revenue, row.wage_paid));
};

export const pouchDiffClass = (diff) => {
    if (diff == null) return 'text-muted-foreground';
    if (diff > 0) return 'text-status-ok';
    if (diff < 0) return 'text-status-danger';
    return 'text-foreground';
};

/** Zeilen als Text für WhatsApp/Mail in die Zwischenablage. */
export function buildPouchText(date, rows) {
    const list = rows || [];
    const counted = list.filter((row) => row.is_counted);
    const soll = round2(counted.reduce((sum, row) => sum + pouchSoll(row.float_amount, row.bar_revenue, row.wage_paid), 0));
    const ist = round2(counted.reduce((sum, row) => sum + pouchIst(row), 0));

    const lines = [`Geldbeutel ${format(parseISO(date), 'dd.MM.yyyy')}`, ''];

    list.forEach((row) => {
        const name = (row.employee_name || 'Ohne Namen').trim();
        const register = (row.register_label || '').trim();
        lines.push(register ? `${name} · ${register}` : name);
        lines.push(`  Bar ${fmtEUR(row.bar_revenue)} · Lohn exakt ${fmtEUR(row.wage_exact)} · ausgezahlt ${fmtEUR(row.wage_paid)}`);
        if (row.is_counted) {
            const diff = round2(pouchIst(row) - pouchSoll(row.float_amount, row.bar_revenue, row.wage_paid));
            lines.push(`  Soll ${fmtEUR(pouchSoll(row.float_amount, row.bar_revenue, row.wage_paid))} · Ist ${fmtEUR(pouchIst(row))} · Differenz ${fmtSigned(diff)}`);
        } else {
            lines.push(`  Soll ${fmtEUR(pouchSoll(row.float_amount, row.bar_revenue, row.wage_paid))} · nicht gezählt`);
        }
        if (row.note) lines.push(`  Notiz: ${row.note}`);
    });

    lines.push('');
    lines.push(`Summe (${counted.length} von ${list.length} gezählt)`);
    lines.push(`  Soll ${fmtEUR(soll)} · Ist ${fmtEUR(ist)} · Differenz ${fmtSigned(round2(ist - soll))}`);

    return lines.join('\n');
}