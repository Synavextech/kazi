import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { sendExpertRequestConfirmationEmail } from '../config/mailer.js';
import { optionalAuth, rateLimit, requireAuth } from '../middleware/auth.js';
import { publishRealtimeEvent } from '../realtime/uwsServer.js';

const expertRequestSchema = z.object({
  client_name: z.string().trim().min(2, 'Contact / organization name is required').max(120),
  client_email: z.string().trim().email('Valid email address is required'),
  client_phone: z.string().trim().min(6, 'Phone number is required').max(30),
  category_id: z.string().trim().min(2, 'Please select an expertise category'),
  required_role: z.string().trim().min(2, 'Required role or specialization is required').max(120),
  number_of_personnel: z.coerce.number().int().min(1).max(500).default(1),
  location: z.string().trim().min(2, 'Work location is required').max(150),
  project_description: z.string().trim().min(15, 'Please describe the job scope and requirements').max(3000),
  budget_range: z.string().trim().max(120).optional().nullable()
});

export async function hiringRoutes(fastify) {
  const submitLimit = rateLimit({
    bucket: 'hiring_submit',
    max: 10,
    windowSeconds: 900,
    message: 'Too many hiring requests submitted recently. Please wait a few minutes before submitting another.'
  });

  fastify.post('/api/hiring/requests', { preHandler: [submitLimit, optionalAuth] }, async (request, reply) => {
    const parsed = expertRequestSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid expert hiring request.' });
    }

    const input = parsed.data;
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from('expert_hiring_requests')
      .insert({
        client_name: input.client_name,
        client_email: input.client_email.toLowerCase(),
        client_phone: input.client_phone,
        category_id: input.category_id,
        required_role: input.required_role,
        number_of_personnel: input.number_of_personnel,
        location: input.location,
        project_description: input.project_description,
        budget_range: input.budget_range || null,
        status: 'pending'
      })
      .select('*, categories(category_name)')
      .single();

    if (error) return reply.code(400).send({ error: error.message });

    await sendExpertRequestConfirmationEmail({
      to: data.client_email,
      clientName: data.client_name,
      requiredRole: data.required_role,
      location: data.location
    });

    await publishRealtimeEvent('admin:events', 'expert_request:created', {
      id: data.id,
      client_name: data.client_name,
      required_role: data.required_role,
      location: data.location
    });

    return reply.code(201).send({ request: data });
  });

  fastify.get('/api/hiring/requests/mine', { preHandler: [requireAuth] }, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('expert_hiring_requests')
      .select('*, categories(category_name)')
      .eq('client_email', request.user.email.toLowerCase())
      .order('created_at', { ascending: false });

    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ requests: data || [] });
  });
}
