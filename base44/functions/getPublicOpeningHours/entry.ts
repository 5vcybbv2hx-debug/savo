import { createClientFromRequest } from 'npm:@base44/sdk@0.8.6';
import { berlinDate } from '../../shared/berlinDate.ts';

// ── Öffentliche Öffnungszeiten für die Website ──────────────────────────────
// Wird von der öffentlichen Website (savo-lounge-club.de) aufgerufen,
// um die Öffnungszeiten-Sektion live aus der App zu beziehen.
//
// Liefert:
//   - opening_hours: CompanyInfo.opening_hours (JSON-String) geparst als Objekt
//     (Struktur: { mo/di/mi/do/fr/sa/so: { open: boolean, from: "HH:MM", to: "HH:MM" } })
//   - special_days: alle OpeningHours-Datensätze mit is_special_day = true und
//     special_date >= heute (Berliner Datum), aufsteigend nach Datum.
//     Quelle ist ausschließlich die Sonderöffnungspflege in OpeningHours —
//     es werden keine Zeilen erzeugt und nichts pro Datum zusammengefasst:
//     mehrere Einträge am selben Tag (z. B. 24.12. vormittags + abends) bleiben erhalten.
//     Pro Eintrag: date, title, is_closed, is_special_opening,
//     opening_time_override, closing_time_override.
//
// Sicherheitsregeln:
//   - Nur öffentliche Felder, keine internen Notizen/updated_by etc.
//   - Bei Fehler: 500 mit error-Objekt (wie getPublicEvents)
Deno.serve(async (req: Request) => {
    const headers = {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
    };

    if (req.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers });
    }

    try {
        const base44 = createClientFromRequest(req);

        // 1. CompanyInfo-Singleton → opening_hours (JSON-String)
        const companies = await base44.asServiceRole.entities.CompanyInfo.list();
        const company = (companies || [])[0];
        let opening_hours: any = null;
        if (company?.opening_hours) {
            try {
                opening_hours = JSON.parse(company.opening_hours);
            } catch {
                opening_hours = null;
            }
        }

        // 2. Sonderöffnungstage aus OpeningHours — ab heute (Berliner Datum)
        const todayStr = berlinDate(0);

        const rows = await base44.asServiceRole.entities.OpeningHours.filter(
            { is_special_day: true },
            'special_date',
            500
        );
        const list = Array.isArray(rows) ? rows : (rows?.items || []);

        const special_days = list
            .map((d: any) => ({
                date: d.special_date ? String(d.special_date).slice(0, 10) : '',
                title: d.special_name || '',
                is_closed: d.is_closed === true,
                is_special_opening: d.is_closed !== true,
                opening_time_override: d.open_time || null,
                closing_time_override: d.close_time || null,
            }))
            .filter((d: any) => d.date && d.date >= todayStr)
            .sort((a: any, b: any) => a.date.localeCompare(b.date));

        return Response.json({ opening_hours, special_days }, { headers });
    } catch (error) {
        console.error('getPublicOpeningHours error:', error);
        return Response.json({ opening_hours: null, special_days: [], error: 'Failed to load opening hours' }, { status: 500, headers });
    }
});