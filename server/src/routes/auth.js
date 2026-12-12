import crypto from 'node:crypto';
import { z } from 'zod';
import {
  getSupabaseAdmin,
  createSupabaseAnonClient,
  uploadDocumentToStorage
} from '../config/supabase.js';
import { redis, isRedisReady, REDIS_KEYS } from '../config/redis.js';
import {
  createSession,
  destroySession,
  optionalAuth,
  rateLimit,
  revokeAllUserSessions,
  setSessionCookie
} from '../middleware/auth.js';
import { sendPasswordResetEmail, sendWelcomeEmail } from '../config/mailer.js';
import {
  createAndDispatchNotification,
  evaluateProfileCompleteness
} from '../services/notificationService.js';

const registerSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().email('Valid email address is required'),
  country: z.string().trim().min(2, 'Country is required').max(100),
  phone_number: z.string().trim().min(6, 'Phone number is required').max(30),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  account_type: z.enum(['applicant', 'employer']).optional().default('applicant'),
  academic_level: z.string().trim().max(120).optional().nullable(),
  target_region: z.string().trim().max(100).optional().nullable(),
  preferred_city: z.string().trim().max(100).optional().nullable()
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required')
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address')
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(8, 'Valid password reset code is required').max(128),
  new_password: z.string().min(8, 'New password must be at least 8 characters').max(128)
});

const PASSWORD_RESET_TTL_SECONDS = 60 * 30; // 30 minutes

async function parseRegisterRequest(request) {
  if (request.isMultipart()) {
    const fields = {};
    const uploadedFiles = [];

    for await (const part of request.parts()) {
      if (part.type === 'file') {
        const buffer = await part.toBuffer();
        if (buffer.length > 0) {
          uploadedFiles.push({
            fieldname: part.fieldname,
            filename: part.filename,
            mimetype: part.mimetype,
            buffer
          });
        }
      } else {
        fields[part.fieldname] = part.value;
      }
    }

    return { fields, uploadedFiles };
  }

  return { fields: request.body || {}, uploadedFiles: [] };
}

export async function authRoutes(fastify) {
  const registerLimit = rateLimit({
    bucket: 'auth_register',
    max: 10,
    windowSeconds: 900,
    message: 'Too many registration attempts. Please try again in 15 minutes.'
  });
  const loginLimit = rateLimit({
    bucket: 'auth_login',
    max: 15,
    windowSeconds: 900,
    message: 'Too many login attempts. Please wait a few minutes and try again.'
  });
  const forgotLimit = rateLimit({
    bucket: 'auth_forgot',
    max: 5,
    windowSeconds: 900,
    message: 'Too many password reset requests. Please check your email or try again in 15 minutes.'
  });
  const resetLimit = rateLimit({
    bucket: 'auth_reset',
    max: 10,
    windowSeconds: 900,
    message: 'Too many password reset attempts. Please try again shortly.'
  });

  fastify.post('/api/auth/register', { preHandler: [registerLimit] }, async (request, reply) => {
    const { fields, uploadedFiles } = await parseRegisterRequest(request);
    const parsed = registerSchema.safeParse(fields);

    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Invalid registration payload',
        issues: parsed.error.issues
      });
    }

    const input = parsed.data;
    const normalizedEmail = input.email.toLowerCase();
    // Strictly allow only non-privileged self-registration roles
    const assignedRole = input.account_type === 'employer' ? 'employer' : 'applicant';
    const validAcademicLevel = input.academic_level ? input.academic_level.trim() : null;
    const validRegion = input.target_region ? input.target_region.trim() : 'Global / Any Country';

    const supabaseAdmin = getSupabaseAdmin();
    const supabaseAnon = createSupabaseAnonClient();

    // Create settled Supabase Auth account
    const { data: createdData, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: normalizedEmail,
      password: input.password,
      email_confirm: true,
      user_metadata: {
        full_name: input.full_name,
        phone_number: input.phone_number,
        country: input.country,
        academic_level: validAcademicLevel,
        role: assignedRole
      }
    });

    if (createErr || !createdData?.user) {
      const statusCode = createErr?.message?.toLowerCase().includes('already') ? 409 : 400;
      return reply.code(statusCode).send({ error: createErr?.message || 'Unable to register account.' });
    }

    const userId = createdData.user.id;
    const qualificationDocuments = [];
    let profile = null;

    try {
      // Upload any optional qualification documents provided during registration
      for (const file of uploadedFiles) {
        const uploaded = await uploadDocumentToStorage({
          bucket: 'qualification-documents',
          ownerFolder: userId,
          filename: file.filename,
          buffer: file.buffer,
          contentType: file.mimetype
        });
        qualificationDocuments.push({
          doc_name: file.filename,
          bucket: uploaded.bucket,
          storage_path: uploaded.storage_path,
          content_type: uploaded.content_type,
          uploaded_at: uploaded.uploaded_at
        });
      }

      // Upsert full settled profile record
      const { data: upsertedProfile, error: profileErr } = await supabaseAdmin
        .from('profiles')
        .upsert(
          {
            id: userId,
            email: normalizedEmail,
            full_name: input.full_name,
            phone_number: input.phone_number,
            country: input.country,
            academic_level: validAcademicLevel,
            target_region: validRegion,
            preferred_city: input.preferred_city || null,
            qualification_documents: qualificationDocuments,
            role: assignedRole,
            updated_at: new Date().toISOString()
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();

      if (profileErr || !upsertedProfile) {
        const err = new Error(profileErr?.message || 'Unable to complete profile setup.');
        err.statusCode = 500;
        throw err;
      }

      profile = upsertedProfile;
    } catch (setupErr) {
      // Roll back orphan auth user and any uploaded qualification files so user can retry cleanly
      if (qualificationDocuments.length > 0) {
        const paths = qualificationDocuments.map((d) => d.storage_path).filter(Boolean);
        if (paths.length > 0) {
          await supabaseAdmin.storage.from('qualification-documents').remove(paths).catch(() => {});
        }
      }
      await supabaseAdmin.auth.admin.deleteUser(userId).catch(() => {});
      const status = setupErr.statusCode && setupErr.statusCode < 500 ? setupErr.statusCode : 500;
      return reply.code(status).send({
        error: status < 500 ? setupErr.message : `Account profile setup failed: ${setupErr.message}`
      });
    }

    // Obtain Supabase session tokens and establish Redis cookie session
    const { data: signInData } = await supabaseAnon.auth.signInWithPassword({
      email: normalizedEmail,
      password: input.password
    });

    const { sid } = await createSession({
      user: createdData.user,
      profile,
      accessToken: signInData?.session?.access_token,
      refreshToken: signInData?.session?.refresh_token
    });

    setSessionCookie(reply, sid);

    // Send welcome email & initial guidance non-blockingly
    if (assignedRole === 'applicant') {
      const completeness = evaluateProfileCompleteness(profile);
      createAndDispatchNotification({
        userId: profile.id,
        type: 'profile_setup',
        title: completeness.isComplete
          ? 'Welcome to HireMeToday!'
          : `Welcome! Complete Your Profile Setup (${completeness.percent}% Done)`,
        message: completeness.isComplete
          ? 'Your HireMeToday profile is active. Browse live matched vacancies on your dashboard.'
          : 'Select your preferred job categories, add skills, and complete KYC verification to unlock instant job alerts.',
        actionUrl: '/profile?tab=preferences',
        metadata: {
          completion_percent: completeness.percent,
          missing_keys: completeness.missingItems.map((i) => i.key)
        },
        emailSender: () =>
          sendWelcomeEmail({
            to: profile.email,
            fullName: profile.full_name,
            missingProfileItems: completeness.missingItems
          })
      }).catch((err) => console.error('[Notifications] Welcome notification failed:', err.message));
    } else {
      createAndDispatchNotification({
        userId: profile.id,
        type: 'system',
        title: 'Welcome to HireMeToday Employer Portal!',
        message: 'Your employer account is active. Submit staffing requirements through Find an Expert anytime.',
        actionUrl: '/hiring',
        metadata: { role: 'employer' },
        emailSender: () =>
          sendWelcomeEmail({
            to: profile.email,
            fullName: profile.full_name,
            missingProfileItems: []
          })
      }).catch((err) => console.error('[Notifications] Employer welcome notification failed:', err.message));
    }

    return reply.code(201).send({
      authenticated: true,
      user: profile
    });
  });

  fastify.post('/api/auth/login', { preHandler: [loginLimit] }, async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
    }

    const email = parsed.data.email.toLowerCase();
    const supabaseAnon = createSupabaseAnonClient();
    const supabaseAdmin = getSupabaseAdmin();

    const { data: authData, error: authErr } = await supabaseAnon.auth.signInWithPassword({
      email,
      password: parsed.data.password
    });

    if (authErr || !authData?.user) {
      return reply.code(401).send({ error: authErr?.message || 'Invalid email or password.' });
    }

    const { data: profile, error: profileErr } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', authData.user.id)
      .single();

    if (profileErr || !profile) {
      return reply.code(404).send({ error: 'Account profile could not be found.' });
    }

    const { sid } = await createSession({
      user: authData.user,
      profile,
      accessToken: authData.session?.access_token,
      refreshToken: authData.session?.refresh_token
    });

    setSessionCookie(reply, sid);

    return reply.send({
      authenticated: true,
      user: profile
    });
  });

  fastify.post('/api/auth/logout', async (request, reply) => {
    await destroySession(request, reply);
    return reply.send({ authenticated: false, message: 'Signed out successfully.' });
  });

  fastify.post('/api/auth/forgot-password', { preHandler: [forgotLimit] }, async (request, reply) => {
    const parsed = forgotPasswordSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Valid email is required.' });
    }

    if (!isRedisReady()) {
      return reply.code(503).send({ error: 'Password reset service is temporarily unavailable. Please try again shortly.' });
    }

    const email = parsed.data.email.toLowerCase();
    const genericReply = {
      sent: true,
      message: 'If an account matches that email address, we have sent password reset instructions and a reset code.'
    };

    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, email')
        .eq('email', email)
        .maybeSingle();

      if (!profile) {
        return reply.send(genericReply);
      }

      const resetToken = crypto.randomBytes(16).toString('hex');
      await redis.set(
        REDIS_KEYS.passwordResetToken(resetToken),
        JSON.stringify({ userId: profile.id, email: profile.email }),
        'EX',
        PASSWORD_RESET_TTL_SECONDS
      );

      await sendPasswordResetEmail({
        to: profile.email,
        fullName: profile.full_name,
        resetToken,
        expiresMinutes: 30
      });
    } catch (err) {
      request.log.error(err);
    }

    return reply.send(genericReply);
  });

  fastify.post('/api/auth/reset-password', { preHandler: [resetLimit] }, async (request, reply) => {
    const parsed = resetPasswordSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid password reset request.' });
    }

    if (!isRedisReady()) {
      return reply.code(503).send({ error: 'Password reset service is temporarily unavailable. Please try again shortly.' });
    }

    const token = parsed.data.token.trim();
    const key = REDIS_KEYS.passwordResetToken(token);
    const raw = await redis.get(key);
    if (!raw) {
      return reply.code(400).send({ error: 'This password reset code is invalid or has expired. Please request a new one.' });
    }

    let payload = null;
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = null;
    }

    if (!payload?.userId) {
      await redis.del(key);
      return reply.code(400).send({ error: 'This password reset code is invalid or has expired.' });
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(payload.userId, {
      password: parsed.data.new_password
    });

    if (updateErr) {
      return reply.code(400).send({ error: updateErr.message || 'Unable to update password.' });
    }

    await redis.del(key);
    await revokeAllUserSessions(payload.userId);

    return reply.send({
      reset: true,
      message: 'Your password has been reset successfully. You can now log in with your new password.'
    });
  });

  fastify.get('/api/auth/me', { preHandler: [optionalAuth] }, async (request, reply) => {
    if (!request.user) {
      return reply.send({ authenticated: false, user: null });
    }

    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { data: profile, error } = await supabaseAdmin
        .from('profiles')
        .select('*')
        .eq('id', request.user.id)
        .single();

      if (error || !profile) {
        return reply.send({ authenticated: false, user: null });
      }

      return reply.send({ authenticated: true, user: profile });
    } catch (err) {
      return reply.code(err.statusCode || 503).send({
        authenticated: false,
        user: null,
        error: err.message
      });
    }
  });
}
