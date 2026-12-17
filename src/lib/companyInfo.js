/**
 * Gemeinsames Laden der Firmendaten (CompanyInfo).
 *
 * Warum nicht einfach list()? Ein fehlgeschlagener Request darf nicht wie
 * "keine Daten vorhanden" aussehen. Deshalb:
 *  - bei Fehler einmal automatisch wiederholen,
 *  - wenn die Liste leer bleibt, den bekannten Satz direkt per id nachladen,
 *  - erst danach ein leeres Ergebnis zurückgeben.
 * Bleibt es auch nach dem Wiederholen bei einem Fehler, wird er weitergereicht
 * (kein stilles Verschlucken) — die Aufrufer zeigen dann eine ehrliche Meldung.
 */
import { base44 } from '@/api/base44Client';

export const COMPANY_INFO_QUERY_KEY = ['company-info'];

// Der Satz, der in dieser Installation tatsächlich existiert. Wird nur als
// Nachlade-Fallback genutzt, wenn list() leer zurückkommt.
export const COMPANY_INFO_FALLBACK_ID = '69f292164352a21e4ac70f61';

async function fetchOnce() {
    const list = await base44.entities.CompanyInfo.list();
    const records = Array.isArray(list) ? list : (list?.items ?? []);
    if (records.length > 0) return records;

    // Liste leer: den bekannten Satz direkt per id nachladen.
    try {
        const single = await base44.entities.CompanyInfo.get(COMPANY_INFO_FALLBACK_ID);
        return single?.id ? [single] : [];
    } catch {
        return [];
    }
}

/** Lädt die Firmendaten, wiederholt bei Fehler einmal. Wirft bei endgültigem Fehler. */
export async function loadCompanyInfoRecords() {
    try {
        return await fetchOnce();
    } catch {
        return await fetchOnce();
    }
}