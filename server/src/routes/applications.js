import { z } from 'zod';
import { getSupabaseAdmin, uploadDocumentToStorage } from '../config/supabase.js';
import { requireRole } from '../middleware/auth.js';
import { publishRealtimeEvent } from '../realtime/uwsServer.js';
import { sendApplicationSubmittedEmail } from '../config/mailer.js';
import {
  clearApplicationDraft,
  createAndDispatchNotification,
  getUserApplicationDrafts,
  saveApplicationDraft
} from '../services/notificationService.js';

const draftSchema = z.object({
  job_title: z.string().trim().max(160).optional(),
  job_location: z.string().trim().max(160).optional(),
  deadline: z.string().trim().optional().nullable(),
  academic_qualification: z.string().trim().max(200).optional(),
  qualifications_summary: z.string().trim().max(3000).optional(),
  attached_profile_doc_paths: z.array(z.string()).optional()
});

const applySchema = z.object({
  job_id: z.string().uuid('Valid job ID is required'),
  applicant_name: z.string().trim().min(2).max(120).optional(),
  applicant_email: z.string().trim().email().optional(),
  applicant_phone: z.string().trim().min(6).max(30).optional(),
  academic_qualification: z.string().trim().min(2, 'Education/academic qualification is required'),
  qualifications_summary: z.string().trim().min(10, 'Please summarize your relevant experience and qualifications').max(3000),
  attached_profile_doc_paths: z.array(z.string()).optional()
});

async function parseApplicationRequest(request) {
  if (request.isMultipart()) {
    const fields = {};
    const files = [];
    for await (const part of request.parts()) {
      if (part.type === 'file') {
        const buffer = await part.toBuffer();
        if (buffer.length > 0) {
          files.push({ filename: part.filename, mimetype: part.mimetype, buffer });
        }
      } else {
        fields[part.fieldname] = part.value;
      }
    }
    if (typeof fields.attached_profile_doc_paths === 'string') {
      try {
        fields.attached_profile_doc_paths = JSON.parse(fields.attached_profile_doc_paths);
      } catch {
        fields.attached_profile_doc_paths = [];
      }
    }
    return { fields, files };
  }

  return { fields: request.body || {}, files: [] };
}

export async function applicationsRoutes(fastify) {
  const applicantOnly = { preHandler: [requireRole('applicant')] };

  // Pending Application Drafts stored in Redis memory layer until settled in Supabase
  fastify.get('/api/applications/drafts', applicantOnly, async (request, reply) => {
    const drafts = await getUserApplicationDrafts(request.user.id);
    return reply.send({ drafts });
  });

  fastify.put('/api/applications/drafts/:jobId', applicantOnly, async (request, reply) => {
    const parsed = draftSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid application draft.' });
    }

    const draft = await saveApplicationDraft(request.user.id, request.params.jobId, parsed.data);
    return reply.send({ draft });
  });

  fastify.delete('/api/applications/drafts/:jobId', applicantOnly, async (request, reply) => {
    await clearApplicationDraft(request.user.id, request.params.jobId);
    return reply.send({ cleared: true, jobId: request.params.jobId });
  });

  fastify.get('/api/applications/mine', applicantOnly, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('applications')
      .select(`
        *,
        jobs (
          id,
          title,
          role_name,
          location,
          target_country,
          employment_type,
          salary_range,
          status,
          categories ( category_name )
        ),
        interviews (
          id,
          scheduled_date,
          location_or_link,
          interview_type,
          required_documents_checklist,
          user_accepted,
          user_accepted_at,
          status,
          notes
        )
      `)
      .eq('user_id', request.user.id)
      .order('created_at', { ascending: false });

    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ applications: data || [] });
  });

  fastify.post('/api/applications', applicantOnly, async (request, reply) => {
    const { fields, files } = await parseApplicationRequest(request);
    const parsed = applySchema.safeParse(fields);

    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid application data.' });
    }

    const input = parsed.data;
    const supabase = getSupabaseAdmin();

    const [{ data: job, error: jobErr }, { data: profile, error: profErr }] = await Promise.all([
      supabase.from('jobs').select('id, title, status').eq('id', input.job_id).single(),
      supabase.from('profiles').select('*').eq('id', request.user.id).single()
    ]);

    if (jobErr || !job) return reply.code(404).send({ error: 'Job vacancy not found.' });
    if (job.status !== 'active') return reply.code(400).send({ error: 'This vacancy is no longer accepting applications.' });
    if (profErr || !profile) return reply.code(404).send({ error: 'Applicant profile not found.' });

    // Prevent duplicate applications
    const { data: existing } = await supabase
      .from('applications')
      .select('id')
      .eq('job_id', job.id)
      .eq('user_id', request.user.id)
      .maybeSingle();

    if (existing) {
      return reply.code(409).send({ error: 'You have already applied for this vacancy.' });
    }

    // Include selected profile qualification documents + newly uploaded documents
    const uploadedDocuments = [];
    const hasExplicitSelection = Array.isArray(input.attached_profile_doc_paths);
    const selectedPaths = new Set(input.attached_profile_doc_paths || []);
    const profileDocs = Array.isArray(profile.qualification_documents) ? profile.qualification_documents : [];

    for (const doc of profileDocs) {
      if (!hasExplicitSelection || selectedPaths.has(doc.storage_path)) {
        uploadedDocuments.push({
          doc_name: doc.doc_name,
          bucket: doc.bucket || 'qualification-documents',
          storage_path: doc.storage_path,
          file_url: doc.storage_path
        });
      }
    }

    for (const file of files) {
      const uploaded = await uploadDocumentToStorage({
        bucket: 'qualification-documents',
        ownerFolder: request.user.id,
        filename: file.filename,
        buffer: file.buffer,
        contentType: file.mimetype
      });
      uploadedDocuments.push({
        doc_name: file.filename,
        bucket: uploaded.bucket,
        storage_path: uploaded.storage_path,
        file_url: uploaded.storage_path
      });
    }

    const { data: application, error: insertErr } = await supabase
      .from('applications')
      .insert({
        job_id: job.id,
        user_id: request.user.id,
        applicant_name: input.applicant_name || profile.full_name,
        applicant_email: input.applicant_email || profile.email,
        applicant_phone: input.applicant_phone || profile.phone_number || 'Not provided',
        academic_qualification: input.academic_qualification,
        qualifications_summary: input.qualifications_summary,
        uploaded_documents: uploadedDocuments,
        status: 'applied'
      })
      .select('*, jobs(id, title, role_name, location, target_country)')
      .single();

    if (insertErr) {
      return reply.code(500).send({ error: insertErr.message });
    }

    // Clear pre-settled Redis draft now that the application is settled in Supabase
    await clearApplicationDraft(request.user.id, job.id);

    // Notify candidate via in-app notification & SMTP confirmation
    createAndDispatchNotification({
      userId: request.user.id,
      type: 'application_status',
      title: `Application Submitted: ${job.title}`,
      message: `Your application for ${job.title} has been received and queued for administrator review.`,
      actionUrl: '/profile?tab=applications',
      metadata: { application_id: application.id, job_id: job.id, status: 'applied' },
      emailSender: () =>
        sendApplicationSubmittedEmail({
          to: application.applicant_email,
          candidateName: application.applicant_name,
          jobTitle: job.title,
          location: application.jobs?.location || ''
        })
    }).catch((err) => console.error('[Notifications] Application confirmation dispatch failed:', err.message));

    await publishRealtimeEvent('admin:events', 'application:created', {
      application_id: application.id,
      job_id: job.id,
      job_title: job.title,
      applicant_name: application.applicant_name
    });

    return reply.code(201).send({ application });
  });
}
