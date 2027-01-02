import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { isAdmin, forbidden } from '../../shared/functionGuard.ts';

const CONFIRM = 'JA-LOESCHEN';

async function hasFreshBackup(base44: any, entityName: string): Promise<boolean> {
  try {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const logs = await base44.asServiceRole.entities.BackupLog.filter({ entity_name: entityName, status: 'ok' });
    return (logs || []).some((l: any) => String(l.created_date || '') >= since);
  } catch (e) {
    return false;
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    if (!(await isAdmin(base44))) return forbidden('Forbidden: Admin required');

    const body = await req.json().catch(() => ({}));
    const mode = body.mode === 'clean' ? 'clean' : 'report';
    const db = base44.asServiceRole.entities;

    const reports = await db.CleaningReport.filter({ week_start: '2026-06-27' });
    const sorted = [...reports].sort((a: any, b: any) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime());
    const keep = sorted[0];
    const toDelete = sorted.slice(1);

    const summary = {
      total_found: reports.length,
      kept_id: keep?.id ?? null,
      kept_stats: keep ? { completion_rate: keep.completion_rate, completed_tasks: keep.completed_tasks, total_tasks: keep.total_tasks, created_date: keep.created_date } : null,
      would_delete: toDelete.length,
      delete_ids: toDelete.map((r: any) => r.id),
    };

    if (mode === 'report') return Response.json({ success: true, mode: 'report', deleted_count: 0, ...summary });

    if (body.confirm !== CONFIRM) {
      return Response.json({ error: 'Bestaetigung fehlt', reason: 'Zum Loeschen ist confirm: "' + CONFIRM + '" erforderlich.', hint: 'Standardmodus report loescht nichts.' }, { status: 409 });
    }
    if (!(await hasFreshBackup(base44, 'CleaningReport'))) {
      return Response.json({ error: 'Kein frisches Backup', reason: 'In BackupLog fehlt fuer CleaningReport ein ok-Eintrag der letzten 24 Stunden.', hint: 'Backup laufen lassen, danach erneut versuchen.' }, { status: 409 });
    }

    let deletedCount = 0;
    for (const rep of toDelete) { await db.CleaningReport.delete(rep.id); deletedCount++; }
    return Response.json({ success: true, mode: 'clean', ...summary, deleted_count: deletedCount });
  } catch (err) {
    return Response.json({ success: false, error: String(err) }, { status: 500 });
  }
});