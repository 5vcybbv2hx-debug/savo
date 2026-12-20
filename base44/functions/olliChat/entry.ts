import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  FALLBACK_RATE,
  addDays,
  buildEarningsContext,
  businessToday,
  rateOnDate,
} from '../../shared/employeeEarnings.ts';

/**
 * Olli — Chat-Antworten ausschließlich aus Daten, die der angemeldete Nutzer
 * laut seinen Rechten sehen darf:
 *   eigene Schicht + eigene Zeiten, eigene Stunden und eigener Verdienst,
 *   eigene offene Aufgaben, Öffnungszeiten, Rezepte,
 *   Artikel/Bestand (nur Rollen mit Lager-Zugriff).
 * Verdienst nur für die eigene Person — Manager zusätzlich für Mitarbeiter.
 * Niemals Bankdaten, Steuer-ID, Krankenkasse, Vertragsart oder Interna.
 */
const MANAGER = 'Manager';
const STOCK_ROLES = ['Vollzeit', 'Barkeeper', 'Aushilfe'];

function pickItems(result: any): any[] {
  const value = result?.status === 'fulfilled' ? result.value : null;
  if (!value) return [];
  return Array.isArray(value) ? value : (value.items || []);
}

/** Anderen Mitarbeiter in der Frage finden (nur Manager nutzen das). */
function findMentionedEmployee(question: string, employees: any[], self: any): any {
  const flat = ` ${String(question || '').toLowerCase().replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ')} `;
  let best: any = null;
  for (const person of employees || []) {
    if (self && person.id === self.id) continue;
    const full = String(person.name || '').trim().toLowerCase();
    if (full.length < 3) continue;
    const needles = [full, full.split(/\s+/)[0]]
      .filter((n, i, arr) => n.length >= 4 && arr.indexOf(n) === i);
    if (!needles.some((n) => flat.includes(` ${n} `))) continue;
    if (!best || full.length > String(best.name || '').length) best = person;
  }
  return best;
}

/** Zeiten + Lohnsatz eines Mitarbeiters (EmployeePayroll → Employee → 16 €). */
async function loadEarningsData(entities: any, employee: any, fromISO: string) {
  const [payrollRes, salaryRes, timeRes] = await Promise.allSettled([
    entities.EmployeePayroll.filter({ employee_id: employee.id }),
    entities.SalaryHistory.filter(
      { employee_id: employee.id },
      { sort: '-effective_date', limit: 100 }
    ),
    entities.TimeEntry.filter(
      { employee_id: employee.id, date: { $gte: fromISO } },
      { sort: '-date', limit: 500 }
    ),
  ]);
  const payrollRow = pickItems(payrollRes)[0] || null;
  const baseRate = Number(payrollRow?.hourly_rate) > 0
    ? Number(payrollRow.hourly_rate)
    : (Number(employee?.hourly_rate) > 0 ? Number(employee.hourly_rate) : FALLBACK_RATE);
  return { entries: pickItems(timeRes), baseRate, history: pickItems(salaryRes) };
}

function berlinToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
}

function berlinNow() {
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin', dateStyle: 'full', timeStyle: 'short',
  }).format(new Date());
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const incoming = Array.isArray(body.messages) ? body.messages.slice(-8) : [];
    const question = String(
      incoming.filter((m) => m.role === 'user').pop()?.content || ''
    ).trim().slice(0, 1000);
    if (!question) return Response.json({ error: 'question is required' }, { status: 400 });

    const email = (user.email || '').toLowerCase().trim();
    // E-Mail-Vergleich in JS (klein geschrieben) — gespeicherte Adressen sind
    // nicht immer durchgehend klein, ein DB-Filter würde dann nichts finden.
    // Inaktive Einträge werden mitgenommen, damit auch ausgeschiedene oder
    // gerade deaktivierte Personen ihre Schichten sehen.
    const allEmployees = email
      ? await base44.asServiceRole.entities.Employee.list('-created_date', 500)
      : [];
    const myEmployees = allEmployees.filter(
      (e) => String(e.email || '').toLowerCase().trim() === email
    );
    const employee = myEmployees.find((e) => e.is_active !== false) || myEmployees[0] || null;
    const role = employee?.role || null;
    const isManager = user.role === 'admin' || role === MANAGER;
    const canSeeStock = isManager || STOCK_ROLES.includes(role);

    const today = berlinToday();
    const monthStart = `${today.slice(0, 7)}-01`;
    // "Heute" im Sinne der App = laufender bzw. letzter Geschäftstag (05:00-Grenze).
    const businessTodayISO = businessToday();
    const earningsFrom = addDays(businessTodayISO, -370);

    const [shiftsRes, clockRes, timeRes, todoRes, hoursRes, recipesRes, articlesRes, articleCountRes, payrollRes, salaryRes] = await Promise.allSettled([
      // Kein status-Filter: ältere Schichten haben kein status-Feld und würden
      // sonst komplett fehlen. Stornierte werden unten aussortiert.
      employee
        ? base44.asServiceRole.entities.Shift.filter(
            { employee_id: employee.id, date: { $gte: today } },
            { sort: 'date', limit: 12 }
          )
        : Promise.resolve([]),
      employee
        ? base44.asServiceRole.entities.ClockEntry.filter(
            { employee_id: employee.id, status: 'clocked_in' },
            { sort: '-clock_in', limit: 1 }
          )
        : Promise.resolve([]),
      employee
        ? base44.asServiceRole.entities.TimeEntry.filter(
            { employee_id: employee.id, date: { $gte: monthStart } },
            { sort: '-date', limit: 200 }
          )
        : Promise.resolve([]),
      employee
        ? base44.asServiceRole.entities.TodoItem.filter(
            { status: 'offen', is_archived: false },
            { sort: '-created_date', limit: 500 }
          )
        : Promise.resolve([]),
      // Reguläre Woche + Sondertage — 20 reichten nicht, Sondertage fielen weg.
      base44.asServiceRole.entities.OpeningHours.list('day_of_week', 60),
      // Alle Rezepte laden — die Kartei ist größer als eine Seite, sonst fehlen
      // Rezepte am Ende des Alphabets. Zutaten kommen nur für die gefragten mit.
      base44.asServiceRole.entities.Recipe.list('name', 500),
      // Ganze Artikelliste (aktuell ~250) — sonst fehlen Artikel am Ende der Liste
      // beim Bestandscheck.
      canSeeStock ? base44.asServiceRole.entities.Article.filter({ is_active: true }, '-created_date', 500) : Promise.resolve([]),
      canSeeStock ? base44.asServiceRole.entities.Article.count({ is_active: true }) : Promise.resolve(null),
    ]);

    const unwrap = (r) => (r.status === 'fulfilled' ? (r.value?.items ?? r.value ?? []) : []);

    const shifts = unwrap(shiftsRes)
      .filter((s) => s.status !== 'storniert')
      .slice(0, 8)
      .map((s) => ({
        datum: s.date, von: s.start_time, bis: s.end_time, art: s.shift_type || null,
      }));

    const activeClock = unwrap(clockRes)[0] || null;

    const monthEntries = unwrap(timeRes);
    const monthHours = Math.round(
      monthEntries.reduce((sum, e) => sum + (Number(e.total_hours) || 0), 0) * 100
    ) / 100;

    const myName = (employee?.name || user.full_name || '').toLowerCase().trim();
    const todos = unwrap(todoRes)
      .filter((t) => {
        if (isManager) return true;
        if (t.sichtbar_fuer === 'manager') return false;
        const assignees = t.assigned_to_names?.length ? t.assigned_to_names : (t.assigned_to ? [t.assigned_to] : []);
        const mine = assignees.some((n) => String(n).toLowerCase().trim() === myName);
        return mine || t.is_recurring;
      })
      .slice(0, 12)
      .map((t) => ({
        titel: t.title,
        faellig: t.due_date || null,
        kategorie: t.category || null,
        prioritaet: t.priority || null,
      }));

    const openingHours = unwrap(hoursRes).map((h) => ({
      tag: h.day_of_week,
      offen: h.is_closed ? 'geschlossen' : `${h.open_time || '?'}–${h.close_time || '?'}`,
      sonderfall: h.is_special_day ? (h.special_date || 'Sondertag') : null,
    }));

    const allRecipes = unwrap(recipesRes);
    const recipeNames = allRecipes.map((r) => r.name).filter(Boolean);
    // Gefragtes Rezept erkennen: Name kommt in der Frage vor, oder alle
    // Namenswörter der Frage tauchen im Rezeptnamen auf.
    const qLower = question.toLowerCase();
    const mentionedRecipes = allRecipes.filter((r) => {
      const name = String(r.name || '').toLowerCase();
      if (!name) return false;
      if (qLower.includes(name)) return true;
      const words = name.split(/\s+/).filter((w) => w.length > 2);
      return words.length > 1 && words.every((w) => qLower.includes(w));
    });
    const recipes = (mentionedRecipes.length ? mentionedRecipes : []).slice(0, 5).map((r) => {
      const ingredients = Array.isArray(r.ingredients)
        ? r.ingredients.slice(0, 12).map((i) => `${i.display_name || i.article_name || '?'}${i.amount ? ` ${i.amount}${i.unit ? ` ${i.unit}` : ''}` : ''}`)
        : [];
      return {
        name: r.name,
        kategorie: r.category || null,
        zutaten: ingredients,
        glasmenge: r.servings || null,
        glas: r.glass_type || null,
        garnitur: r.garnish || null,
        zubereitung: r.preparation ? String(r.preparation).slice(0, 600) : null,
        notiz: r.notes || null,
      };
    });

    const articles = unwrap(articlesRes);
    const lowStock = articles
      .filter((a) => Number(a.min_stock) > 0 && Number(a.current_stock ?? 0) <= Number(a.min_stock))
      .slice(0, 15)
      .map((a) => ({ name: a.name, bestand: a.current_stock ?? 0, mindest: a.min_stock }));

    const context = {
      heute: today,
      jetzt: berlinNow(),
      mitarbeiter: employee
        ? { name: employee.name, rolle: role || 'unbekannt', lagerzugriff: canSeeStock }
        : { hinweis: 'Kein Mitarbeitereintrag verknüpft' },
      eingestempelt_seit: activeClock ? activeClock.clock_in : null,
      eigene_schichten: shifts,
      eigene_stunden_diesen_monat: monthHours,
      eigene_offene_aufgaben: todos,
      oeffnungszeiten: openingHours,
      rezepte_details: recipes,
      rezepte_namen: recipeNames,
      artikel_anzahl: canSeeStock
        ? (articleCountRes.status === 'fulfilled' ? articleCountRes.value : articles.length)
        : null,
      artikel_unter_mindestbestand: canSeeStock ? lowStock : [],
    };

    const history = incoming
      .map((m) => `${m.role === 'user' ? 'Nutzer' : 'Olli'}: ${String(m.content || '').slice(0, 600)}`)
      .join('\n');

    const prompt = `Du bist Olli, ein freundlicher Otter und Assistent in der Mitarbeiter-App SAVO einer Bar.

REGELN (strikt):
- Antworte auf Deutsch, kurz und konkret: höchstens 3 Sätze.
- Nutze ausschließlich die DATEN unten. Erfinde nichts, rechne nichts dazu, rate nicht.
- Fehlt eine Information in den DATEN, sage das ehrlich ("Das sehe ich hier nicht") und verweise auf die passende Seite in der App oder die Leitung.
- "eigene_schichten" ist chronologisch: der erste Eintrag ist die nächste Schicht. Nenne bei Fragen nach der nächsten Schicht Datum, Von und Bis.
- Rezepte: "rezepte_details" enthält das erfragte Rezept mit Zutaten und Zubereitung, "rezepte_namen" die vollständige Liste aller Rezeptnamen. Steht ein Rezept in rezepte_namen, existiert es — sage dann nie, du sähest es nicht.
- Gib niemals Auskunft über Löhne, Gehälter, Bankdaten, Personalakten, Krankmeldungen, andere Mitarbeiter oder interne Finanzen. Bei solchen Fragen freundlich ablehnen und an die Leitung verweisen.
- Keine Rechts-, Steuer- oder Gesundheitsberatung.
- Wenn du Bestand nennst, nenne nur Artikel aus den DATEN und nur, wenn Lagerzugriff besteht.

DATEN (nur was dieser Nutzer sehen darf):
${JSON.stringify(context)}

BISHERIGER CHAT:
${history || '(neu)'}

FRAGE: ${question}

Antworte nur mit dem Text für den Nutzer.`;

    const answer = await base44.asServiceRole.integrations.Core.InvokeLLM({ prompt });

    return Response.json({ answer: String(answer || '').trim() });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}