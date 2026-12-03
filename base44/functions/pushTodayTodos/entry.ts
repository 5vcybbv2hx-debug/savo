import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * Täglicher Aufgaben-Push um 18:00 (Europe/Berlin).
 *
 * Empfänger: ausschließlich Aushilfen, die am heutigen Tag im Schichtplan stehen.
 * Niemals Broadcast, niemals Vollzeit/Manager, niemals "alle".
 *
 * Fällig heute:
 *   - next_due == heute, ODER
 *   - recurrence_weekday == heutiger Wochentag und (next_due fehlt oder next_due <= heute)
 *   Nur offene, nicht archivierte Aufgaben mit zuverdienst === true.
 *
 * Idempotent: pro Tag und Mitarbeiter höchstens ein Push (Merker = Notification
 * mit related_id "todo-push-<YYYY-MM-DD>").
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const now = new Date();
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now);
    const weekday = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'long' }).format(now);
    const markerId = `todo-push-${today}`;

    // 1) Schichten von heute → wer steht überhaupt im Plan?
    const shifts = await base44.asServiceRole.entities.Shift.filter({ date: today });
    const shiftEmployeeIds = [...new Set(shifts.map((s) => s.employee_id).filter(Boolean))];
    if (shiftEmployeeIds.length === 0) {
      return Response.json({ success: true, sent: 0, date: today, reason: `Keine Schicht am ${today}` });
    }

    // 2) Nur Aushilfen — Vollzeit und Manager ausdrücklich ausgeschlossen
    const employees = await base44.asServiceRole.entities.Employee.filter({ id: { $in: shiftEmployeeIds } });
    const aushilfen = employees.filter(
      (e) => e.role === 'Aushilfe' && e.is_active !== false && !e.is_system_account
    );
    if (aushilfen.length === 0) {
      return Response.json({ success: true, sent: 0, date: today, reason: `Keine Aushilfe im Schichtplan am ${today}` });
    }

    // 3) Fällige Zuverdienst-Aufgaben von heute
    const openTodos = await base44.asServiceRole.entities.TodoItem.filter({ status: 'offen', zuverdienst: true });
    const dueToday = openTodos
      .filter((t) => t.is_archived !== true)
      .filter((t) => {
        if (t.next_due === today) return true;
        if (t.recurrence_weekday !== weekday) return false;
        return !t.next_due || t.next_due <= today;
      })
      .sort((a, b) => (a.planned_time || '99:99').localeCompare(b.planned_time || '99:99') || (a.title || '').localeCompare(b.title || ''));

    if (dueToday.length === 0) {
      return Response.json({ success: true, sent: 0, date: today, reason: `Keine fälligen Aufgaben am ${today}` });
    }

    // 4) Aufgaben ohne Zuweisung der eingetragenen Aushilfe zuweisen (früheste Schicht)
    const shiftStartOf = (employeeId) =>
      shifts.filter((s) => s.employee_id === employeeId).map((s) => s.start_time || '99:99').sort()[0] || '99:99';
    const primary = [...aushilfen].sort((a, b) => shiftStartOf(a.id).localeCompare(shiftStartOf(b.id)))[0];

    const unassigned = dueToday.filter((t) => !t.assigned_to);
    let assignedCount = 0;
    for (const todo of unassigned) {
      await base44.asServiceRole.entities.TodoItem.update(todo.id, {
        assigned_to: primary.id,
        assigned_to_names: [primary.name],
      });
      todo.assigned_to = primary.id;
      assignedCount++;
    }

    // 5) Push je Aushilfe — nur eigene Aufgaben, kein Broadcast
    const results = [];
    let sent = 0;

    for (const aushilfe of aushilfen) {
      const tasks = dueToday.filter((t) => t.assigned_to === aushilfe.id);
      if (tasks.length === 0) {
        results.push({ employee: aushilfe.name, sent: false, reason: 'Keine eigenen Aufgaben' });
        continue;
      }

      const already = await base44.asServiceRole.entities.Notification.filter({
        recipient_id: aushilfe.id,
        related_id: markerId,
      });
      if (already.length > 0) {
        results.push({ employee: aushilfe.name, sent: false, reason: 'Heute bereits gesendet' });
        continue;
      }

      const lines = tasks.slice(0, 4).map((t) => `• ${t.title}`);
      if (tasks.length > 4) lines.push(`und ${tasks.length - 4} weitere`);

      await base44.asServiceRole.functions.invoke('sendPushNotification', {
        title: 'Deine Aufgaben heute',
        message: lines.join('\n'),
        external_user_id: aushilfe.id,
        url: 'https://bar-shift-pro-fc3522b9.base44.app/Zuverdienst',
      });

      // Merker für die Idempotenz — keine Sammelnachricht, nur diese eine Person
      await base44.asServiceRole.entities.Notification.create({
        type: 'task',
        category: 'aufgabe',
        priority: 'info',
        title: 'Deine Aufgaben heute',
        message: lines.join('\n'),
        recipient_id: aushilfe.id,
        recipient_email: aushilfe.email || '',
        related_id: markerId,
        target_roles: [],
        read_by: [],
        created_by: user.email,
      });

      sent++;
      results.push({ employee: aushilfe.name, sent: true, tasks: tasks.length });
    }

    return Response.json({
      success: true,
      date: today,
      weekday,
      dueTodos: dueToday.length,
      assigned: assignedCount,
      sent,
      results,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});