import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import OpenAI from 'npm:openai@6.45.0';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { action, request, videoId } = await req.json();

    // SECURITY: Video-Erstellung kostet Integration-Credits und 'retrieve' liefert
    // Ergebnisse fremder Videos — beides nur für Manager/Admins.
    if (action !== 'create' && action !== 'retrieve') {
      return Response.json({ error: 'Invalid action' }, { status: 400 });
    }

    const emps = await base44.asServiceRole.entities.Employee.filter({ email: user.email });
    const emp = emps?.[0] || null;
    const isManager = user.role === 'admin' || ['Manager', 'Admin'].includes(emp?.role);
    if (!isManager) return Response.json({ error: 'Forbidden' }, { status: 403 });

    if (action === 'create' && (!request || typeof request !== 'object')) {
      return Response.json({ error: 'request fehlt' }, { status: 400 });
    }

    const { baseURL, token, headers } = base44.asServiceRole.aiGateway.connection();
    const videos = new OpenAI({ baseURL, apiKey: token, defaultHeaders: headers }).videos;

    if (action === 'create') {
      const result = await videos.create(request, { maxRetries: 0 });
      return Response.json(result, { status: 202 });
    }

    const result = await videos.retrieve(videoId);
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}