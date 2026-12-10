// Trinkgeld kommt ausschließlich aus dem Kassenbericht (DailyRevenue.revenue_tips).
// Es wird nie aus Umsatz × Prozentsatz geschätzt.

export const tipsOf = (dailyRevenue) => {
    const value = dailyRevenue?.revenue_tips;
    return typeof value === 'number' && value > 0 ? value : null;
};

// Gleichmäßige Verteilung auf die tatsächlich gestempelten Personen.
// Rest-Cent gehen an die ersten Personen, damit die Summe exakt stimmt.
export const splitEvenly = (total, people = []) => {
    if (!total || !people.length) return [];
    const cents = Math.round(total * 100);
    const base = Math.floor(cents / people.length);
    const rest = cents - base * people.length;
    return people.map((person, index) => ({
        employee_id: person.employee_id,
        employee_name: person.employee_name,
        tip_amount: (base + (index < rest ? 1 : 0)) / 100,
    }));
};