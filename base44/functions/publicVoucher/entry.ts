import { createClientFromRequest } from 'npm:@base44/sdk@0.8.71';

// Öffentliche Gutschein-Abfrage für die Gästeseite (savo-lounge-club.de/gutschein).
// Kein Login nötig: die Kombination aus Gutscheinnummer und Zugriffs-Code (access_token)
// ist der Schlüssel. Es werden ausschließlich gast-taugliche Felder zurückgegeben —
// niemals Tokens, IDs oder Notizen.

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
};

const PUBLIC_FIELDS = [
  'voucher_number',
  'remaining_value',
  'original_value',
  'status',
  'issue_date',
  'holder_name',
];

const OPEN_STATUSES = ['offen', 'teilweise_eingelöst'];

function json(body, status = 200) {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

export default async function (req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    const base44 = createClientFromRequest(req);
    const url = new URL(req.url);
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};

    // Parameter tolerant lesen: GET-Query und POST-Body, je mit allen gebräuchlichen Namen
    const pick = (...keys) => {
      for (const key of keys) {
        const value = body?.[key] ?? url.searchParams.get(key);
        if (value !== undefined && value !== null && String(value).trim() !== '') {
          return String(value).trim();
        }
      }
      return null;
    };

    const nrRaw = pick('nr', 'number', 'voucher_number');
    const tokenRaw = pick('t', 'token', 'access_token');

    // Ohne Nummer oder Code gibt es nichts zu finden
    if (!nrRaw || !tokenRaw) return json({ voucher: null });

    // Nummer als Zahl UND als String suchen (Altdaten können als Text gespeichert sein)
    const nrAsNumber = Number(nrRaw.replace(',', '.'));
    const numberCandidates = Number.isFinite(nrAsNumber) ? [nrAsNumber, nrRaw] : [nrRaw];

    const vouchers = await base44.asServiceRole.entities.Voucher.filter({
      voucher_number: { $in: numberCandidates },
      status: { $in: OPEN_STATUSES },
    });

    // Code-Vergleich ohne Beachtung der Groß-/Kleinschreibung
    const token = tokenRaw.toLowerCase();
    const match = (vouchers || []).find(
      (voucher) => String(voucher.access_token ?? '').trim().toLowerCase() === token
    );

    if (!match) return json({ voucher: null });

    const voucher = {};
    for (const field of PUBLIC_FIELDS) {
      if (match[field] !== undefined && match[field] !== null) voucher[field] = match[field];
    }

    return json({ voucher });
  } catch (error) {
    // Lesefehler sichtbar machen, statt stillschweigend null zu liefern
    console.error('publicVoucher fehlgeschlagen:', error?.message || error);
    return json(
      { error: 'Gutschein konnte nicht geladen werden', detail: error?.message || String(error) },
      500
    );
  }
}