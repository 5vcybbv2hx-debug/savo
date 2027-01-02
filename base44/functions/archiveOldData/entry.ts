import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const CONFIRM = 'JA-LOESCHEN';
const REQUIRED_GROUPS = [1, 2, 3, 4, 5, 6];

async function freshBackupGroups(base44: any): Promise<number[]> {
  try {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const logs = await base44.asServiceRole.entities.BackupLog.filter({ status: 'ok' });
    const fresh = (logs || []).filter((l: any) => String(l.created_date || '') >= since);
    return [...new Set(fresh.map((l: any) => Number(l.group)).filter((g: number) => !Number.isNaN(g)))];
  } catch (e) {
    return [];
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const mode = body.mode === 'delete' ? 'delete' : 'report';

    const oneYearAgo = new Date(); oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
    const oneYearAgoStr = oneYearAgo.toISOString().split('T')[0];
    const threeMonthsAgo = new Date(); threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
    const threeMonthsAgoStr = threeMonthsAgo.toISOString().split('T')[0];

    const oldReservations = (await base44.asServiceRole.entities.Reservation.filter({ is_archived: true }))
      .filter((r: any) => r.date && r.date < oneYearAgoStr);
    const oldCleaningTasks = (await base44.asServiceRole.entities.CleaningTask.filter({ is_completed: true }))
      .filter((t: any) => t.completed_at && String(t.completed_at).split('T')[0] < threeMonthsAgoStr);
    const oldTodos = (await base44.asServiceRole.entities.TodoItem.filter({ status: 'erledigt', is_archived: true }))
      .filter((t: any) => t.completed_at && String(t.completed_at).split('T')[0] < threeMonthsAgoStr);

    const candidates = {
      reservations: oldReservations.length,
      cleaningTasks: oldCleaningTasks.length,
      todos: oldTodos.length,
    };

    // Schichten und Zeiteinträge werden NIE gelöscht.
    const never = { shifts: 'werden nie gelöscht', timeEntries: 'werden nie gelöscht' };

    if (mode === 'report') {
      return Response.json({
        success: true, mode: 'report', deleted: false, candidates, never,
        sample: {
          reservations: oldReservations.slice(0, 10).map((r: any) => ({ id: r.id, date: r.date })),
          cleaningTasks: oldCleaningTasks.slice(0, 10).map((t: any) => ({ id: t.id, completed_at: t.completed_at })),
          todos: oldTodos.slice(0, 10).map((t: any) => ({ id: t.id, completed_at: t.completed_at })),
        },
      });
    }

    if (body.confirm !== CONFIRM) {
      return Response.json({ error: 'Bestaetigung fehlt', reason: 'Zum Loeschen ist confirm: "' + CONFIRM + '" erforderlich.', hint: 'Ohne confirm wird nichts geloescht. Standardmodus ist report.' }, { status: 409 });
    }

    const groups = await freshBackupGroups(base44);
    const missing = REQUIRED_GROUPS.filter((g) => !groups.includes(g));
    if (missing.length > 0) {
      return Response.json({ error: 'Kein frisches Backup', reason: 'In BackupLog fehlt fuer die letzten 24 Stunden ein ok-Eintrag der Gruppen: ' + missing.join(', '), hint: 'Backup Gruppe 1 bis 6 laufen lassen, danach erneut versuchen.', groups_with_fresh_backup: groups }, { status: 409 });
    }

    let deleted = { reservations: 0, cleaningTasks: 0, todos: 0 };
    for (const r of oldReservations) { await base44.asServiceRole.entities.Reservation.delete(r.id); deleted.reservations++; }
    for (const t of oldCleaningTasks) { await base44.asServiceRole.entities.CleaningTask.delete(t.id); deleted.cleaningTasks++; }
    for (const t of oldTodos) { await base44.asServiceRole.entities.TodoItem.delete(t.id); deleted.todos++; }

    return Response.json({ success: true, mode: 'delete', deleted, candidates, never });
  } catch (error) {
    return Response.json({ success: false, error: error.message }, { status: 500 });
  }
});