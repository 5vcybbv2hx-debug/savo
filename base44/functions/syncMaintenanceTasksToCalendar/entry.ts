import { createClientFromRequest } from 'npm:@base44/sdk@0.8.6';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        // Löscht Events und legt Aufgaben an (mit Service-Rolle) — nur Workflow/Admin.
        const guard = await requireAutomationOrAdmin(base44);
        if (guard) return guard;

        // Fetch all active maintenance tasks
        const tasks = await base44.asServiceRole.entities.MaintenanceTask.filter({
            is_active: true,
            sync_to_calendar: true
        });

        // Delete old maintenance events and reminders from Event entity
        const allEvents = await base44.asServiceRole.entities.Event.list();
        const eventsToDelete = allEvents.filter(event => 
            event.title?.startsWith('Wartung: ') || 
            event.title?.startsWith('⏰ Erinnerung: ')
        );
        
        for (const event of eventsToDelete) {
            await base44.asServiceRole.entities.Event.delete(event.id);
        }

        let synced = 0;
        let reminders = 0;

        for (const task of tasks) {
            if (!task.next_maintenance) continue;

            // Create reminder as TodoItem if enabled
            if (task.enable_reminders) {
                const reminderDate = new Date(task.next_maintenance);
                reminderDate.setDate(reminderDate.getDate() - (task.reminder_days_before || 7));
                const reminderDateStr = reminderDate.toISOString().split('T')[0];

                const existingReminders = await base44.asServiceRole.entities.TodoItem.filter({
                    title: `⏰ Wartung: ${task.equipment_name}`,
                    due_date: reminderDateStr
                });

                if (existingReminders.length === 0) {
                    await base44.asServiceRole.entities.TodoItem.create({
                        title: `⏰ Wartung: ${task.equipment_name}`,
                        description: `${task.task_description}\nWartung fällig am: ${new Date(task.next_maintenance).toLocaleDateString('de-DE')}`,
                        category: "Wartung",
                        priority: "hoch",
                        status: "offen",
                        due_date: reminderDateStr,
                        assigned_to: task.responsible || ""
                    });
                    reminders++;
                }
            }
        }

        return Response.json({
            success: true,
            message: `Synchronisiert: ${synced} Wartungen, ${reminders} Erinnerungen`,
            synced,
            reminders
        });
    } catch (error) {
        console.error('Error:', error);
        return Response.json({ error: error.message }, { status: 500 });
    }
});