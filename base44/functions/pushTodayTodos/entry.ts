import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * Täglicher Aufgaben-Push um 18:00 (Europe/Berlin).
 *
 * Empfänger: alle Mitarbeiter mit Schicht am heutigen Tag, die offene,
 * heute fällige Aufgaben haben — Aushilfe, Vollzeit, Barkeeper.
 * Manager nur, wenn sie selbst eine Schicht haben. Niemals Broadcast.
 *
 * Fällig heute:
 *   - next_due == heute, ODER
 *   - recurrence_weekday == heutiger Wochentag und (next_due fehlt oder next_due <= heute)
 *   Nur offene, nicht archivierte Aufgaben mit zuverdienst === true.
 *
 * Jeder Empfänger bekommt nur seine eigenen Aufgaben (assigned_to = eigene
 * Employee-ID); Aushilfen zusätzlich noch nicht zugewiesene Aufgaben.
 *
 * Idempotent: pro Tag und Mitarbeiter höchstens ein Push (Merker = Notification
 * mit related_id "todo-push-<YYYY-MM-DD>").
 */
const ALLOWED_ROLES = ['Aushilfe', 'Vollzeit', 'Barkeeper', 'Manager'];
const TODOS_URL = 'https://bar-shift-pro-fc3522b9.base44.app/Todos';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const dryRun = body?.dry_run === true;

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

    // 2) Alle eingeteilten Mitarbeiter — Manager nur, wenn sie eine Schicht haben
    const employees = await base44.asServiceRole.entities.Employee.filter({ id: { $in: shiftEmployeeIds } });
    const recipientsPool = employees.filter(
      (e) => e.is_active !== false && !e.is_system_account && ALLOWED_ROLES.includes(e.role)
    );
    if (recipientsPool.length === 0) {
      return Response.json({ success: true, sent: 0, date: today, reason: `Niemand im Schichtplan am ${today}` });
    }

    // 3) Fällige Aufgaben von heute — reguläre Aufgaben UND Zuverdienst-Aufgaben
    const openTodos = await base44.asServiceRole.entities.TodoItem.filter({ status: 'offen' });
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
    const aushilfen = recipientsPool.filter((e) => e.role === 'Aushilfe');
    const shiftStartOf = (employeeId) =>
      shifts.filter((s) => s.employee_id === employeeId).map((s) => s.start_time || '99:99').sort()[0] || '99:99';
    const primary = aushilfen.length > 0
      ? [...aushilfen].sort((a, b) => shiftStartOf(a.id).localeCompare(shiftStartOf(b.id)))[0]
      : null;

    const unassigned = dueToday.filter((t) => !t.assigned_to);
    let assignedCount = 0;
    if (primary) {
      for (const todo of unassigned) {
        if (!dryRun) {
          await base44.asServiceRole.entities.TodoItem.update(todo.id, {
            assigned_to: primary.id,
            assigned_to_names: [primary.name],
          });
        }
        todo.assigned_to = primary.id;
        assignedCount++;
      }
    }

    // 5) Push je Empfänger — nur eigene Aufgaben, kein Broadcast
    const results = [];
    let sent = 0;

    for (const recipient of recipientsPool) {
      const tasks = dueToday.filter((t) =>
        t.assigned_to === recipient.id || (!t.assigned_to && recipient.role === 'Aushilfe')
      );
      if (tasks.length === 0) {
        results.push({ employee: recipient.name, sent: false, reason: 'Keine eigenen Aufgaben' });
        continue;
      }

      const already = await base44.asServiceRole.entities.Notification.filter({
        recipient_id: recipient.id,
        related_id: markerId,
      });
      if (already.length > 0) {
        results.push({ employee: recipient.name, sent: false, reason: 'Heute bereits gesendet' });
        continue;
      }

      const lines = tasks.slice(0, 4).map((t) => `• ${t.title}`);
      if (tasks.length > 4) lines.push(`und ${tasks.length - 4} weitere`);

      if (dryRun) {
        results.push({ employee: recipient.name, role: recipient.role, dryRun: true, tasks: tasks.length, message: lines.join('\n') });
        continue;
      }

      await base44.asServiceRole.functions.invoke('sendPushNotification', {
        title: 'Deine Aufgaben heute',
        message: lines.join('\n'),
        external_user_id: recipient.id,
        url: TODOS_URL,
      });

      // Merker für die Idempotenz — keine Sammelnachricht, nur diese eine Person
      await base44.asServiceRole.entities.Notification.create({
        type: 'task',
        category: 'aufgabe',
        priority: 'info',
        title: 'Deine Aufgaben heute',
        message: lines.join('\n'),
        recipient_id: recipient.id,
        recipient_email: recipient.email || '',
        related_id: markerId,
        target_roles: [],
        read_by: [],
        created_by: user.email,
      });

      sent++;
      results.push({ employee: recipient.name, role: recipient.role, sent: true, tasks: tasks.length });
    }

    return Response.json({
      success: true,
      date: today,
      weekday,
      dueTodos: dueToday.length,
      assigned: assignedCount,
      sent,
      dryRun,
      results,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});