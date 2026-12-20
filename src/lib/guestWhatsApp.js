/**
 * Fertige WhatsApp-Texte für Antworten an Gäste (Reservierung + Wusa).
 *
 * Es gibt im Projekt keinen automatischen WhatsApp-Versand — deshalb wird ein
 * fertiger Text erzeugt, den das Team mit einem Tipp über wa.me abschickt.
 * Platzhalter kommen aus den echten Feldern; fehlende Angaben werden
 * weggelassen, damit keine leeren Stellen im Text stehen.
 */

const PHONE = '07433 2600950';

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

const greeting = (name) => {
    const first = String(name || '').trim().split(/\s+/)[0];
    return first ? `Hallo ${first}` : 'Hallo';
};

const persons = (value) => {
    const count = Number(value) || 0;
    return count ? `${count} ${count === 1 ? 'Person' : 'Personen'}` : '';
};

const portions = (value) => {
    const count = Number(value) || 0;
    return count ? `${count} ${count === 1 ? 'Portion' : 'Portionen'}` : '';
};

/** Datum und Uhrzeit als ein Baustein, z. B. „22.12.2026 um 13:00 Uhr". */
const dateTime = (date, time) => {
    if (date && time) return `${date} um ${time} Uhr`;
    return date || (time ? `${time} Uhr` : '');
};

function reservationMessage(request, outcome) {
    const date = formatDateDE(request?.reservation_date);
    const time = String(request?.reservation_time || '').trim();
    const people = persons(request?.party_size);
    const seating = String(request?.seating || '').trim();

    if (outcome === 'confirm') {
        const when = dateTime(date, time);
        let core = [when, people ? `für ${people}` : ''].filter(Boolean).join(' ');
        if (seating) core = core ? `${core}, Bereich ${seating}` : `Bereich ${seating}`;
        const detail = core ? `: ${core}` : '';
        return `${greeting(request?.name)}, Dein Tisch im SAVO ist reserviert${detail}. Wir freuen uns auf Dich! Bei Änderungen einfach hier antworten oder kurz anrufen: ${PHONE}.`;
    }

    const when = dateTime(date, time);
    const forWhen = when ? ` für ${when}` : '';
    const howMany = people ? ` (${people})` : '';
    return `${greeting(request?.name)}, leider können wir Deine Tischanfrage${forWhen}${howMany} nicht bestätigen. Ruf uns gern kurz an unter ${PHONE}, dann finden wir einen anderen Termin.`;
}

function wusaMessage(request, outcome) {
    const date = formatDateDE(request?.pickup_date);
    const time = String(request?.pickup_time || '').trim();
    const amount = portions(request?.quantity);
    const size = String(request?.size || '').trim();
    const label = String(request?.label_text || '').trim();

    if (outcome === 'accept') {
        const pieces = [];
        if (amount) pieces.push(size ? `${amount} ${size}` : amount);
        else if (size) pieces.push(size);
        const pickup = dateTime(date, time);
        if (pickup) pieces.push(`Abholung ${pickup}`);
        if (label) pieces.push(`Etikett: ${label}`);
        const detail = pieces.length ? `: ${pieces.join(', ')}` : '';
        return `${greeting(request?.name)}, Deine Wusa-Vorbestellung ist notiert${detail}. Bis bald im SAVO!`;
    }

    const forWhen = date ? ` für ${date}` : '';
    return `${greeting(request?.name)}, leider können wir Deine Wusa-Vorbestellung${forWhen} nicht annehmen. Ruf uns gern an unter ${PHONE}, dann klären wir es kurz.`;
}

/** kind: 'reservation' | 'wusa' · outcome: 'confirm' | 'reject' (Wusa: 'accept' | 'reject') */
export function buildGuestMessage(kind, request, outcome) {
    return kind === 'wusa' ? wusaMessage(request, outcome) : reservationMessage(request, outcome);
}

/** wa.me-Link oder '' wenn keine brauchbare Nummer hinterlegt ist. */
export function buildWhatsAppLink(kind, request, outcome) {
    const number = waNumber(request?.phone);
    if (!number) return '';
    return `https://wa.me/${number}?text=${encodeURIComponent(buildGuestMessage(kind, request, outcome))}`;
}