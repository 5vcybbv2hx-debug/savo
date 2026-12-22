/**
 * onTeamMeetingTopic — Push an die Manager, wenn ein neues Meeting-Thema einträgt.
 *
 * Aufruf: Workflow "Push: Meeting-Thema → Manager" (Trigger: TeamMeetingTopic create).
 * Deep-Link: /TeamMeeting — der Klick öffnet die Teamsitzung.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { notifyManagers } from '../../shared/notifyManagers.ts';

const ROUTE = '/TeamMeeting';

function truncate(str: unknown, max: number) {
    const s = String(str || '');
    return s.length > max ? `${s.slice(0, max)}…` : s;
}

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const body = await req.json().catch(() => ({}));
        const data = body?.args?.data || body?.data || body?.args || body || {};

        if (data?.is_archived === true) {
            return Response.json({ message: 'Thema archiviert — kein Push' });
        }

        const author = data?.employee_name || 'Ein Teammitglied';
        const topic = truncate(data?.topic, 80) || 'Neues Thema';

        await notifyManagers(base44, {
            type: 'task',
            category: 'system',
            priority: data?.priority === 'hoch' ? 'kritisch' : 'wichtig',
            title: '🗣️ Neues Meeting-Thema',
            message: `${author}: ${topic}`,
            route: ROUTE,
        });

        return Response.json({ success: true, route: ROUTE });
    } catch (error: any) {
        console.error('[onTeamMeetingTopic] Fehler:', error);
        return Response.json({ error: error?.message || String(error) }, { status: 500 });
    }
});