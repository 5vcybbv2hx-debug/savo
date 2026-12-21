/**
 * Nennwerte und Helfer für die Geldbeutel-Zählung.
 */
export const BILLS = [50, 20, 10, 5];
export const COINS = [2, 1, 0.5, 0.2, 0.1];

export const DEFAULT_TARGET = 173;

export const denomKey = (value) => {
    if (value === 0.5) return '0.50';
    if (value === 0.2) return '0.20';
    if (value === 0.1) return '0.10';
    return String(value);
};

export const denomLabel = (value) => (
    value >= 1 ? `${value} €` : `${value.toFixed(2).replace('.', ',')} €`
);

export const emptyCounts = () => BILLS.concat(COINS).reduce((acc, value) => {
    acc[denomKey(value)] = 0;
    return acc;
}, {});

export const round2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;

export const bagTotal = (counts) => round2(
    BILLS.concat(COINS).reduce((sum, value) => sum + value * (Number(counts?.[denomKey(value)]) || 0), 0)
);

export const fmtEUR = (n) => `${round2(n).toLocaleString('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
})} €`;

export const fmtSigned = (n) => {
    const value = round2(n);
    if (value === 0) return '0,00 €';
    return `${value > 0 ? '+' : '−'}${fmtEUR(Math.abs(value))}`;
};

export const diffClass = (n) => (round2(n) === 0 ? 'text-status-ok' : 'text-status-danger');

/** Über dem Soll: Betrag, der an die Kasse abgegeben wird (nur positiv). */
export const kassenAbgabe = (total, target) => {
    const value = round2((Number(total) || 0) - (Number(target) || 0));
    return value > 0 ? value : 0;
};

/** Unter dem Soll: Fehlbetrag (nur positiv). */
export const fehlbetrag = (total, target) => {
    const value = round2((Number(target) || 0) - (Number(total) || 0));
    return value > 0 ? value : 0;
};

/** Schnellwahl für den bar entnommenen Lohn. */
export const WAGE_CHIPS = [10, 20, 50, 100];

/** Soll nach Lohnentnahme: target_total − lohn_entnommen. */
export const sollNachLohn = (target, lohn) => round2((Number(target) || 0) - (Number(lohn) || 0));