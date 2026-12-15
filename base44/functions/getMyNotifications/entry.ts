import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Liefert genau die Benachrichtigungen, die den angemeldeten Nutzer betreffen:
 * globale Meldungen sowie persönlich adressierte (Empfänger-ID oder E-Mail).
 *
 * Die Empfänger-Adresse ist feldweise nur für Ersteller und Admins lesbar. In der
 * App wurde die Zuordnung deshalb clientseitig nicht mehr erkannt und persönliche
 * Meldungen galten als "für alle". Diese Funktion filtert serverseitig.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const email = (user.email || '').toLowerCase().trim();
    let employeeId = null;
    if (email) {
      const employees = await base44.asServiceRole.entities.Employee.filter({ email, is_active: true });
      employeeId = employees[0]?.id ?? null;
    }

    const all = await base44.asServiceRole.entities.Notification.list('-created_date', 100);
    const notifications = all.filter((n) => {
      const hasRecipient = !!(n.recipient_id || n.recipient_email);
      if (!hasRecipient) return true;
      if (employeeId && n.recipient_id === employeeId) return true;
      if (email && (n.recipient_email || '').toLowerCase().trim() === email) return true;
      return false;
    });

    return Response.json({ notifications });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}