import { z } from 'zod';
import {
  getSupabaseAdmin,
  uploadDocumentToStorage,
  createSignedStorageUrl
} from '../config/supabase.js';
import { requireAuth, requireRole, updateSessionData } from '../middleware/auth.js';
import { publishRealtimeEvent } from '../realtime/uwsServer.js';

const updateProfileSchema = z.object({
  full_name: z.string().trim().min(2).max(120).optional(),
  phone_number: z.string().trim().min(6).max(30).optional().nullable(),
  country: z.string().trim().min(2).max(80).optional().nullable(),
  bio: z.string().trim().max(1500).optional().nullable(),
  academic_level: z.string().trim().optional().nullable(),
  experience_years: z.coerce.number().int().min(0).max(60).optional(),
  skills: z.array(z.string().trim().min(1)).max(40).optional(),
  certifications: z.array(z.string().trim().min(1)).max(30).optional(),
  passport_number: z.string().trim().max(40).optional().nullable(),
  passport_validity: z.string().trim().optional().nullable()
});

const updatePreferencesSchema = z.object({
  target_region: z.string().trim().min(2).max(100).default('Global / Any Country'),
  preferred_city: z.string().trim().max(100).optional().nullable(),
  preferred_category_ids: z.array(z.string().trim()).max(15).default([]),
  preferred_roles: z.array(z.string().trim()).max(20).default([])
});

const signDocSchema = z.object({
  bucket: z.enum(['kyc-documents', 'qualification-documents', 'travel-documents']),
  storage_path: z.string().trim().min(3)
});

export async function profileRoutes(fastify) {
  fastify.get('/api/profile', { preHandler: [requireAuth] }, async (request, reply) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', request.user.id)
      .single();

    if (error || !data) {
      return reply.code(404).send({ error: 'Profile not found.' });
    }
    return reply.send({ profile: data });
  });

  fastify.put('/api/profile', { preHandler: [requireAuth] }, async (request, reply) => {
    const parsed = updateProfileSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
    }

    const payload = {
      ...parsed.data,
      passport_validity: parsed.data.passport_validity || null,
      updated_at: new Date().toISOString()
    };

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', request.user.id)
      .select('*')
      .single();

    if (error) {
      return reply.code(400).send({ error: error.message });
    }

    if (data.full_name && request.user.sessionId) {
      await updateSessionData(request.user.sessionId, { full_name: data.full_name });
    }

    return reply.send({ profile: data });
  });

  fastify.put('/api/profile/preferences', { preHandler: [requireRole('applicant')] }, async (request, reply) => {
    const parsed = updatePreferencesSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid preference settings.' });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('profiles')
      .update({
        target_region: parsed.data.target_region,
        preferred_city: parsed.data.preferred_city || null,
        preferred_category_ids: parsed.data.preferred_category_ids,
        preferred_roles: parsed.data.preferred_roles,
        updated_at: new Date().toISOString()
      })
      .eq('id', request.user.id)
      .select('*')
      .single();

    if (error) {
      return reply.code(400).send({ error: error.message });
    }

    return reply.send({ profile: data });
  });

  fastify.post('/api/profile/documents/qualification', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!request.isMultipart()) {
      return reply.code(400).send({ error: 'Please attach a qualification document file to upload.' });
    }

    let docLabel = '';
    let docType = 'certificate';
    const files = [];

    for await (const part of request.parts()) {
      if (part.type === 'file') {
        const buffer = await part.toBuffer();
        if (buffer.length > 0) {
          files.push({ filename: part.filename, mimetype: part.mimetype, buffer });
        }
      } else if (part.fieldname === 'doc_label') {
        docLabel = String(part.value || '').trim();
      } else if (part.fieldname === 'doc_type') {
        docType = String(part.value || 'certificate').trim();
      }
    }

    if (files.length === 0) {
      return reply.code(400).send({ error: 'Please select at least one qualification document to upload.' });
    }

    const supabase = getSupabaseAdmin();
    const { data: currentProfile, error: fetchErr } = await supabase
      .from('profiles')
      .select('qualification_documents, cv_url')
      .eq('id', request.user.id)
      .single();

    if (fetchErr) {
      return reply.code(404).send({ error: 'Profile not found.' });
    }

    const existingDocs = Array.isArray(currentProfile.qualification_documents)
      ? currentProfile.qualification_documents
      : [];

    let updatedCvUrl = currentProfile.cv_url;
    const newlyAdded = [];

    for (const file of files) {
      const uploaded = await uploadDocumentToStorage({
        bucket: 'qualification-documents',
        ownerFolder: request.user.id,
        filename: file.filename,
        buffer: file.buffer,
        contentType: file.mimetype
      });

      const entry = {
        doc_name: docLabel || file.filename,
        doc_type: docType,
        bucket: uploaded.bucket,
        storage_path: uploaded.storage_path,
        content_type: uploaded.content_type,
        uploaded_at: uploaded.uploaded_at
      };
      newlyAdded.push(entry);
      if (docType === 'cv') {
        updatedCvUrl = uploaded.storage_path;
      }
    }

    const { data: updatedProfile, error: updateErr } = await supabase
      .from('profiles')
      .update({
        qualification_documents: [...existingDocs, ...newlyAdded],
        cv_url: updatedCvUrl,
        updated_at: new Date().toISOString()
      })
      .eq('id', request.user.id)
      .select('*')
      .single();

    if (updateErr) {
      return reply.code(500).send({ error: updateErr.message });
    }

    return reply.code(201).send({ profile: updatedProfile, uploaded: newlyAdded });
  });

  fastify.delete('/api/profile/documents/qualification', { preHandler: [requireAuth] }, async (request, reply) => {
    const storagePath = String(request.body?.storage_path || '').trim();
    if (!storagePath || !storagePath.startsWith(`${request.user.id}/`)) {
      return reply.code(400).send({ error: 'Invalid document path.' });
    }

    const supabase = getSupabaseAdmin();
    const { data: current } = await supabase
      .from('profiles')
      .select('qualification_documents, cv_url')
      .eq('id', request.user.id)
      .single();

    const filtered = (current?.qualification_documents || []).filter((d) => d.storage_path !== storagePath);
    await supabase.storage.from('qualification-documents').remove([storagePath]);

    const updatePayload = {
      qualification_documents: filtered,
      updated_at: new Date().toISOString()
    };
    if (current?.cv_url === storagePath) {
      const nextCv = filtered.find((d) => d.doc_type === 'cv');
      updatePayload.cv_url = nextCv?.storage_path || null;
    }

    const { data: updatedProfile, error } = await supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', request.user.id)
      .select('*')
      .single();

    if (error) {
      return reply.code(500).send({ error: error.message });
    }

    return reply.send({ profile: updatedProfile });
  });

  fastify.post('/api/profile/kyc', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!request.isMultipart()) {
      return reply.code(400).send({ error: 'Please attach KYC verification documents to upload.' });
    }

    let idNumber = '';
    let idType = 'National ID / Passport';
    const files = [];

    for await (const part of request.parts()) {
      if (part.type === 'file') {
        const buffer = await part.toBuffer();
        if (buffer.length > 0) {
          files.push({
            fieldname: part.fieldname,
            filename: part.filename,
            mimetype: part.mimetype,
            buffer
          });
        }
      } else if (part.fieldname === 'id_number') {
        idNumber = String(part.value || '').trim();
      } else if (part.fieldname === 'id_type') {
        idType = String(part.value || 'National ID / Passport').trim();
      }
    }

    if (files.length === 0) {
      return reply.code(400).send({ error: 'Please attach at least one KYC verification document.' });
    }

    const supabase = getSupabaseAdmin();
    const { data: current } = await supabase
      .from('profiles')
      .select('kyc_documents, full_name, email')
      .eq('id', request.user.id)
      .single();

    const existingKycDocs = Array.isArray(current?.kyc_documents) ? current.kyc_documents : [];
    const uploadedKycDocs = [];

    for (const file of files) {
      const uploaded = await uploadDocumentToStorage({
        bucket: 'kyc-documents',
        ownerFolder: request.user.id,
        filename: file.filename,
        buffer: file.buffer,
        contentType: file.mimetype
      });

      uploadedKycDocs.push({
        doc_name: `${idType} (${file.fieldname || file.filename})`,
        id_type: idType,
        id_number: idNumber || null,
        bucket: uploaded.bucket,
        storage_path: uploaded.storage_path,
        content_type: uploaded.content_type,
        uploaded_at: uploaded.uploaded_at
      });
    }

    const { data: updatedProfile, error } = await supabase
      .from('profiles')
      .update({
        kyc_status: 'pending',
        kyc_documents: [...existingKycDocs, ...uploadedKycDocs],
        kyc_rejection_reason: null,
        updated_at: new Date().toISOString()
      })
      .eq('id', request.user.id)
      .select('*')
      .single();

    if (error) {
      return reply.code(500).send({ error: error.message });
    }

    if (request.user.sessionId) {
      await updateSessionData(request.user.sessionId, { kyc_status: 'pending' });
    }

    await publishRealtimeEvent('admin:events', 'kyc:submitted', {
      user_id: request.user.id,
      full_name: updatedProfile.full_name,
      email: updatedProfile.email,
      kyc_status: 'pending'
    });

    return reply.code(201).send({ profile: updatedProfile });
  });

  fastify.post('/api/profile/documents/sign', { preHandler: [requireAuth] }, async (request, reply) => {
    const parsed = signDocSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid document signing request.' });
    }

    const { bucket, storage_path } = parsed.data;
    const isAdmin = request.user.role === 'admin';
    if (!isAdmin && !storage_path.startsWith(`${request.user.id}/`)) {
      return reply.code(403).send({ error: 'You do not have permission to view this document.' });
    }

    const signedUrl = await createSignedStorageUrl(bucket, storage_path, 900);
    return reply.send({ signedUrl });
  });
}
