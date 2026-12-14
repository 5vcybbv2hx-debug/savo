import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

/**
 * Logs critical actions to AccessLog entity.
 *
 * Sicherheit: Der Eintrag darf kein freier Textbaustein sein, sonst kann jeder
 * angemeldete Nutzer das Audit-Protokoll fälschen. Deshalb:
 * - Aktion und Ressourcentyp müssen aus einer festen Liste stammen.
 * - Nutzerbezug (E-Mail, User-ID) kommt ausschließlich aus der Session.
 * - status wird serverseitig bestimmt, notes ist reiner Zusatztext.
 */
const ALLOWED_ACTIONS = [
  'view_document',
  'view_employee',
  'view_timeentry',
  'upload_document',
  'delete_document',
  'export_data',
  'update_employee',
];

const ALLOWED_RESOURCE_TYPES = [
  'EmployeeDocument',
  'Employee',
  'TimeEntry',
  'PersonalData',
];

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '');
    const resourceType = String(body?.resource_type || '');
    const resourceId = body?.resource_id == null ? null : String(body.resource_id).slice(0, 200);
    const notes = body?.notes == null ? null : String(body.notes).slice(0, 500);

    if (!ALLOWED_ACTIONS.includes(action)) {
      return Response.json({ error: 'Unknown action' }, { status: 400 });
    }
    if (resourceType && !ALLOWED_RESOURCE_TYPES.includes(resourceType)) {
      return Response.json({ error: 'Unknown resource type' }, { status: 400 });
    }

    await base44.asServiceRole.entities.AccessLog.create({
      user_email: user.email,
      action,
      resource_id: resourceId,
      resource_type: resourceType || null,
      status: 'success',
      timestamp: new Date().toISOString(),
      notes,
      ip_address: req.headers.get('x-forwarded-for') || 'unknown',
      user_agent: req.headers.get('user-agent') || 'unknown'
    });

    return Response.json({
      success: true,
      message: 'Action logged'
    });

  } catch (error) {
    console.error('logAccessAction error:', error);
    return Response.json({ error: 'Failed to log action' }, { status: 500 });
  }
});