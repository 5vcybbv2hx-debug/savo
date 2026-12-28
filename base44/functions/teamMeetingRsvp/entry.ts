import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Zusage/Absage zur Teamsitzung schreiben.
// Läuft mit Service-Role, damit die Antwort nicht an Entity-Rechten scheitert
// (Aushilfen liefen bei Direktschreibvorgängen wiederholt in "Permission denied").
// Die Person darf ausschließlich ihre eigene Antwort setzen.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Nicht angemeldet' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { employee_id, meeting_date, status, employee_name } = body;
    if (!employee_id || !meeting_date) {
      return Response.json({ error: 'employee_id und meeting_date sind nötig' }, { status: 400 });
    }
    if (status !== 'zusage' && status !== 'absage') {
      return Response.json({ error: 'status muss zusage oder absage sein' }, { status: 400 });
    }

    // Eigene Mitarbeiter-ID verbindlich auflösen: erst verknüpfte user_id,
    // dann getrimmte, case-insensitive E-Mail.
    const employees = await base44.asServiceRole.entities.Employee.filter({ is_active: true });
    const email = (user.email || '').trim().toLowerCase();
    const me = (employees || []).find((e) => e.user_id && e.user_id === user.id)
      || (employees || []).find((e) => (e.email || '').trim().toLowerCase() === email);
    if (!me) {
      return Response.json({ error: 'Kein Mitarbeiterkonto verknüpft' }, { status: 403 });
    }
    if (me.id !== employee_id) {
      return Response.json({ error: 'Nur die eigene Zusage darf geändert werden' }, { status: 403 });
    }

    const existing = await base44.asServiceRole.entities.TeamMeetingRSVP.filter({
      employee_id: me.id,
      meeting_date,
    });

    const payload = {
      employee_id: me.id,
      employee_name: me.name || employee_name || '',
      meeting_date,
      status,
    };

    const record = existing && existing[0]
      ? await base44.asServiceRole.entities.TeamMeetingRSVP.update(existing[0].id, payload)
      : await base44.asServiceRole.entities.TeamMeetingRSVP.create(payload);

    return Response.json({ ok: true, record });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}