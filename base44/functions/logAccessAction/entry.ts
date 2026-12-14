import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

/**
 * Logs critical actions to AccessLog entity.
 *
 * Sicherheit: Der Eintrag darf kein freier Textbaustein sein, sonst kann jeder
 * angemeldete Nutzer das Audit-Protokoll fälschen. Deshalb:
 * - Aktion und Ressourcentyp müssen aus einer festen Liste stammen.
 * - Nutzerbezug (E-Mail, User-ID) kommt ausschließlich aus der Session.
 * - Der Ressourcenbezug wird serverseitig geprüft: der Aufrufer muss die
 *   Ressource besitzen (oder Admin sein) — erfundene IDs erzeugen keinen Eintrag.
 * - Schreib-/Export-Aktionen dürfen nur Admins protokollieren.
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

const ADMIN_ONLY_ACTIONS = ['delete_document', 'update_employee', 'export_data'];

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

    const isAdmin = user.role === 'admin';
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '');
    const resourceType = String(body?.resource_type || '');
    const resourceId = body?.resource_id == null ? null : String(body.resource_id).slice(0, 200);
    const notes = body?.notes == null ? null : String(body.notes).slice(0, 500);

    if (!ALLOWED_ACTIONS.includes(action)) {
      return Response.json({ error: 'Unknown action' }, { status: 400 });
    }
    if (!resourceType || !ALLOWED_RESOURCE_TYPES.includes(resourceType)) {
      return Response.json({ error: 'Unknown resource type' }, { status: 400 });
    }
    if (!resourceId) {
      return Response.json({ error: 'resource_id required' }, { status: 400 });
    }
    if (!isAdmin && ADMIN_ONLY_ACTIONS.includes(action)) {
      return Response.json({ error: 'Forbidden: Admin required' }, { status: 403 });
    }

    // Ressourcenbesitz serverseitig verifizieren — der Client behauptet ihn nur.
    const db = base44.asServiceRole.entities;
    let owned = isAdmin;

    if (!owned) {
      if (resourceType === 'Employee') {
        const employee = await db.Employee.get(resourceId).catch(() => null);
        owned = !!employee && !!user.email && employee.email === user.email;
      } else if (resourceType === 'EmployeeDocument') {
        const document = await db.EmployeeDocument.get(resourceId).catch(() => null);
        const employeeId = document?.employee_id || resourceId;
        const employee = employeeId ? await db.Employee.get(employeeId).catch(() => null) : null;
        owned = !!employee && !!user.email && employee.email === user.email;
      } else if (resourceType === 'TimeEntry') {
        const entry = await db.TimeEntry.get(resourceId).catch(() => null);
        owned = !!entry && entry.created_by_id === user.id;
      }
      // PersonalData: nur Admins (owned bleibt false)
    }

    if (!owned) {
      return Response.json({ error: 'Forbidden: not your resource' }, { status: 403 });
    }

    await db.AccessLog.create({
      user_email: user.email,
      action,
      resource_id: resourceId,
      resource_type: resourceType,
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