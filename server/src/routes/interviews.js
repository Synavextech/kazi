import { getSupabaseAdmin } from '../config/supabase.js';
import { requireRole } from '../middleware/auth.js';
import { publishRealtimeEvent } from '../realtime/uwsServer.js';

export async function interviewsRoutes(fastify) {
  const applicantOnly = { preHandler: [requireRole('applicant')] };

  fastify.get('/api/interviews/mine', applicantOnly, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('interviews')
      .select(`
        *,
        applications (
          id,
          status,
          jobs (
            id,
            title,
            role_name,
            location,
            target_country
          )
        )
      `)
      .eq('user_id', request.user.id)
      .order('scheduled_date', { ascending: true });

    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ interviews: data || [] });
  });

  fastify.post('/api/interviews/:id/accept', applicantOnly, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const interviewId = request.params.id;

    const { data: existing, error: fetchErr } = await supabase
      .from('interviews')
      .select('*')
      .eq('id', interviewId)
      .eq('user_id', request.user.id)
      .single();

    if (fetchErr || !existing) {
      return reply.code(404).send({ error: 'Interview invitation not found.' });
    }

    if (existing.status === 'cancelled' || existing.status === 'completed') {
      return reply.code(400).send({ error: `Cannot accept an interview that is already ${existing.status}.` });
    }

    const nowIso = new Date().toISOString();
    const { data: updated, error: updateErr } = await supabase
      .from('interviews')
      .update({
        user_accepted: true,
        user_accepted_at: nowIso,
        status: 'accepted',
        updated_at: nowIso
      })
      .eq('id', interviewId)
      .select('*')
      .single();

    if (updateErr) return reply.code(500).send({ error: updateErr.message });

    await publishRealtimeEvent('admin:events', 'interview:accepted', {
      interview_id: updated.id,
      user_id: request.user.id,
      candidate_name: request.user.full_name,
      scheduled_date: updated.scheduled_date
    });

    return reply.send({ interview: updated });
  });
}
