import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { verifySmtpConnection, sendTestSmtpEmail } from '../config/mailer.js';
import {
  evaluateProfileCompleteness,
  getUserApplicationDrafts,
  runPendingRemindersSweep
} from '../services/notificationService.js';

const testSmtpSchema = z.object({
  to: z.string().trim().email('Valid recipient email is required').optional()
});

const runRemindersSchema = z.object({
  force: z.boolean().optional().default(false)
});

export async function notificationsRoutes(fastify) {
  // Fetch authenticated user's notifications, unread count, profile completeness, and pending application drafts
  fastify.get('/api/notifications', { preHandler: [requireAuth] }, async (request, reply) => {
    const supabase = getSupabaseAdmin();

    const [{ data: profile }, { data: notifications, error: notifErr }, pendingDrafts] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', request.user.id).single(),
      supabase
        .from('notifications')
        .select('*')
        .eq('user_id', request.user.id)
        .order('created_at', { ascending: false })
        .limit(40),
      getUserApplicationDrafts(request.user.id)
    ]);

    // Gracefully handle case where notifications table hasn't been migrated yet
    const list = notifErr ? [] : (notifications || []);
    const unreadCount = list.filter((n) => !n.is_read).length;
    const isApplicant = profile?.role === 'applicant';
    const profileCompleteness = isApplicant
      ? evaluateProfileCompleteness(profile)
      : { isComplete: true, percent: 100, completedCount: 6, totalCount: 6, missingItems: [] };

    return reply.send({
      notifications: list,
      unreadCount,
      profileCompleteness,
      pendingDrafts: isApplicant ? pendingDrafts : []
    });
  });

  fastify.patch('/api/notifications/:id/read', { preHandler: [requireAuth] }, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', request.params.id)
      .eq('user_id', request.user.id)
      .select('*')
      .maybeSingle();

    if (error) return reply.code(400).send({ error: error.message });
    return reply.send({ notification: data });
  });

  fastify.patch('/api/notifications/read-all', { preHandler: [requireAuth] }, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', request.user.id)
      .eq('is_read', false);

    if (error) return reply.code(400).send({ error: error.message });
    return reply.send({ updated: true });
  });

  // Admin: Live SMTP Connection Diagnostics
  fastify.get('/api/admin/notifications/smtp-status', { preHandler: [requireRole('admin')] }, async (_request, reply) => {
    const status = await verifySmtpConnection();
    return reply.send({ smtp: status });
  });

  // Admin: Send Live Test SMTP Email
  fastify.post('/api/admin/notifications/test-smtp', { preHandler: [requireRole('admin')] }, async (request, reply) => {
    const parsed = testSmtpSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid recipient email.' });
    }

    const recipient = parsed.data.to || request.user.email;
    const result = await sendTestSmtpEmail({
      to: recipient,
      requestedBy: request.user.full_name || request.user.email
    });

    if (!result.sent) {
      return reply.code(502).send({
        error: `SMTP test failed: ${result.reason}`,
        result
      });
    }

    return reply.send({
      sent: true,
      to: recipient,
      messageId: result.messageId
    });
  });

  // Admin: Trigger Pending Application & Profile Setup Reminders Sweep
  fastify.post('/api/admin/notifications/run-reminders', { preHandler: [requireRole('admin')] }, async (request, reply) => {
    const parsed = runRemindersSchema.safeParse(request.body || {});
    const force = parsed.success ? parsed.data.force : false;
    const summary = await runPendingRemindersSweep({ force });
    return reply.send({ summary });
  });
}
