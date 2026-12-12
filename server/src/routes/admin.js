import { z } from 'zod';
import {
  getSupabaseAdmin,
  createSignedStorageUrl,
  uploadDocumentToStorage
} from '../config/supabase.js';
import {
  sendInterviewInviteEmail,
  sendApplicationStatusEmail,
  sendKycStatusEmail,
  sendTravelServiceStatusEmail
} from '../config/mailer.js';
import {
  createAndDispatchNotification,
  notifyUsersOfNewCategoryJob
} from '../services/notificationService.js';
import { redis, isRedisReady, REDIS_KEYS } from '../config/redis.js';
import { requireRole, syncUserSessions } from '../middleware/auth.js';
import { publishRealtimeEvent } from '../realtime/uwsServer.js';

const jobSchema = z.object({
  title: z.string().trim().min(3, 'Job title is required').max(150),
  category_id: z.string().trim().min(2, 'Category is required'),
  role_name: z.string().trim().min(2, 'Role name is required').max(120),
  target_country: z.string().trim().min(2, 'Target country is required').max(80),
  location: z.string().trim().min(2, 'Location is required').max(150),
  employment_type: z.enum(['Full-Time', 'Contract', 'Overseas Placement', 'Apprenticeship']).default('Full-Time'),
  salary_range: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().min(15, 'Detailed job description is required').max(5000),
  requirements: z.array(z.string().trim().min(1)).default([]),
  required_documents: z.array(z.string().trim().min(1)).default([]),
  status: z.enum(['active', 'draft', 'closed', 'archived']).default('active'),
  deadline: z.string().trim().optional().nullable()
});

const applicationStatusSchema = z.object({
  status: z.enum(['applied', 'under_review', 'shortlisted', 'interview_scheduled', 'hired', 'rejected']),
  admin_notes: z.string().trim().max(2000).optional().nullable()
});

const scheduleInterviewSchema = z.object({
  application_id: z.string().uuid('Valid application ID is required'),
  scheduled_date: z.string().trim().min(5, 'Scheduled date and time is required'),
  location_or_link: z.string().trim().min(3, 'Venue or virtual meeting link is required').max(300),
  interview_type: z.enum(['In-Person', 'Video Call', 'Technical Practical Assessment']).default('In-Person'),
  required_documents_checklist: z.array(z.string().trim().min(1)).default([]),
  notes: z.string().trim().max(2000).optional().nullable()
});

const updateInterviewSchema = z.object({
  status: z.enum(['scheduled', 'accepted', 'completed', 'rescheduled', 'cancelled']).optional(),
  scheduled_date: z.string().trim().optional(),
  location_or_link: z.string().trim().max(300).optional(),
  interview_type: z.enum(['In-Person', 'Video Call', 'Technical Practical Assessment']).optional(),
  required_documents_checklist: z.array(z.string().trim().min(1)).optional(),
  notes: z.string().trim().max(2000).optional().nullable()
});

const kycReviewSchema = z.object({
  kyc_status: z.enum(['verified', 'rejected', 'pending', 'unverified']),
  kyc_rejection_reason: z.string().trim().max(1000).optional().nullable()
});

const userRoleSchema = z.object({
  role: z.enum(['applicant', 'employer', 'admin'])
});

const expertStatusSchema = z.object({
  status: z.enum(['pending', 'under_review', 'assigned', 'fulfilled', 'cancelled']),
  admin_notes: z.string().trim().max(2000).optional().nullable()
});

const travelUpdateSchema = z.object({
  service_status: z.enum([
    'submitted',
    'under_review',
    'document_verification',
    'embassy_processing',
    'ready_for_collection',
    'completed',
    'rejected'
  ]).optional(),
  payment_status: z.enum(['unpaid', 'pending', 'paid', 'refunded']).optional(),
  fee_amount: z.coerce.number().min(0).optional(),
  admin_notes: z.string().trim().max(2000).optional().nullable()
});

const testimonialSchema = z.object({
  author_name: z.string().trim().min(2).max(120),
  author_role: z.string().trim().min(2).max(120),
  author_location: z.string().trim().max(100).optional().nullable(),
  quote: z.string().trim().min(10).max(1500),
  rating: z.coerce.number().int().min(1).max(5).default(5),
  display_order: z.coerce.number().int().default(0),
  is_active: z.boolean().default(true)
});

const faqSchema = z.object({
  category: z.string().trim().min(2, 'FAQ category is required').max(100),
  question: z.string().trim().min(5, 'FAQ question is required').max(400),
  answer: z.string().trim().min(10, 'FAQ answer is required').max(4000),
  display_order: z.coerce.number().int().default(0),
  is_active: z.boolean().default(true)
});

const travelRuleSchema = z.object({
  country_code: z.string().trim().min(2, 'Country code is required').max(10).transform((v) => v.toUpperCase()),
  country_name: z.string().trim().min(2, 'Country name is required').max(120),
  min_passport_validity_months: z.coerce.number().int().min(0).max(36).default(6),
  blank_passport_pages_needed: z.coerce.number().int().min(0).max(20).default(2),
  yellow_fever_required: z.boolean().default(false),
  police_clearance_required: z.boolean().default(true),
  medical_exam_required: z.boolean().default(false),
  medical_authority: z.string().trim().max(200).optional().nullable(),
  attestation_required: z.boolean().default(false),
  visa_types_available: z
    .array(z.object({ type: z.string().trim().min(1), code: z.string().trim().min(1) }))
    .default([]),
  required_documents: z.array(z.string().trim().min(1)).default([]),
  processing_time_estimate: z.string().trim().min(2).max(120).default('2 - 4 Weeks'),
  notes: z.string().trim().max(2000).optional().nullable()
});

function anonymizeCandidateName(fullName = '') {
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Verified Candidate';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1][0].toUpperCase()}.`;
}

export async function adminRoutes(fastify) {
  const adminOnly = { preHandler: [requireRole('admin')] };

  // 1. Admin Overview Metrics (Supabase settled counts + Redis real-time telemetry)
  fastify.get('/api/admin/overview', adminOnly, async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const [
      { count: activeJobs },
      { count: totalApplications },
      { count: scheduledInterviews },
      { count: pendingKyc },
      { count: pendingExpertRequests },
      { count: activeTravelServices },
      { count: totalUsers }
    ] = await Promise.all([
      supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      supabase.from('applications').select('id', { count: 'exact', head: true }),
      supabase.from('interviews').select('id', { count: 'exact', head: true }).in('status', ['scheduled', 'accepted']),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('kyc_status', 'pending'),
      supabase.from('expert_hiring_requests').select('id', { count: 'exact', head: true }).in('status', ['pending', 'under_review']),
      supabase.from('travel_services').select('id', { count: 'exact', head: true }).not('service_status', 'in', '(completed,rejected)'),
      supabase.from('profiles').select('id', { count: 'exact', head: true })
    ]);

    let activeChats = 0;
    let onlineClients = 0;
    if (isRedisReady()) {
      [activeChats, onlineClients] = await Promise.all([
        redis.scard(REDIS_KEYS.chatActiveThreads),
        redis.hlen(REDIS_KEYS.presence)
      ]);
    }

    return reply.send({
      metrics: {
        activeJobs: activeJobs || 0,
        totalApplications: totalApplications || 0,
        scheduledInterviews: scheduledInterviews || 0,
        pendingKyc: pendingKyc || 0,
        pendingExpertRequests: pendingExpertRequests || 0,
        activeTravelServices: activeTravelServices || 0,
        totalUsers: totalUsers || 0,
        activeChats,
        onlineClients
      }
    });
  });

  // 2. Job Vacancies CRUD (Decentralized Dynamic Posting -> Real-Time Broadcast)
  fastify.get('/api/admin/jobs', adminOnly, async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('jobs')
      .select('*, categories(id, category_name)')
      .order('created_at', { ascending: false });

    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ jobs: data || [] });
  });

  fastify.post('/api/admin/jobs', adminOnly, async (request, reply) => {
    const parsed = jobSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid job vacancy payload.' });
    }

    const input = parsed.data;
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('jobs')
      .insert({
        ...input,
        deadline: input.deadline || null,
        created_by: request.user.id
      })
      .select('*, categories(id, category_name, slug)')
      .single();

    if (error) return reply.code(400).send({ error: error.message });

    if (data.status === 'active') {
      await publishRealtimeEvent('jobs:updates', 'job:created', { job: data });
      // Notify all users who selected this job's category (in-app + SMTP)
      notifyUsersOfNewCategoryJob(data).catch((err) =>
        console.error('[Notifications] New job category alert dispatch failed:', err.message)
      );
    }

    return reply.code(201).send({ job: data });
  });

  fastify.put('/api/admin/jobs/:id', adminOnly, async (request, reply) => {
    const parsed = jobSchema.partial().safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid job update.' });
    }

    const supabase = getSupabaseAdmin();
    const { data: existingJob } = await supabase
      .from('jobs')
      .select('status')
      .eq('id', request.params.id)
      .maybeSingle();

    const { data, error } = await supabase
      .from('jobs')
      .update({
        ...parsed.data,
        deadline: parsed.data.deadline === '' ? null : parsed.data.deadline,
        updated_at: new Date().toISOString()
      })
      .eq('id', request.params.id)
      .select('*, categories(id, category_name, slug)')
      .single();

    if (error) return reply.code(400).send({ error: error.message });

    await publishRealtimeEvent('jobs:updates', 'job:updated', { job: data });

    // If a draft/inactive vacancy is newly published as active, notify matching category users
    if (existingJob && existingJob.status !== 'active' && data.status === 'active') {
      notifyUsersOfNewCategoryJob(data).catch((err) =>
        console.error('[Notifications] Activated job category alert dispatch failed:', err.message)
      );
    }

    return reply.send({ job: data });
  });

  fastify.delete('/api/admin/jobs/:id', adminOnly, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('jobs').delete().eq('id', request.params.id);
    if (error) return reply.code(400).send({ error: error.message });

    await publishRealtimeEvent('jobs:updates', 'job:deleted', { jobId: request.params.id });
    return reply.send({ deleted: true, id: request.params.id });
  });

  // 3. Applications & Document Review
  fastify.get('/api/admin/applications', adminOnly, async (request, reply) => {
    const { status, job_id } = request.query || {};
    const supabase = getSupabaseAdmin();

    let query = supabase
      .from('applications')
      .select(`
        *,
        jobs ( id, title, role_name, location, target_country, category_id, categories(category_name) ),
        profiles ( id, full_name, email, phone_number, country, academic_level, kyc_status, skills, certifications, qualification_documents, kyc_documents ),
        interviews ( * )
      `)
      .order('created_at', { ascending: false });

    if (status) query = query.eq('status', status);
    if (job_id) query = query.eq('job_id', job_id);

    const { data, error } = await query;
    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ applications: data || [] });
  });

  fastify.patch('/api/admin/applications/:id/status', adminOnly, async (request, reply) => {
    const parsed = applicationStatusSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid application status.' });
    }

    const supabase = getSupabaseAdmin();
    const { data: updated, error } = await supabase
      .from('applications')
      .update({
        status: parsed.data.status,
        admin_notes: parsed.data.admin_notes ?? undefined,
        updated_at: new Date().toISOString()
      })
      .eq('id', request.params.id)
      .select(`
        *,
        jobs ( id, title, role_name, location, target_country, employment_type, categories(category_name) )
      `)
      .single();

    if (error || !updated) return reply.code(400).send({ error: error?.message || 'Application not found.' });

    const statusLabel = updated.status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    await createAndDispatchNotification({
      userId: updated.user_id,
      type: 'application_status',
      title: `Application ${statusLabel}: ${updated.jobs?.title || 'Applied Position'}`,
      message: updated.admin_notes
        ? `Status changed to ${statusLabel}. Note: ${updated.admin_notes}`
        : `Your application status has been updated to ${statusLabel}.`,
      actionUrl: '/profile?tab=applications',
      metadata: { application_id: updated.id, status: updated.status },
      emailSender: () =>
        sendApplicationStatusEmail({
          to: updated.applicant_email,
          candidateName: updated.applicant_name,
          jobTitle: updated.jobs?.title || 'Applied Position',
          status: updated.status,
          adminNotes: updated.admin_notes
        })
    });

    await publishRealtimeEvent(`user:${updated.user_id}`, 'application:updated', {
      application_id: updated.id,
      status: updated.status,
      job_title: updated.jobs?.title
    });

    // When settled as HIRED, broadcast immediately to the Dashboard Right Pane (Execution Panel)
    if (updated.status === 'hired') {
      await publishRealtimeEvent('hiring:recent', 'hiring:new', {
        hiring: {
          id: updated.id,
          candidate_display: anonymizeCandidateName(updated.applicant_name),
          job_id: updated.jobs?.id || null,
          job_title: updated.jobs?.title || 'Role Placed',
          role_name: updated.jobs?.role_name || '',
          category_name: updated.jobs?.categories?.category_name || '',
          location: updated.jobs?.location || '',
          target_country: updated.jobs?.target_country || '',
          employment_type: updated.jobs?.employment_type || '',
          hired_at: updated.updated_at
        }
      });
    }

    return reply.send({ application: updated });
  });

  // Admin Signed Document Inspection URL (any private bucket)
  fastify.post('/api/admin/documents/sign', adminOnly, async (request, reply) => {
    const bucket = String(request.body?.bucket || '').trim();
    const storagePath = String(request.body?.storage_path || '').trim();
    const allowedBuckets = ['kyc-documents', 'qualification-documents', 'travel-documents'];

    if (!allowedBuckets.includes(bucket) || !storagePath) {
      return reply.code(400).send({ error: 'Valid document category and file reference are required.' });
    }

    const signedUrl = await createSignedStorageUrl(bucket, storagePath, 900);
    return reply.send({ signedUrl });
  });

  // 4. Interviews: Invite Candidate + Specify Required Documents + Day-of Acceptance/Completion
  fastify.get('/api/admin/interviews', adminOnly, async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('interviews')
      .select(`
        *,
        applications (
          id,
          applicant_name,
          applicant_email,
          applicant_phone,
          academic_qualification,
          uploaded_documents,
          status,
          jobs ( id, title, role_name, location, target_country )
        ),
        profiles!interviews_user_id_fkey ( id, full_name, email, phone_number, country, kyc_status, qualification_documents )
      `)
      .order('scheduled_date', { ascending: true });

    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ interviews: data || [] });
  });

  fastify.post('/api/admin/interviews', adminOnly, async (request, reply) => {
    const parsed = scheduleInterviewSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid interview schedule payload.' });
    }

    const input = parsed.data;
    const supabase = getSupabaseAdmin();

    const { data: application, error: appErr } = await supabase
      .from('applications')
      .select('id, user_id, applicant_name, applicant_email, jobs(title)')
      .eq('id', input.application_id)
      .single();

    if (appErr || !application) {
      return reply.code(404).send({ error: 'Application not found.' });
    }

    const { data: interview, error: insertErr } = await supabase
      .from('interviews')
      .insert({
        application_id: application.id,
        user_id: application.user_id,
        admin_id: request.user.id,
        scheduled_date: input.scheduled_date,
        location_or_link: input.location_or_link,
        interview_type: input.interview_type,
        required_documents_checklist: input.required_documents_checklist,
        notes: input.notes || null,
        status: 'scheduled'
      })
      .select('*')
      .single();

    if (insertErr) return reply.code(400).send({ error: insertErr.message });

    await supabase
      .from('applications')
      .update({ status: 'interview_scheduled', updated_at: new Date().toISOString() })
      .eq('id', application.id);

    await createAndDispatchNotification({
      userId: application.user_id,
      type: 'interview_invite',
      title: `Interview Invitation: ${application.jobs?.title || 'Applied Position'}`,
      message: `Scheduled for ${new Date(interview.scheduled_date).toLocaleString()} (${interview.interview_type}). Sign in to accept your slot.`,
      actionUrl: '/dashboard',
      metadata: { interview_id: interview.id, application_id: application.id },
      emailSender: () =>
        sendInterviewInviteEmail({
          to: application.applicant_email,
          candidateName: application.applicant_name,
          jobTitle: application.jobs?.title || 'Applied Position',
          scheduledDate: interview.scheduled_date,
          interviewType: interview.interview_type,
          locationOrLink: interview.location_or_link,
          requiredDocuments: interview.required_documents_checklist,
          notes: interview.notes
        })
    });

    await publishRealtimeEvent(`user:${application.user_id}`, 'interview:scheduled', {
      interview,
      job_title: application.jobs?.title
    });

    return reply.code(201).send({ interview });
  });

  fastify.patch('/api/admin/interviews/:id', adminOnly, async (request, reply) => {
    const parsed = updateInterviewSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid interview update.' });
    }

    const supabase = getSupabaseAdmin();
    const { data: updated, error } = await supabase
      .from('interviews')
      .update({
        ...parsed.data,
        updated_at: new Date().toISOString()
      })
      .eq('id', request.params.id)
      .select('*')
      .single();

    if (error || !updated) return reply.code(400).send({ error: error?.message || 'Interview not found.' });

    await publishRealtimeEvent(`user:${updated.user_id}`, 'interview:updated', { interview: updated });
    return reply.send({ interview: updated });
  });

  // 5. Users & KYC Verification Management
  fastify.get('/api/admin/users', adminOnly, async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ users: data || [] });
  });

  fastify.patch('/api/admin/users/:id/role', adminOnly, async (request, reply) => {
    const parsed = userRoleSchema.safeParse(request.body || {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid role.' });

    if (request.params.id === request.user.id && parsed.data.role !== 'admin') {
      return reply.code(400).send({ error: 'You cannot remove your own administrator privileges.' });
    }

    const supabase = getSupabaseAdmin();
    if (parsed.data.role !== 'admin') {
      const { data: targetUser } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', request.params.id)
        .maybeSingle();

      if (targetUser?.role === 'admin') {
        const { count: adminCount } = await supabase
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'admin');
        if ((adminCount || 0) <= 1) {
          return reply.code(400).send({ error: 'Cannot remove the last remaining administrator account.' });
        }
      }
    }

    const { data, error } = await supabase
      .from('profiles')
      .update({ role: parsed.data.role, updated_at: new Date().toISOString() })
      .eq('id', request.params.id)
      .select('*')
      .single();

    if (error) return reply.code(400).send({ error: error.message });
    await syncUserSessions(data.id, { role: data.role });
    return reply.send({ user: data });
  });

  fastify.patch('/api/admin/users/:id/kyc', adminOnly, async (request, reply) => {
    const parsed = kycReviewSchema.safeParse(request.body || {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid KYC status.' });

    const nowIso = new Date().toISOString();
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('profiles')
      .update({
        kyc_status: parsed.data.kyc_status,
        kyc_rejection_reason: parsed.data.kyc_status === 'rejected'
          ? (parsed.data.kyc_rejection_reason || 'Submitted KYC documents require clearer verification.')
          : null,
        kyc_verified_at: parsed.data.kyc_status === 'verified' ? nowIso : null,
        kyc_verified_by: parsed.data.kyc_status === 'verified' ? request.user.id : null,
        updated_at: nowIso
      })
      .eq('id', request.params.id)
      .select('*')
      .single();

    if (error || !data) return reply.code(400).send({ error: error?.message || 'User not found.' });

    await syncUserSessions(data.id, { kyc_status: data.kyc_status });

    await createAndDispatchNotification({
      userId: data.id,
      type: 'kyc_status',
      title: `KYC Verification ${data.kyc_status.toUpperCase()}`,
      message: data.kyc_rejection_reason
        ? `Your KYC status is now ${data.kyc_status.toUpperCase()}. ${data.kyc_rejection_reason}`
        : `Your HireMeToday profile KYC status has been updated to ${data.kyc_status.toUpperCase()}.`,
      actionUrl: '/profile?tab=summary',
      metadata: { kyc_status: data.kyc_status },
      emailSender: () =>
        sendKycStatusEmail({
          to: data.email,
          fullName: data.full_name,
          status: data.kyc_status,
          rejectionReason: data.kyc_rejection_reason
        })
    });

    await publishRealtimeEvent(`user:${data.id}`, 'kyc:updated', {
      kyc_status: data.kyc_status,
      kyc_rejection_reason: data.kyc_rejection_reason
    });

    return reply.send({ user: data });
  });

  // 6. Expert Hiring Requests Management
  fastify.get('/api/admin/hiring-requests', adminOnly, async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('expert_hiring_requests')
      .select('*, categories(category_name)')
      .order('created_at', { ascending: false });

    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ requests: data || [] });
  });

  fastify.patch('/api/admin/hiring-requests/:id', adminOnly, async (request, reply) => {
    const parsed = expertStatusSchema.safeParse(request.body || {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid status update.' });

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('expert_hiring_requests')
      .update({
        status: parsed.data.status,
        admin_notes: parsed.data.admin_notes ?? undefined,
        updated_at: new Date().toISOString()
      })
      .eq('id', request.params.id)
      .select('*, categories(category_name)')
      .single();

    if (error) return reply.code(400).send({ error: error.message });
    return reply.send({ request: data });
  });

  // 7. Passport & Visa Support Hub + Real-Time Compliance Rules Management
  fastify.get('/api/admin/travel-rules', adminOnly, async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('travel_destinations_rules')
      .select('*')
      .order('country_name', { ascending: true });

    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ rules: data || [] });
  });

  fastify.post('/api/admin/travel-rules', adminOnly, async (request, reply) => {
    const parsed = travelRuleSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Invalid destination passport rule payload.'
      });
    }

    const input = parsed.data;
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('travel_destinations_rules')
      .upsert(
        {
          country_code: input.country_code,
          country_name: input.country_name,
          min_passport_validity_months: input.min_passport_validity_months,
          blank_passport_pages_needed: input.blank_passport_pages_needed,
          yellow_fever_required: input.yellow_fever_required,
          police_clearance_required: input.police_clearance_required,
          medical_exam_required: input.medical_exam_required,
          medical_authority: input.medical_authority || null,
          attestation_required: input.attestation_required,
          visa_types_available: input.visa_types_available,
          required_documents: input.required_documents,
          processing_time_estimate: input.processing_time_estimate,
          notes: input.notes || null
        },
        { onConflict: 'country_code' }
      )
      .select('*')
      .single();

    if (error) return reply.code(400).send({ error: error.message });

    await publishRealtimeEvent('jobs:updates', 'travel_rules:updated', {
      country_code: data.country_code,
      rule: data
    });

    return reply.code(201).send({ rule: data });
  });

  fastify.put('/api/admin/travel-rules/:countryCode', adminOnly, async (request, reply) => {
    const parsed = travelRuleSchema.partial().safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Invalid destination rule update.'
      });
    }

    const countryCode = String(request.params.countryCode || '').trim().toUpperCase();
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('travel_destinations_rules')
      .update(parsed.data)
      .eq('country_code', countryCode)
      .select('*')
      .single();

    if (error) return reply.code(400).send({ error: error.message });

    await publishRealtimeEvent('jobs:updates', 'travel_rules:updated', {
      country_code: data.country_code,
      rule: data
    });

    return reply.send({ rule: data });
  });

  fastify.delete('/api/admin/travel-rules/:countryCode', adminOnly, async (request, reply) => {
    const countryCode = String(request.params.countryCode || '').trim().toUpperCase();
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('travel_destinations_rules')
      .delete()
      .eq('country_code', countryCode);

    if (error) return reply.code(400).send({ error: error.message });

    await publishRealtimeEvent('jobs:updates', 'travel_rules:updated', {
      country_code: countryCode,
      deleted: true
    });

    return reply.send({ deleted: true, country_code: countryCode });
  });

  fastify.get('/api/admin/travel-services', adminOnly, async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('travel_services')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ services: data || [] });
  });

  fastify.patch('/api/admin/travel-services/:id', adminOnly, async (request, reply) => {
    const parsed = travelUpdateSchema.safeParse(request.body || {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid travel service update.' });

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('travel_services')
      .update({
        ...parsed.data,
        updated_at: new Date().toISOString()
      })
      .eq('id', request.params.id)
      .select('*')
      .single();

    if (error) return reply.code(400).send({ error: error.message });

    if (data?.user_id) {
      const serviceLabel = data.service_type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      const statusLabel = data.service_status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      await createAndDispatchNotification({
        userId: data.user_id,
        type: 'travel_service',
        title: `Travel Request ${statusLabel}: ${serviceLabel}`,
        message: data.admin_notes
          ? `Your ${serviceLabel} case is now ${statusLabel}. Note: ${data.admin_notes}`
          : `Your ${serviceLabel} case status has been updated to ${statusLabel}.`,
        actionUrl: '/travel-services',
        metadata: { travel_service_id: data.id, service_status: data.service_status },
        emailSender: () =>
          sendTravelServiceStatusEmail({
            to: data.email,
            applicantName: data.applicant_name,
            serviceType: data.service_type,
            destinationCountry: data.destination_country,
            serviceStatus: data.service_status,
            adminNotes: data.admin_notes
          })
      });
      await publishRealtimeEvent(`user:${data.user_id}`, 'travel:updated', { service: data });
    }
    return reply.send({ service: data });
  });

  // 8. Landing Page Dynamic Content Management (Partners & Testimonials — Zero Mock Data)
  fastify.get('/api/admin/partners', adminOnly, async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('partners')
      .select('*')
      .order('display_order', { ascending: true });
    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ partners: data || [] });
  });

  fastify.post('/api/admin/partners', adminOnly, async (request, reply) => {
    let fields = {};
    let logoFile = null;

    if (request.isMultipart()) {
      for await (const part of request.parts()) {
        if (part.type === 'file') {
          const buffer = await part.toBuffer();
          if (buffer.length > 0) {
            logoFile = { filename: part.filename, mimetype: part.mimetype, buffer };
          }
        } else {
          fields[part.fieldname] = part.value;
        }
      }
    } else {
      fields = request.body || {};
    }

    const name = String(fields.name || '').trim();
    if (!name) return reply.code(400).send({ error: 'Partner name is required.' });

    let websiteUrl = fields.website_url ? String(fields.website_url).trim() : null;
    if (websiteUrl) {
      try {
        const parsedUrl = new URL(websiteUrl);
        if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
          return reply.code(400).send({ error: 'Partner website URL must begin with http:// or https://.' });
        }
        websiteUrl = parsedUrl.toString();
      } catch {
        return reply.code(400).send({ error: 'Please provide a valid partner website URL.' });
      }
    }

    let logoUrl = fields.logo_url ? String(fields.logo_url).trim() : null;
    if (logoFile) {
      const uploaded = await uploadDocumentToStorage({
        bucket: 'public-media',
        ownerFolder: 'partners',
        filename: logoFile.filename,
        buffer: logoFile.buffer,
        contentType: logoFile.mimetype
      });
      logoUrl = uploaded.public_url;
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('partners')
      .insert({
        name,
        sector: fields.sector ? String(fields.sector).trim() : null,
        website_url: websiteUrl,
        logo_url: logoUrl,
        display_order: Number(fields.display_order || 0),
        is_active: true
      })
      .select('*')
      .single();

    if (error) return reply.code(400).send({ error: error.message });
    return reply.code(201).send({ partner: data });
  });

  fastify.delete('/api/admin/partners/:id', adminOnly, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('partners').delete().eq('id', request.params.id);
    if (error) return reply.code(400).send({ error: error.message });
    return reply.send({ deleted: true });
  });

  fastify.get('/api/admin/testimonials', adminOnly, async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('testimonials')
      .select('*')
      .order('display_order', { ascending: true });
    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ testimonials: data || [] });
  });

  fastify.post('/api/admin/testimonials', adminOnly, async (request, reply) => {
    const parsed = testimonialSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid testimonial.' });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('testimonials')
      .insert(parsed.data)
      .select('*')
      .single();

    if (error) return reply.code(400).send({ error: error.message });
    return reply.code(201).send({ testimonial: data });
  });

  fastify.delete('/api/admin/testimonials/:id', adminOnly, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('testimonials').delete().eq('id', request.params.id);
    if (error) return reply.code(400).send({ error: error.message });
    return reply.send({ deleted: true });
  });

  // 9. Dynamic FAQ Management
  fastify.get('/api/admin/faqs', adminOnly, async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('faqs')
      .select('*')
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) return reply.send({ faqs: [] });
    return reply.send({ faqs: data || [] });
  });

  fastify.post('/api/admin/faqs', adminOnly, async (request, reply) => {
    const parsed = faqSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid FAQ entry.' });
    }

    const baseSlug = parsed.data.question
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    const slug = `${baseSlug || 'faq'}-${Date.now().toString(36)}`;

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('faqs')
      .insert({ ...parsed.data, slug })
      .select('*')
      .single();

    if (error) return reply.code(400).send({ error: error.message });
    return reply.code(201).send({ faq: data });
  });

  fastify.put('/api/admin/faqs/:id', adminOnly, async (request, reply) => {
    const parsed = faqSchema.partial().safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid FAQ update.' });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('faqs')
      .update({ ...parsed.data, updated_at: new Date().toISOString() })
      .eq('id', request.params.id)
      .select('*')
      .single();

    if (error) return reply.code(400).send({ error: error.message });
    return reply.send({ faq: data });
  });

  fastify.delete('/api/admin/faqs/:id', adminOnly, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('faqs').delete().eq('id', request.params.id);
    if (error) return reply.code(400).send({ error: error.message });
    return reply.send({ deleted: true });
  });
}
