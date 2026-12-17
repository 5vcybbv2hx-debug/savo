import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Sicherer Dokument-Download für EmployeeDocument.
 *
 * - Prüft Zugriff (betroffener Mitarbeiter, Manager, Admin).
 * - Gibt niemals den Ablageort aus, sondern ausschließlich eine signierte URL
 *   mit 5 Minuten Gültigkeit.
 * - Höchstens 20 Downloads pro Nutzer und Stunde (gezählt aus AccessLog).
 * - Jeder Versuch wird protokolliert (Erfolg, Ablehnung, Fehler).
 */
const SIGNED_URL_TTL_SECONDS = 300;
const DOWNLOAD_LIMIT_PER_HOUR = 20;

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { documentId } = await req.json().catch(() => ({}));
    if (!documentId) return Response.json({ error: 'documentId fehlt' }, { status: 400 });

    const db = base44.asServiceRole.entities;

    // Eigener Mitarbeitereintrag (Base44-Rolle admin != Employee.role Manager)
    const me = (await db.Employee.filter({ email: user.email }))?.[0] || null;
    const isAdmin = user.role === 'admin';
    const isManager = isAdmin || me?.role === 'Manager';

    const doc = await db.EmployeeDocument
      .get(String(documentId))
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));

    const log = async (status, notes) => {
      try {
        await db.AccessLog.create({
          user_email: user.email,
          action: 'view_document',
          resource_id: String(documentId),
          resource_type: 'EmployeeDocument',
          employee_id: doc?.employee_id || me?.id || null,
          status,
          timestamp: new Date().toISOString(),
          notes,
          ip_address: req.headers.get('x-forwarded-for') || 'unknown',
          user_agent: req.headers.get('user-agent') || 'unknown',
        });
      } catch (_) { /* Logfehler dürfen den Download nicht blockieren */ }
    };

    if (!doc) {
      await log('denied', 'Dokument nicht gefunden');
      return Response.json({ error: 'Document not found' }, { status: 404 });
    }

    const isOwner = !!me && doc.employee_id === me.id;
    if (!isOwner && !isManager) {
      await log('denied', 'Keine Berechtigung');
      return Response.json({ error: 'Access denied' }, { status: 403 });
    }

    // Rate-Limit: erfolgreiche Downloads im gleitenden Stundenfenster
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const recent = await db.AccessLog.filter(
      {
        user_email: user.email,
        action: 'view_document',
        status: 'success',
        timestamp: { $gte: since },
      },
      { limit: DOWNLOAD_LIMIT_PER_HOUR },
    );
    if ((recent?.items?.length || 0) >= DOWNLOAD_LIMIT_PER_HOUR) {
      await log('denied', `Download-Limit erreicht (${DOWNLOAD_LIMIT_PER_HOUR}/Stunde)`);
      return Response.json(
        { error: `Download-Limit erreicht: höchstens ${DOWNLOAD_LIMIT_PER_HOUR} Downloads pro Stunde.` },
        { status: 429 },
      );
    }

    let signed = null;
    try {
      signed = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
        file_uri: doc.file_url,
        expires_in: SIGNED_URL_TTL_SECONDS,
      });
    } catch (_) { /* unten als Fehler beantwortet */ }

    if (!signed?.signed_url) {
      await log('error', 'Signierte URL konnte nicht erstellt werden');
      return Response.json({ error: 'Download derzeit nicht möglich' }, { status: 502 });
    }

    await log('success', `Download: ${doc.file_name || documentId}`);

    return Response.json({
      signed_url: signed.signed_url,
      expires_in: SIGNED_URL_TTL_SECONDS,
      file_name: doc.file_name,
      file_type: doc.file_type,
      access_granted: true,
    });
  } catch (error) {
    console.error('Download error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}