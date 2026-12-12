import { z } from 'zod';
import { getSupabaseAdmin, uploadDocumentToStorage } from '../config/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import { publishRealtimeEvent } from '../realtime/uwsServer.js';
import { sendTravelServiceSubmittedEmail } from '../config/mailer.js';
import { createAndDispatchNotification } from '../services/notificationService.js';

const verifyPassportSchema = z.object({
  passport_number: z.string().trim().min(5, 'Enter a valid passport number').max(30),
  issuing_country: z.string().trim().min(2).max(80).default('United States'),
  expiry_date: z.string().trim().min(8, 'Passport expiry date is required'),
  blank_pages: z.coerce.number().int().min(0).max(100).default(4),
  destination_country_code: z.string().trim().min(2).max(10).default('USA'),
  destination_country_name: z.string().trim().max(120).optional().nullable(),
  intended_travel_date: z.string().trim().optional().nullable()
});

const travelServiceSchema = z.object({
  service_type: z.enum([
    'verify_passport',
    'help_get_passport',
    'acquire_visa',
    'travel_documents',
    'document_attestation'
  ]),
  applicant_name: z.string().trim().min(2).max(120).optional(),
  phone_number: z.string().trim().min(6).max(30).optional(),
  email: z.string().trim().email().optional(),
  passport_number: z.string().trim().max(50).optional().nullable(),
  passport_type: z.string().trim().max(100).optional(),
  destination_country: z.string().trim().max(80).optional().nullable(),
  travel_purpose: z.string().trim().max(80).optional().nullable(),
  intended_travel_date: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  details: z.union([z.record(z.any()), z.string()]).optional()
});

async function parseTravelRequest(request) {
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
    return { fields, files };
  }
  return { fields: request.body || {}, files: [] };
}

export async function travelRoutes(fastify) {
  fastify.get('/api/travel/rules', async (_request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('travel_destinations_rules')
      .select('*')
      .order('country_name', { ascending: true });

    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ rules: data || [] });
  });

  // Live Instant Passport Compliance & Validity Verification against destination rules
  fastify.post('/api/travel/verify-passport', async (request, reply) => {
    const parsed = verifyPassportSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Invalid passport verification details.'
      });
    }

    const input = parsed.data;
    const normalizedPassport = input.passport_number.toUpperCase().replace(/\s+/g, '');
    const formatValid = /^[A-Z0-9-]{6,15}$/.test(normalizedPassport);

    const expiryDate = new Date(input.expiry_date);
    if (Number.isNaN(expiryDate.getTime())) {
      return reply.code(400).send({ error: 'Please provide a valid passport expiry date.' });
    }

    const referenceDate = input.intended_travel_date && !Number.isNaN(new Date(input.intended_travel_date).getTime())
      ? new Date(input.intended_travel_date)
      : new Date();

    const diffMs = expiryDate.getTime() - referenceDate.getTime();
    const monthsRemaining = Number((diffMs / (1000 * 60 * 60 * 24 * 30.4375)).toFixed(1));

    const supabase = getSupabaseAdmin();
    const rawCode = input.destination_country_code.toUpperCase();
    const candidateCodes = [rawCode];
    if (rawCode === 'ARE') candidateCodes.push('UAE');
    if (rawCode === 'UAE') candidateCodes.push('ARE');
    if (rawCode === 'GBR') candidateCodes.push('UK');

    let { data: matchedRules } = await supabase
      .from('travel_destinations_rules')
      .select('*')
      .in('country_code', candidateCodes);

    let rule = null;
    if (Array.isArray(matchedRules) && matchedRules.length > 0) {
      rule = matchedRules.find((r) => String(r.country_code).toUpperCase() === rawCode) || matchedRules[0];
    }
    if (!rule && input.destination_country_name) {
      const { data: byName } = await supabase
        .from('travel_destinations_rules')
        .select('*')
        .ilike('country_name', input.destination_country_name.trim())
        .maybeSingle();
      rule = byName || null;
    }

    const minMonths = rule?.min_passport_validity_months ?? 6;
    const minPages = rule?.blank_passport_pages_needed ?? 2;

    const checks = [
      {
        key: 'format',
        label: 'Passport Number Format',
        passed: formatValid,
        detail: formatValid
          ? `${normalizedPassport} matches standard alphanumeric ICAO format.`
          : 'Passport number must be 6–15 alphanumeric characters without special symbols.'
      },
      {
        key: 'validity',
        label: `Minimum Validity (${minMonths} Months)`,
        passed: monthsRemaining >= minMonths,
        detail:
          monthsRemaining <= 0
            ? 'Passport is expired or expires before your reference travel date. Renewal is required.'
            : `${monthsRemaining} months remaining from reference date (minimum ${minMonths} months required).`
      },
      {
        key: 'blank_pages',
        label: `Blank Visa Pages (${minPages}+ Required)`,
        passed: input.blank_pages >= minPages,
        detail:
          input.blank_pages >= minPages
            ? `${input.blank_pages} blank page(s) available.`
            : `Only ${input.blank_pages} blank page(s) reported; at least ${minPages} required.`
      }
    ];

    const compliant = checks.every((c) => c.passed);

    return reply.send({
      verification: {
        passport_number: normalizedPassport,
        issuing_country: input.issuing_country,
        expiry_date: input.expiry_date,
        months_remaining: monthsRemaining,
        blank_pages: input.blank_pages,
        destination_country: rule?.country_name || input.destination_country_name || rawCode,
        destination_country_code: rule?.country_code || rawCode,
        rule_source: rule ? 'admin_verified' : 'international_standard',
        compliant,
        status: compliant ? 'eligible' : 'action_required',
        checks,
        destination_requirements: rule
          ? {
              yellow_fever_required: rule.yellow_fever_required,
              police_clearance_required: rule.police_clearance_required,
              medical_exam_required: rule.medical_exam_required,
              medical_authority: rule.medical_authority,
              attestation_required: rule.attestation_required,
              processing_time_estimate: rule.processing_time_estimate,
              required_documents: rule.required_documents || [],
              notes: rule.notes
            }
          : {
              yellow_fever_required: false,
              police_clearance_required: true,
              medical_exam_required: false,
              medical_authority: 'Accredited Panel Clinic (where required)',
              attestation_required: false,
              processing_time_estimate: '2 - 6 Weeks (varies by nationality)',
              required_documents: [
                'Valid passport with at least 6 months validity beyond intended stay',
                'At least 2 blank visa pages',
                'Confirmed destination entry visa or work permit',
                'National Police Clearance / background check (where applicable)'
              ],
              notes: 'Evaluated against standard ICAO international travel requirements.'
            },
        checked_at: new Date().toISOString()
      }
    });
  });

  fastify.get('/api/travel/services/mine', { preHandler: [requireAuth] }, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const safeEmail = String(request.user.email || '').toLowerCase().replace(/"/g, '\\"');
    const { data, error } = await supabase
      .from('travel_services')
      .select('*')
      .or(`user_id.eq.${request.user.id},email.eq."${safeEmail}"`)
      .order('created_at', { ascending: false });

    if (error) return reply.code(500).send({ error: error.message });
    return reply.send({ services: data || [] });
  });

  fastify.post('/api/travel/services', { preHandler: [requireAuth] }, async (request, reply) => {
    const { fields, files } = await parseTravelRequest(request);
    const parsed = travelServiceSchema.safeParse(fields);

    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid travel service request.' });
    }

    const input = parsed.data;
    const supabase = getSupabaseAdmin();
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, email, phone_number, passport_number')
      .eq('id', request.user.id)
      .single();

    const supportingDocuments = [];
    for (const file of files) {
      const uploaded = await uploadDocumentToStorage({
        bucket: 'travel-documents',
        ownerFolder: request.user.id,
        filename: file.filename,
        buffer: file.buffer,
        contentType: file.mimetype
      });
      supportingDocuments.push({
        doc_name: file.filename,
        bucket: uploaded.bucket,
        storage_path: uploaded.storage_path,
        file_url: uploaded.storage_path
      });
    }

    let parsedDetails = {};
    if (typeof input.details === 'string' && input.details.trim()) {
      try {
        parsedDetails = JSON.parse(input.details);
      } catch {
        parsedDetails = {};
      }
    } else if (input.details && typeof input.details === 'object') {
      parsedDetails = input.details;
    }
    if (input.notes) {
      parsedDetails.applicant_notes = input.notes;
    }

    const { data, error } = await supabase
      .from('travel_services')
      .insert({
        user_id: request.user.id,
        service_type: input.service_type,
        applicant_name: input.applicant_name || profile?.full_name || request.user.full_name,
        phone_number: input.phone_number || profile?.phone_number || 'Not provided',
        email: (input.email || profile?.email || request.user.email).toLowerCase(),
        passport_number: input.passport_number || profile?.passport_number || null,
        passport_type: input.passport_type || 'Standard Ordinary Passport',
        destination_country: input.destination_country || null,
        travel_purpose: input.travel_purpose || 'Skilled Employment',
        intended_travel_date: input.intended_travel_date || null,
        details: parsedDetails,
        supporting_documents: supportingDocuments,
        service_status: 'submitted'
      })
      .select('*')
      .single();

    if (error) return reply.code(400).send({ error: error.message });

    const serviceLabel = data.service_type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    createAndDispatchNotification({
      userId: request.user.id,
      type: 'travel_service',
      title: `Travel Request Submitted: ${serviceLabel}`,
      message: `Your ${serviceLabel} request${data.destination_country ? ` for ${data.destination_country}` : ''} has been logged with the HireMeToday Travel Desk.`,
      actionUrl: '/travel-services',
      metadata: { travel_service_id: data.id, service_type: data.service_type },
      emailSender: () =>
        sendTravelServiceSubmittedEmail({
          to: data.email,
          applicantName: data.applicant_name,
          serviceType: data.service_type,
          destinationCountry: data.destination_country
        })
    }).catch((err) => console.error('[Notifications] Travel submission notification failed:', err.message));

    await publishRealtimeEvent('admin:events', 'travel_service:created', {
      id: data.id,
      service_type: data.service_type,
      applicant_name: data.applicant_name,
      destination_country: data.destination_country
    });

    return reply.code(201).send({ service: data });
  });
}
