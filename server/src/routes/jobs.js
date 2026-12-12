import { getSupabaseAdmin } from '../config/supabase.js';
import { redis, isRedisReady, REDIS_KEYS } from '../config/redis.js';
import { optionalAuth, requireRole } from '../middleware/auth.js';

function normalize(str = '') {
  return String(str).toLowerCase().trim();
}

function regionMatchesCountry(targetRegion = '', targetCountry = '', location = '') {
  const region = normalize(targetRegion);
  const country = normalize(targetCountry);
  const loc = normalize(location);

  if (!region || region === 'global / any' || region === 'global / any country' || region === 'global') {
    return true;
  }
  if (region.includes('uae') || region.includes('gcc') || region.includes('united arab emirates')) {
    return ['uae', 'united arab emirates', 'dubai', 'abu dhabi', 'saudi', 'qatar', 'gcc', 'oman', 'kuwait', 'bahrain']
      .some((k) => country.includes(k) || loc.includes(k));
  }
  if (region === 'united states' || region === 'usa' || region === 'united states of america') {
    return ['usa', 'united states', 'u.s.', 'us'].some((k) => country === k || country.includes('united states') || loc.includes('usa') || loc.includes('united states'));
  }
  if (region === 'united kingdom' || region === 'uk') {
    return ['uk', 'united kingdom', 'london', 'britain', 'england', 'scotland'].some((k) => country.includes(k) || loc.includes(k));
  }
  return country.includes(region) || region.includes(country) || loc.includes(region);
}

function scoreJobForProfile(job, profile) {
  let score = 0;
  const reasons = [];

  const preferredCategories = Array.isArray(profile.preferred_category_ids)
    ? profile.preferred_category_ids
    : [];
  const preferredRoles = Array.isArray(profile.preferred_roles)
    ? profile.preferred_roles.map(normalize)
    : [];
  const userSkills = Array.isArray(profile.skills) ? profile.skills.map(normalize) : [];
  const userCerts = Array.isArray(profile.certifications) ? profile.certifications.map(normalize) : [];

  // 1. Category alignment (35 pts)
  if (preferredCategories.length > 0 && preferredCategories.includes(job.category_id)) {
    score += 35;
    reasons.push('Matches your preferred category');
  } else if (preferredCategories.length === 0) {
    score += 10;
  }

  // 2. Role alignment (20 pts)
  const roleHaystack = `${normalize(job.role_name)} ${normalize(job.title)}`;
  if (preferredRoles.some((r) => r && roleHaystack.includes(r))) {
    score += 20;
    reasons.push('Aligns with your target role');
  }

  // 3. Target region / country alignment (20 pts)
  if (regionMatchesCountry(profile.target_region, job.target_country, job.location)) {
    score += 20;
    const isGlobalAny =
      !profile.target_region ||
      ['global / any', 'global / any country', 'global'].includes(normalize(profile.target_region));
    reasons.push(
      !isGlobalAny
        ? `In your preferred country (${profile.target_region})`
        : 'Matches global availability'
    );
  }

  // 4. Preferred city alignment (10 pts)
  const prefCity = normalize(profile.preferred_city);
  if (prefCity && (normalize(job.location).includes(prefCity) || normalize(job.target_country).includes(prefCity))) {
    score += 10;
    reasons.push(`Preferred location (${profile.preferred_city})`);
  }

  // 5. Skills, certifications & education keyword overlap (15 pts)
  const jobCorpus = normalize([
    job.title,
    job.role_name,
    job.description,
    ...(job.requirements || []),
    ...(job.required_documents || [])
  ].join(' '));

  const matchedTokens = [...new Set([...userSkills, ...userCerts])].filter(
    (token) => token.length >= 2 && jobCorpus.includes(token)
  );

  if (matchedTokens.length > 0) {
    score += Math.min(15, matchedTokens.length * 5);
    reasons.push(`${matchedTokens.length} skill/qualification match${matchedTokens.length > 1 ? 'es' : ''}`);
  } else if (profile.academic_level && jobCorpus.includes(normalize(profile.academic_level).split(' ')[0])) {
    score += 8;
    reasons.push('Matches your education level');
  }

  return {
    match_score: Math.min(100, score),
    match_reasons: reasons.length > 0 ? reasons : ['Open active opportunity']
  };
}

function anonymizeCandidateName(fullName = '') {
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Verified Candidate';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1][0].toUpperCase()}.`;
}

export async function jobsRoutes(fastify) {
  fastify.get('/api/jobs/categories', async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const [{ data: categories, error: catErr }, { data: roles, error: roleErr }] = await Promise.all([
      supabase.from('categories').select('*').order('category_name', { ascending: true }),
      supabase.from('category_roles').select('*').order('role_name', { ascending: true })
    ]);

    if (catErr) return reply.code(500).send({ error: catErr.message });
    if (roleErr) return reply.code(500).send({ error: roleErr.message });

    const rolesByCat = new Map();
    for (const r of roles || []) {
      if (!rolesByCat.has(r.category_id)) rolesByCat.set(r.category_id, []);
      rolesByCat.get(r.category_id).push(r);
    }

    const enriched = (categories || []).map((c) => ({
      ...c,
      roles: rolesByCat.get(c.id) || []
    }));

    return reply.send({ categories: enriched });
  });

  // Left Pane (Positions Component): Dynamically posted active vacancies
  fastify.get('/api/jobs', { preHandler: [optionalAuth] }, async (request, reply) => {
    const { search, category_id, country, employment_type } = request.query || {};
    const supabase = getSupabaseAdmin();

    let query = supabase
      .from('jobs')
      .select('*, categories(id, category_name, slug)')
      .eq('status', 'active')
      .order('created_at', { ascending: false });

    if (category_id) query = query.eq('category_id', category_id);
    if (country) query = query.ilike('target_country', `%${country}%`);
    if (employment_type) query = query.eq('employment_type', employment_type);
    if (search) {
      const clean = String(search).replace(/[,%]/g, ' ').trim();
      if (clean) {
        query = query.or(`title.ilike.%${clean}%,role_name.ilike.%${clean}%,location.ilike.%${clean}%`);
      }
    }

    const { data: jobs, error } = await query;
    if (error) return reply.code(500).send({ error: error.message });

    let appliedJobIds = new Set();
    if (request.user) {
      const { data: myApps } = await supabase
        .from('applications')
        .select('job_id')
        .eq('user_id', request.user.id);
      appliedJobIds = new Set((myApps || []).map((a) => a.job_id));
    }

    const enriched = (jobs || []).map((j) => ({
      ...j,
      already_applied: appliedJobIds.has(j.id)
    }));

    return reply.send({ jobs: enriched });
  });

  // Center Pane: Optimized User-Matched Jobs based on profile qualifications & preferences
  fastify.get('/api/jobs/matched', { preHandler: [requireRole('applicant')] }, async (request, reply) => {
    const supabase = getSupabaseAdmin();

    const [
      { data: profile, error: profErr },
      { data: jobs, error: jobsErr },
      { data: myApps }
    ] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', request.user.id).single(),
      supabase
        .from('jobs')
        .select('*, categories(id, category_name, slug)')
        .eq('status', 'active')
        .order('created_at', { ascending: false }),
      supabase.from('applications').select('job_id, status').eq('user_id', request.user.id)
    ]);

    if (profErr || !profile) return reply.code(404).send({ error: 'Profile not found.' });
    if (jobsErr) return reply.code(500).send({ error: jobsErr.message });

    const appMap = new Map((myApps || []).map((a) => [a.job_id, a.status]));

    const matched = (jobs || [])
      .map((job) => {
        const { match_score, match_reasons } = scoreJobForProfile(job, profile);
        return {
          ...job,
          match_score,
          match_reasons,
          already_applied: appMap.has(job.id),
          application_status: appMap.get(job.id) || null
        };
      })
      .sort((a, b) => {
        if (b.match_score !== a.match_score) return b.match_score - a.match_score;
        return new Date(b.created_at) - new Date(a.created_at);
      });

    return reply.send({
      jobs: matched,
      preferencesSummary: {
        target_region: profile.target_region,
        preferred_city: profile.preferred_city,
        preferred_category_ids: profile.preferred_category_ids || [],
        academic_level: profile.academic_level
      }
    });
  });

  // Right Pane (Execution Panel): Recent settled hirings across the platform
  fastify.get('/api/jobs/recent-hirings', async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('applications')
      .select(`
        id,
        applicant_name,
        status,
        updated_at,
        jobs (
          id,
          title,
          role_name,
          location,
          target_country,
          employment_type,
          categories ( category_name )
        )
      `)
      .eq('status', 'hired')
      .order('updated_at', { ascending: false })
      .limit(20);

    if (error) return reply.code(500).send({ error: error.message });

    const hirings = (data || []).map((row) => ({
      id: row.id,
      candidate_display: anonymizeCandidateName(row.applicant_name),
      job_id: row.jobs?.id || null,
      job_title: row.jobs?.title || 'Role Placed',
      role_name: row.jobs?.role_name || '',
      category_name: row.jobs?.categories?.category_name || '',
      location: row.jobs?.location || '',
      target_country: row.jobs?.target_country || '',
      employment_type: row.jobs?.employment_type || '',
      hired_at: row.updated_at
    }));

    return reply.send({ hirings });
  });

  fastify.get('/api/jobs/:id', { preHandler: [optionalAuth] }, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data: job, error } = await supabase
      .from('jobs')
      .select('*, categories(id, category_name, slug)')
      .eq('id', request.params.id)
      .single();

    if (error || !job) return reply.code(404).send({ error: 'Job vacancy not found.' });
    if (job.status !== 'active' && request.user?.role !== 'admin') {
      return reply.code(404).send({ error: 'This job vacancy is no longer active.' });
    }

    let alreadyApplied = false;
    if (request.user) {
      const { data: existing } = await supabase
        .from('applications')
        .select('id')
        .eq('job_id', job.id)
        .eq('user_id', request.user.id)
        .maybeSingle();
      alreadyApplied = Boolean(existing);
    }

    return reply.send({ job: { ...job, already_applied: alreadyApplied } });
  });

  // Essential job-click tracking in Redis to inform employers of clicks to their jobs
  fastify.post('/api/jobs/:id/click', { preHandler: [optionalAuth] }, async (request, reply) => {
    const jobId = String(request.params.id || '').trim();
    if (!jobId) return reply.code(400).send({ error: 'Job ID is required.' });

    let clicks = 0;
    if (isRedisReady()) {
      clicks = await redis.incr(REDIS_KEYS.jobClicks(jobId));
    }

    return reply.send({ tracked: true, jobId, clicks });
  });
}
