// Coffeegeny : envoi des rappels dus par notification push (Web Push, clés VAPID).
// Appelée toutes les 5 minutes par pg_cron (voir docs/NOTIFICATIONS.md), avec l'en-tête x-cron-secret.
// Secrets : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:…), CRON_SECRET.
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const env = (k: string) => Deno.env.get(k) ?? '';

Deno.serve(async (req) => {
  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return new Response('forbidden', { status: 403 });
  webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

  // Rappels dus depuis moins de 12 h (plus vieux : sans intérêt, on les marque envoyés sans notifier).
  const now = new Date();
  const since = new Date(now.getTime() - 12 * 3600 * 1000).toISOString();
  await sb.from('reminders').update({ sent_at: now.toISOString() }).is('sent_at', null).lt('fire_at', since);
  const { data: due, error } = await sb.from('reminders').select('id, user_id, rid, title, body').is('sent_at', null).lte('fire_at', now.toISOString()).limit(500);
  if (error) return new Response(error.message, { status: 500 });
  if (!due?.length) return Response.json({ sent: 0 });

  const users = [...new Set(due.map((r) => r.user_id))];
  const { data: subs } = await sb.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth').in('user_id', users);
  let sent = 0;
  const gone: string[] = [];
  for (const r of due) {
    const payload = JSON.stringify({ title: r.title, body: r.body, tag: `coffeegeny-${r.rid}` });
    for (const s of (subs ?? []).filter((x) => x.user_id === r.user_id)) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600 });
        sent++;
      } catch (e) {
        // Abonnement expiré ou retiré par le navigateur : on l'oublie.
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(s.id);
      }
    }
  }
  await sb.from('reminders').update({ sent_at: now.toISOString() }).in('id', due.map((r) => r.id));
  if (gone.length) await sb.from('push_subscriptions').delete().in('id', [...new Set(gone)]);
  // Ménage : rappels envoyés depuis plus de 30 jours.
  await sb.from('reminders').delete().lt('sent_at', new Date(now.getTime() - 30 * 86400 * 1000).toISOString());
  return Response.json({ sent, reminders: due.length, expired: gone.length });
});
