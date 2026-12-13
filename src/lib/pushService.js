import { base44 } from '@/api/base44Client';

export async function sendPushNotification({ title, message, external_user_id, target_role, url }) {
  try {
    const res = await base44.functions.invoke('sendPushNotification', {
      title, message, external_user_id, target_role, url,
    });
    return res?.data;
  } catch (err) {
    console.error('[Push] Fehler:', err);
  }
}