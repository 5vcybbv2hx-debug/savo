// Trinkgeld wird prozentual berechnet: Gesamtumsatz des Tages × tip_percentage,
// verteilt auf die anwesenden Personen.

export const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

// Gesamt-Trinkgeld eines Tages, kaufmännisch auf Cent gerundet.
export const tipsFromPercentage = (revenue, percentage) =>
    round2((Number(revenue) || 0) * (Number(percentage) || 0) / 100);

// Gleichmäßige Verteilung auf die anwesenden Personen. Jede Person bekommt den auf
// zwei Nachkommastellen gerundeten Betrag, die Rundungsdifferenz trägt die erste Person —
// in Summe ergibt das exakt totalTips.
export const splitEvenly = (totalTips, people = []) => {
    if (!people.length) return [];
    const perPerson = round2(totalTips / people.length);
    return people.map((person, index) => ({
        employee_id: person.employee_id,
        employee_name: person.employee_name,
        tip_amount: index === 0 ? round2(totalTips - perPerson * (people.length - 1)) : perPerson,
    }));
};