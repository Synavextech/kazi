import { env, isSupabaseConfigured } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { redis, isRedisReady, REDIS_KEYS } from '../config/redis.js';
import { optionalAuth } from '../middleware/auth.js';

export async function contentRoutes(fastify) {
  // Record Cookie Declaration Acknowledgment in Redis + browser cookie
  fastify.post('/api/content/cookie-consent', { preHandler: [optionalAuth] }, async (request, reply) => {
    const clientId = String(request.body?.clientId || request.user?.id || 'anonymous').slice(0, 100);
    const consentRecord = {
      status: 'acknowledged',
      clientId,
      userId: request.user?.id || null,
      acknowledgedAt: new Date().toISOString(),
      policyVersion: '2026-12'
    };

    if (isRedisReady()) {
      await redis.set(
        REDIS_KEYS.cookieConsent(request.user?.id || clientId),
        JSON.stringify(consentRecord),
        'EX',
        60 * 60 * 24 * 365
      );
    }

    reply.setCookie('hiremetoday_cookie_consent', 'acknowledged', {
      httpOnly: false,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 365
    });

    return reply.send({ consent: consentRecord });
  });

  // Dynamic Landing Page Data — strictly from Supabase, zero mock data
  fastify.get('/api/content/landing', async (_request, reply) => {
    if (!isSupabaseConfigured()) {
      return reply.send({
        configured: false,
        partners: [],
        testimonials: [],
        metrics: {
          activeJobs: 0,
          categories: 0,
          settledHirings: 0,
          destinations: 0
        }
      });
    }

    const supabase = getSupabaseAdmin();
    const [
      { data: partners },
      { data: testimonials },
      { count: activeJobs },
      { count: categories },
      { count: settledHirings },
      { count: destinations }
    ] = await Promise.all([
      supabase
        .from('partners')
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true }),
      supabase
        .from('testimonials')
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true }),
      supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      supabase.from('categories').select('id', { count: 'exact', head: true }),
      supabase.from('applications').select('id', { count: 'exact', head: true }).eq('status', 'hired'),
      supabase.from('travel_destinations_rules').select('id', { count: 'exact', head: true })
    ]);

    return reply.send({
      configured: true,
      partners: partners || [],
      testimonials: testimonials || [],
      metrics: {
        activeJobs: activeJobs || 0,
        categories: categories || 0,
        settledHirings: settledHirings || 0,
        destinations: destinations || 0
      }
    });
  });

  // Dynamic FAQs — strictly from Supabase public.faqs
  fastify.get('/api/content/faqs', async (request, reply) => {
    if (!isSupabaseConfigured()) {
      return reply.send({ faqs: [], categories: [] });
    }

    const { category, search } = request.query || {};
    const supabase = getSupabaseAdmin();

    let query = supabase
      .from('faqs')
      .select('*')
      .eq('is_active', true)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (category) {
      query = query.eq('category', String(category));
    }

    const { data, error } = await query;
    if (error) {
      // Gracefully return empty if faqs table has not been migrated yet
      return reply.send({ faqs: [], categories: [] });
    }

    let items = data || [];
    if (search) {
      const q = String(search).trim().toLowerCase();
      if (q) {
        items = items.filter(
          (f) =>
            f.question.toLowerCase().includes(q) ||
            f.answer.toLowerCase().includes(q) ||
            f.category.toLowerCase().includes(q)
        );
      }
    }

    const categories = [...new Set((data || []).map((f) => f.category).filter(Boolean))];
    return reply.send({ faqs: items, categories });
  });
}
