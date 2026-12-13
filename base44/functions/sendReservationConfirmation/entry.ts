import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

// HIGH FIX: This function was callable by anyone without auth, allowing spam/abuse.
// Now only callable by authenticated users (admin or internal service calls).
// The function itself uses asServiceRole, so the caller only needs to be authenticated.
Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const user = await base44.auth.me();

        if (!user) {
            return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { reservationId } = await req.json();

        if (!reservationId) {
            return Response.json({ error: 'reservationId erforderlich' }, { status: 400 });
        }

        const reservations = await base44.asServiceRole.entities.Reservation.filter({ id: reservationId });
        const reservation = reservations[0];

        if (!reservation) {
            return Response.json({ error: 'Reservierung nicht gefunden' }, { status: 404 });
        }

        // SECURITY: nur Manager/Admins oder der Eintragende dürfen die Mail auslösen.
        const emps = await base44.asServiceRole.entities.Employee.filter({ email: user.email });
        const emp = emps?.[0] || null;
        const isManager = user.role === 'admin' || ['Manager', 'Admin'].includes(emp?.role);
        if (!isManager && reservation.created_by_id && reservation.created_by_id !== user.id) {
            return Response.json({ error: 'Forbidden' }, { status: 403 });
        }

        // Freitextfelder bereinigen und kürzen, damit keine Fremdinhalte in die Mail gelangen.
        const clean = (value, max = 200) =>
            String(value || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

        if (!reservation.email) {
            return Response.json({ error: 'Keine E-Mail-Adresse vorhanden' }, { status: 400 });
        }

        const companyInfos = await base44.asServiceRole.entities.CompanyInfo.list();
        const companyInfo = companyInfos[0] || {};
        const barName = companyInfo.company_name || 'BarManager';

        const dateObj = new Date(reservation.date);
        const formattedDate = dateObj.toLocaleDateString('de-DE', { 
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' 
        });

        const statusText = reservation.status === 'bestätigt' 
            ? 'Ihre Reservierung wurde bestätigt!' 
            : 'Ihre Reservierung wurde vorgemerkt und wird in Kürze von uns bestätigt.';

        const managementLink = `${Deno.env.get('BASE44_APP_URL') || 'https://barmanager.base44.com'}/guest-reservation?token=${reservation.guest_token}`;

        const emailBody = `
Hallo ${clean(reservation.customer_name, 80)},

${statusText}

📅 Details Ihrer Reservierung:
━━━━━━━━━━━━━━━━━━━━━━━━
Datum: ${formattedDate}
Uhrzeit: ${clean(reservation.time, 20)} Uhr
Personen: ${Number(reservation.guests) || 0}
${reservation.table ? `Tisch: ${clean(reservation.table, 40)}` : ''}
${reservation.notes ? `\nIhre Anmerkungen:\n${clean(reservation.notes, 500)}` : ''}

━━━━━━━━━━━━━━━━━━━━━━━━

🔗 Reservierung verwalten:
${managementLink}

Wir freuen uns auf Ihren Besuch!

Mit freundlichen Grüßen
Ihr ${barName} Team

━━━━━━━━━━━━━━━━━━━━━━━━
${companyInfo.address || ''}
${companyInfo.phone || ''}
${companyInfo.email || ''}
        `;

        await base44.asServiceRole.integrations.Core.SendEmail({
            from_name: barName,
            to: reservation.email,
            subject: `Reservierungsbestätigung - ${barName}`,
            body: emailBody
        });

        return Response.json({ success: true, message: 'Bestätigungsmail versendet' });

    } catch (error) {
        console.error('Fehler beim Senden der Bestätigungsmail:', error);
        return Response.json({ error: error.message }, { status: 500 });
    }
});