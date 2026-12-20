/**
 * WhatsApp-Text für die Antwort auf eine Reservierungsanfrage.
 *
 * Es gibt im Projekt keinen automatischen WhatsApp-Versand — deshalb wird ein
 * fertiger Text erzeugt, den der Manager mit einem Tipp über wa.me abschickt.
 * Ohne Telefonnummer wird kein Link gebaut (keine Nummern erfinden).
 */

const GUEST_BRAND = 'SAVO Lounge Club';

export function formatDateDE(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || '');
}

/** Telefonnummer → wa.me-Format (nur Ziffern, deutsche 0 → 49). */
export function waNumber(phone) {
    let digits = String(phone || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('00')) digits = digits.slice(2);
    else if (digits.startsWith('0')) digits = `49${digits.slice(1)}`;
    return digits.length >= 8 ? digits : '';
}

export function buildGuestMessage(request, outcome) {
    const firstName = String(request?.name || '').trim().split(/\s+/)[0];
    const greeting = firstName ? `Hallo ${firstName}` : 'Hallo';
    const date = formatDateDE(request?.reservation_date);
    const time = request?.reservation_time || '';
    const people = Number(request?.party_size) || 0;
    const who = `${people} ${people === 1 ? 'Person' : 'Personen'}`;

    if (outcome === 'confirm') {
        return `${greeting}, deine Tischreservierung im ${GUEST_BRAND} ist bestätigt: ${date} um ${time} für ${who}. Wir freuen uns auf dich!`;
    }
    return `${greeting}, leider können wir deine Tischreservierung am ${date} um ${time} für ${who} nicht bestätigen. Melde dich gern telefonisch bei uns, vielleicht finden wir einen anderen Termin.`;
}

/** wa.me-Link oder '' wenn keine brauchbare Nummer hinterlegt ist. */
export function buildWhatsAppLink(request, outcome) {
    const number = waNumber(request?.phone);
    if (!number) return '';
    return `https://wa.me/${number}?text=${encodeURIComponent(buildGuestMessage(request, outcome))}`;
}