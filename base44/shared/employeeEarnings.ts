/**
 * employeeEarnings.ts — Stunden und Verdienst für Olli (Team-App).
 *
 * Reine Rechenlogik, keine SDK-Aufrufe:
 *  - Verdienst = TimeEntry.total_hours × Lohnsatz des Arbeitstags.
 *    total_hours enthält den Pausenabzug bereits — start_time/end_time
 *    werden hier nie neu gerechnet.
 *  - Lohnsatz: SalaryHistory (tagesgenau, ab effective_date) →
 *    EmployeePayroll.hourly_rate → Employee.hourly_rate → 16 €.
 *  - Geschäftstag: 05:00 bis 05:00. Ein Eintrag, der nach Mitternacht
 *    beginnt, gehört zum Vorabend.
 */

export const BUSINESS_DAY_START_HOUR = 5;
export const FALLBACK_RATE = 16;

export const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTH_MATCHERS = MONTHS
  .map((name, index) => ({ needle: name.toLowerCase(), index }))
  .concat([{ needle: 'maerz', index: 2 }]);

const pad = (n: number) => String(n).padStart(2, '0');
const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export const hoursText = (h: number) => `${round2(h).toFixed(2).replace('.', ',')} h`;
export const euroText = (v: number) => `${round2(v).toFixed(2).replace('.', ',')} €`;

export function isoOf(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function dateOfIso(iso: string): Date {
  return new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
}

export function addDays(iso: string, days: number): string {
  const d = dateOfIso(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return isoOf(d);
}

export function weekdayIndex(iso: string): number {
  return dateOfIso(iso).getUTCDay();
}

/** Montag der Woche, in der `iso` liegt. */
export function mondayOf(iso: string): string {
  return addDays(iso, -((weekdayIndex(iso) + 6) % 7));
}

export function germanDate(iso: string): string {
  const d = dateOfIso(iso);
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

export function germanWeekday(iso: string): string {
  return WEEKDAYS[weekdayIndex(iso)];
}

/** Berliner Kalenderdatum + Stunde (Server läuft in UTC). */
export function berlinNow(now: Date = new Date()): { dateISO: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  return {
    dateISO: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour')),
  };
}

/** Laufender bzw. letzter Geschäftstag (05:00-Grenze). */
export function businessToday(now: Date = new Date()): string {
  const { dateISO, hour } = berlinNow(now);
  return hour < BUSINESS_DAY_START_HOUR ? addDays(dateISO, -1) : dateISO;
}

/** Geschäftstag eines Zeiteintrags — Beginn nach Mitternacht zählt zum Vorabend. */
export function businessDayOfEntry(entry: any): string {
  const dateISO = String(entry?.date || '').slice(0, 10);
  if (!dateISO) return '';
  const start = String(entry?.start_time || '');
  const hour = Number(start.slice(0, 2));
  if (start.length >= 4 && Number.isFinite(hour) && hour < BUSINESS_DAY_START_HOUR) {
    return addDays(dateISO, -1);
  }
  return dateISO;
}

/** Tagesgenauer Satz: SalaryHistory gewinnt, sonst der übergebene Basis-Satz. */
export function rateOnDate({
  employeeId,
  baseRate,
  history = [],
  dateISO,
}: {
  employeeId?: string;
  baseRate?: number;
  history?: any[];
  dateISO?: string;
}): number {
  const target = String(dateISO || '').slice(0, 10);
  const fallback = Number(baseRate) > 0 ? Number(baseRate) : FALLBACK_RATE;
  if (!employeeId || !target) return fallback;

  let latest: any = null;
  for (const entry of history || []) {
    if (entry?.employee_id !== employeeId || !entry.effective_date) continue;
    const effective = String(entry.effective_date).slice(0, 10);
    if (effective > target) continue;
    if (!latest || effective > String(latest.effective_date).slice(0, 10)) latest = entry;
  }

  const rate = latest ? Number(latest.new_hourly_rate) : 0;
  return rate > 0 ? rate : fallback;
}

export type EarningsRange = {
  entries: any[];
  employeeId?: string;
  baseRate?: number;
  history?: any[];
  from: string;
  to: string;
  label: string;
};

/** Stunden und Verdienst in einem Zeitraum (Geschäftstage). */
export function summarizeEarnings({ entries, employeeId, baseRate, history = [], from, to, label }: EarningsRange) {
  const hoursByDay = new Map<string, number>();
  const statusHours: Record<string, number> = { genehmigt: 0, eingereicht: 0, entwurf: 0 };

  for (const entry of entries || []) {
    const day = businessDayOfEntry(entry);
    if (!day) continue;
    if (from && day < from) continue;
    if (to && day > to) continue;
    const hours = Number(entry.total_hours) || 0;
    hoursByDay.set(day, (hoursByDay.get(day) || 0) + hours);
    const status = entry.status === 'genehmigt' || entry.status === 'eingereicht' ? entry.status : 'entwurf';
    statusHours[status] += hours;
  }

  let rawHours = 0;
  let rawPay = 0;
  const days = [...hoursByDay.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([datum, stunden]) => {
      const satz = rateOnDate({ employeeId, baseRate, history, dateISO: datum });
      const verdienst = stunden * satz;
      rawHours += stunden;
      rawPay += verdienst;
      return {
        datum,
        wochentag: germanWeekday(datum),
        stunden: round2(stunden),
        stunden_text: hoursText(stunden),
        satz: round2(satz),
        satz_text: euroText(satz),
        verdienst: round2(verdienst),
        verdienst_text: euroText(verdienst),
      };
    });

  const rates = [...new Set(days.map((d) => d.satz))];

  return {
    zeitraum: label,
    von: from || null,
    bis: to || null,
    tage: days,
    stunden: round2(rawHours),
    stunden_text: hoursText(rawHours),
    verdienst: round2(rawPay),
    verdienst_text: euroText(rawPay),
    satz: rates.length === 1 ? rates[0] : null,
    satz_text: rates.length === 1 ? euroText(rates[0]) : null,
    saetze: rates.length > 1 ? rates : null,
    status_stunden: {
      genehmigt: round2(statusHours.genehmigt),
      eingereicht: round2(statusHours.eingereicht),
      entwurf: round2(statusHours.entwurf),
    },
    hinweis: days.length === 0 ? 'Für diesen Zeitraum sind keine Zeiten erfasst.' : null,
  };
}

export type Period = { from: string; to: string; label: string };

/** Zeitraum aus der Frage lesen ("heute", "am Samstag", "im November", "12.12."). */
export function resolvePeriod(question: string, todayISO: string): Period | null {
  const q = ` ${String(question || '').toLowerCase().replace(/[^\p{L}\p{N}\s.:]/gu, ' ').replace(/\s+/g, ' ')} `;
  const year = Number(todayISO.slice(0, 4));
  const monthStart = `${todayISO.slice(0, 7)}-01`;

  const single = (iso: string, label: string): Period => ({ from: iso, to: iso, label });

  // 1. Explizites Datum: 12.12. oder 12.12.2026
  const dateHit = q.match(/(\d{1,2})\.\s?(\d{1,2})\.(\s?20\d{2})?/);
  if (dateHit) {
    const dayNo = Number(dateHit[1]);
    const monthNo = Number(dateHit[2]);
    let targetYear = dateHit[3] ? Number(dateHit[3].trim()) : year;
    if (dayNo >= 1 && dayNo <= 31 && monthNo >= 1 && monthNo <= 12) {
      if (!dateHit[3] && `${targetYear}-${pad(monthNo)}-${pad(dayNo)}` > todayISO) targetYear -= 1;
      const iso = `${targetYear}-${pad(monthNo)}-${pad(dayNo)}`;
      return single(iso, `${germanWeekday(iso)}, ${germanDate(iso)}`);
    }
  }

  // 2. Monatsname ("im November", "November 2025")
  const monthHit = MONTH_MATCHERS.find((m) => q.includes(` ${m.needle} `) || q.includes(` ${m.needle}`));
  if (monthHit) {
    const yearHit = q.match(/\b(20\d{2})\b/);
    let targetYear = yearHit ? Number(yearHit[1]) : year;
    const monthNo = monthHit.index + 1;
    if (!yearHit && `${targetYear}-${pad(monthNo)}-01` > todayISO) targetYear -= 1;
    const lastDay = new Date(Date.UTC(targetYear, monthNo, 0)).getUTCDate();
    return {
      from: `${targetYear}-${pad(monthNo)}-01`,
      to: `${targetYear}-${pad(monthNo)}-${pad(lastDay)}`,
      label: `${MONTHS[monthHit.index]} ${targetYear}`,
    };
  }

  // 3. Einzelne Tage
  if (q.includes(' vorgestern ')) {
    const iso = addDays(todayISO, -2);
    return single(iso, `Vorgestern (${germanWeekday(iso)}, ${germanDate(iso)})`);
  }
  if (q.includes(' gestern ')) {
    const iso = addDays(todayISO, -1);
    return single(iso, `Gestern (${germanWeekday(iso)}, ${germanDate(iso)})`);
  }
  if (q.includes(' heute ') || q.includes(' heutigen ') || q.includes(' laufenden tag ')) {
    return single(todayISO, `Heute (${germanWeekday(todayISO)}, ${germanDate(todayISO)})`);
  }

  // 4. Wochen
  const thisWeek = (): Period => {
    const mon = mondayOf(todayISO);
    return { from: mon, to: todayISO, label: `Diese Woche (${germanDate(mon)} – ${germanDate(todayISO)})` };
  };
  const lastWeek = (): Period => {
    const mon = addDays(mondayOf(todayISO), -7);
    const sun = addDays(mon, 6);
    return { from: mon, to: sun, label: `Letzte Woche (${germanDate(mon)} – ${germanDate(sun)})` };
  };
  if (/letzte[rn]?\s+woche|vorige[rn]?\s+woche|vergangene[rn]?\s+woche/.test(q)) return lastWeek();
  if (/diese[rn]?\s+woche|aktuelle[rn]?\s+woche/.test(q)) return thisWeek();

  // 5. Monate ohne Namen
  if (/letzte[rn]?\s+monat|vorige[rn]?\s+monat|vergangene[rn]?\s+monat/.test(q)) {
    const prevEnd = addDays(monthStart, -1);
    const prevStart = `${prevEnd.slice(0, 7)}-01`;
    return {
      from: prevStart,
      to: prevEnd,
      label: `Letzter Monat (${MONTHS[Number(prevStart.slice(5, 7)) - 1]} ${prevStart.slice(0, 4)})`,
    };
  }
  if (/diese[rn]?\s+monat|aktuelle[rn]?\s+monat/.test(q)) {
    return {
      from: monthStart,
      to: todayISO,
      label: `Dieser Monat (${MONTHS[Number(todayISO.slice(5, 7)) - 1]} ${year})`,
    };
  }
  if (/diese[snm]?\s+jahr|aktuelle[snm]?\s+jahr/.test(q)) {
    return { from: `${year}-01-01`, to: todayISO, label: `Dieses Jahr (${year})` };
  }

  // 6. Wochentag ("am Samstag", "letzten Freitag")
  const weekdayHit = WEEKDAYS
    .map((name, index) => ({ needle: name.toLowerCase(), index }))
    .find((w) => q.includes(` ${w.needle}`));
  if (weekdayHit) {
    const diff = (weekdayIndex(todayISO) - weekdayHit.index + 7) % 7;
    let iso = addDays(todayISO, -diff);
    if (diff === 0 && /letzte|vorige|vergangene/.test(q)) iso = addDays(iso, -7);
    return single(iso, `${WEEKDAYS[weekdayHit.index]}, ${germanDate(iso)}`);
  }

  // 7. Ganz allgemein
  if (q.includes(' woche ')) return thisWeek();
  if (q.includes(' monat ')) {
    return {
      from: monthStart,
      to: todayISO,
      label: `Dieser Monat (${MONTHS[Number(todayISO.slice(5, 7)) - 1]} ${year})`,
    };
  }

  return null;
}

const compact = (block: any) => ({
  stunden_text: block.stunden_text,
  verdienst_text: block.verdienst_text,
  tage_mit_zeiten: block.tage.length,
});

/** Fertiger Verdienst-Kontext für den Olli-Prompt. */
export function buildEarningsContext({
  entries,
  employeeId,
  baseRate,
  history = [],
  todayISO,
  question,
}: {
  entries: any[];
  employeeId?: string;
  baseRate?: number;
  history?: any[];
  todayISO: string;
  question: string;
}) {
  const base = { entries, employeeId, baseRate, history };
  const monthStart = `${todayISO.slice(0, 7)}-01`;
  const prevMonthEnd = addDays(monthStart, -1);
  const period = resolvePeriod(question, todayISO);

  return {
    heute_geschaeftstag: todayISO,
    angefragter_zeitraum: period
      ? summarizeEarnings({ ...base, from: period.from, to: period.to, label: period.label })
      : null,
    uebersicht: {
      heute: compact(summarizeEarnings({ ...base, from: todayISO, to: todayISO, label: 'Heute' })),
      gestern: compact(summarizeEarnings({ ...base, from: addDays(todayISO, -1), to: addDays(todayISO, -1), label: 'Gestern' })),
      diese_woche: compact(summarizeEarnings({ ...base, from: mondayOf(todayISO), to: todayISO, label: 'Diese Woche' })),
      dieser_monat: compact(summarizeEarnings({ ...base, from: monthStart, to: todayISO, label: 'Dieser Monat' })),
      letzter_monat: compact(summarizeEarnings({ ...base, from: `${prevMonthEnd.slice(0, 7)}-01`, to: prevMonthEnd, label: 'Letzter Monat' })),
    },
    letzte_arbeitstage: summarizeEarnings({
      ...base,
      from: addDays(todayISO, -21),
      to: todayISO,
      label: 'Letzte 3 Wochen',
    }).tage.slice(-8).reverse(),
  };
}