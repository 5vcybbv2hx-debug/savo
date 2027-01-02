import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Signierter Download-Link für eine Backup-Datei.
 * Nur Admin. Link gilt höchstens 10 Minuten. Jeder Aufruf wird in AccessLog protokolliert.
 */
const SIGNED_URL_TTL_SECONDS = 600;

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const id = String(body.backup_log_id || '').trim();
    if (!id) return Response.json({ error: 'backup_log_id fehlt' }, { status: 400 });

    const db = base44.asServiceRole.entities;
    const entry = await db.BackupLog.get(id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));

    const log = async (status, notes) => {
      try {
        await db.AccessLog.create({
          user_email: user.email,
          action: 'download_backup',
          resource_id: String(id),
          resource_type: 'BackupLog',
          status,
          timestamp: new Date().toISOString(),
          notes,
          ip_address: req.headers.get('x-forwarded-for') || 'unknown',
          user_agent: req.headers.get('user-agent') || 'unknown',
        });
      } catch (_) { /* Logfehler dürfen den Download nicht blockieren */ }
    };

    if (!entry) {
      await log('denied', 'BackupLog-Eintrag nicht gefunden');
      return Response.json({ error: 'Backup not found' }, { status: 404 });
    }
    if (!entry.file_uri) {
      await log('error', 'Kein file_uri hinterlegt');
      return Response.json({ error: 'Keine Datei hinterlegt' }, { status: 404 });
    }

    let signed = null;
    try {
      signed = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
        file_uri: entry.file_uri,
        expires_in: SIGNED_URL_TTL_SECONDS,
      });
    } catch (_) { /* unten als Fehler beantwortet */ }

    if (!signed?.signed_url) {
      await log('error', 'Signierte URL konnte nicht erstellt werden');
      return Response.json({ error: 'Download derzeit nicht möglich' }, { status: 502 });
    }

    await log('success', 'Backup: ' + entry.entity_name + ' ' + entry.backup_date);

    return Response.json({
      signed_url: signed.signed_url,
      expires_in: SIGNED_URL_TTL_SECONDS,
      entity_name: entry.entity_name,
      backup_date: entry.backup_date,
      record_count: entry.record_count,
      file_size: entry.file_size ?? null,
    });
  } catch (error) {
    return Response.json({ error: 'Download fehlgeschlagen' }, { status: 500 });
  }
}
