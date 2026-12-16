/**
 * berlinDate.ts — Datums-Helfer (Europe/Berlin) für geplante Prüf-Funktionen.
 * Wird von checkMissingDailyRevenue und checkMonthlyClosing gemeinsam genutzt.
 */

const TZ = 'Europe/Berlin';

/** Datum in Berlin als 'YYYY-MM-DD', offset in Tagen (negativ = Vergangenheit) */
export function berlinDate(offsetDays = 0): string {
    const d = new Date(Date.now() + offsetDays * 86400000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** 'YYYY-MM-DD' → 'DD.MM.YYYY' */
export function germanDate(iso: string): string {
    const [y, m, d] = iso.split('-');
    return `${d}.${m}.${y}`;
}

/** Wochentag eines 'YYYY-MM-DD': 1 = Montag … 7 = Sonntag */
export function weekdayOfIso(iso: string): number {
    const [y, m, d] = iso.split('-').map(Number);
    return weekdayOf(y, m, d);
}

/** Wochentag aus Jahr/Monat/Tag: 1 = Montag … 7 = Sonntag */
export function weekdayOf(year: number, month: number, day: number): number {
    const d = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    return d === 0 ? 7 : d;
}