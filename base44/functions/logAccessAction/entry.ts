import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Schreibt einen Audit-Eintrag in AccessLog.
 *
 * Sicherheit: Der Eintrag darf kein freier Textbaustein sein, sonst kann jeder
 * angemeldete Nutzer das Audit-Protokoll fälschen. Deshalb:
 * - Aktion und Ressourcentyp müssen aus einer festen Liste stammen.
 * - Nutzerbezug (E-Mail) kommt ausschließlich aus der Session.
 * - Dokument- und Mitarbeiter-ID werden serverseitig aus dem Dokument gelesen,
 *   nicht vom Client übernommen.
 * - Der Aufrufer muss das Dokument verantworten: Ersteller, betroffener
 *   Mitarbeiter, Manager oder Admin.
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

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));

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
    if (!resourceType || !ALLOWED_RESOURCE_TYPES.includes(resourceType)) {
      return Response.json({ error: 'Unknown resource type' }, { status: 400 });
    }
    if (!resourceId) {
      return Response.json({ error: 'resource_id required' }, { status: 400 });
    }

    const db = base44.asServiceRole.entities;
    const isAdmin = user.role === 'admin';
    const me = (await db.Employee.filter({ email: user.email }))?.[0] || null;
    const isManager = isAdmin || me?.role === 'Manager';

    if (!isManager && ADMIN_ONLY_ACTIONS.includes(action)) {
      return Response.json({ error: 'Forbidden: Admin required' }, { status: 403 });
    }

    let owned = isAdmin || isManager;
    let employeeId = me?.id || null;

    if (resourceType === 'EmployeeDocument') {
      const document = await db.EmployeeDocument
        .get(resourceId)
        .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      if (!document) {
        return Response.json({ error: 'Document not found' }, { status: 404 });
      }
      employeeId = document.employee_id || employeeId;
      if (!owned) {
        const employee = employeeId
          ? await db.Employee.get(employeeId).catch(() => null)
          : null;
        owned = document.created_by_id === user.id
          || (!!employee && !!user.email && employee.email === user.email);
      }
    } else if (resourceType === 'Employee') {
      const employee = await db.Employee
        .get(resourceId)
        .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      if (!employee) {
        return Response.json({ error: 'Employee not found' }, { status: 404 });
      }
      employeeId = employee.id;
      owned = owned || (!!user.email && employee.email === user.email);
    } else if (resourceType === 'TimeEntry') {
      const entry = await db.TimeEntry
        .get(resourceId)
        .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      if (!entry) {
        return Response.json({ error: 'TimeEntry not found' }, { status: 404 });
      }
      employeeId = entry.employee_id || employeeId;
      owned = owned || entry.created_by_id === user.id;
    }

    if (!owned) {
      return Response.json({ error: 'Forbidden: not your resource' }, { status: 403 });
    }

    await db.AccessLog.create({
      user_email: user.email,
      action,
      resource_id: resourceId,
      resource_type: resourceType,
      employee_id: employeeId || null,
      status: 'success',
      timestamp: new Date().toISOString(),
      notes,
      ip_address: req.headers.get('x-forwarded-for') || 'unknown',
      user_agent: req.headers.get('user-agent') || 'unknown',
    });

    return Response.json({ success: true, message: 'Action logged' });
  } catch (error) {
    console.error('logAccessAction error:', error);
    return Response.json({ error: 'Failed to log action' }, { status: 500 });
  }
}