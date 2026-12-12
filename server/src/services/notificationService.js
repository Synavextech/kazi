import { env, isSupabaseConfigured } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { redis, isRedisReady, REDIS_KEYS } from '../config/redis.js';
import { publishRealtimeEvent } from '../realtime/uwsServer.js';
import {
  sendNewJobCategoryAlertEmail,
  sendPendingApplicationReminderEmail,
  sendProfileSetupReminderEmail
} from '../config/mailer.js';

const DRAFT_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
let reminderTimer = null;

export function evaluateProfileCompleteness(profile) {
  if (!profile) {
    return {
      isComplete: false,
      percent: 0,
      completedCount: 0,
      totalCount: 6,
      missingItems: []
    };
  }

  const checks = [
    {
      key: 'academic_level',
      label: 'Education / academic level',
      actionUrl: '/profile?tab=summary',
      passed: Boolean(profile.academic_level && String(profile.academic_level).trim())
    },
    {
      key: 'bio',
      label: 'Professional summary / bio',
      actionUrl: '/profile?tab=summary',
      passed: Boolean(profile.bio && String(profile.bio).trim().length >= 15)
    },
    {
      key: 'skills',
      label: 'Core skills',
      actionUrl: '/profile?tab=summary',
      passed: Array.isArray(profile.skills) && profile.skills.length > 0
    },
    {
      key: 'preferred_category_ids',
      label: 'Preferred job categories (enables instant job alerts)',
      actionUrl: '/profile?tab=preferences',
      passed: Array.isArray(profile.preferred_category_ids) && profile.preferred_category_ids.length > 0
    },
    {
      key: 'qualification_documents',
      label: 'Qualification documents or CV upload',
      actionUrl: '/profile?tab=summary',
      passed: Array.isArray(profile.qualification_documents) && profile.qualification_documents.length > 0
    },
    {
      key: 'kyc_status',
      label: 'Profile KYC identity verification',
      actionUrl: '/profile?tab=summary',
      passed: Boolean(profile.kyc_status && profile.kyc_status !== 'unverified')
    }
  ];

  const completedCount = checks.filter((c) => c.passed).length;
  const totalCount = checks.length;
  const percent = Math.round((completedCount / totalCount) * 100);
  const missingItems = checks
    .filter((c) => !c.passed)
    .map(({ key, label, actionUrl }) => ({ key, label, actionUrl }));

  return {
    isComplete: missingItems.length === 0,
    percent,
    completedCount,
    totalCount,
    missingItems
  };
}

// ============================================================================
// REDIS PENDING APPLICATION DRAFTS (Pre-Settled State Layer)
// ============================================================================

export async function saveApplicationDraft(userId, jobId, draftPayload = {}) {
  if (!userId || !jobId || !isRedisReady()) return null;

  const key = REDIS_KEYS.applicationDraft(userId, jobId);
  const existingRaw = await redis.get(key);
  let existing = null;
  if (existingRaw) {
    try {
      existing = JSON.parse(existingRaw);
    } catch {
      existing = null;
    }
  }

  const nowIso = new Date().toISOString();
  const record = {
    user_id: userId,
    job_id: jobId,
    job_title: draftPayload.job_title || existing?.job_title || 'Job Vacancy',
    job_location: draftPayload.job_location || existing?.job_location || '',
    deadline: draftPayload.deadline ?? existing?.deadline ?? null,
    academic_qualification: String(draftPayload.academic_qualification ?? existing?.academic_qualification ?? '').slice(0, 200),
    qualifications_summary: String(draftPayload.qualifications_summary ?? existing?.qualifications_summary ?? '').slice(0, 3000),
    attached_profile_doc_paths: Array.isArray(draftPayload.attached_profile_doc_paths)
      ? draftPayload.attached_profile_doc_paths
      : (existing?.attached_profile_doc_paths || []),
    created_at: existing?.created_at || nowIso,
    updated_at: nowIso
  };

  await redis.set(key, JSON.stringify(record), 'EX', DRAFT_TTL_SECONDS);
  await redis.sadd(REDIS_KEYS.applicationDraftIndex(userId), jobId);
  await redis.sadd(REDIS_KEYS.applicationDraftUsers, userId);

  return record;
}

export async function clearApplicationDraft(userId, jobId) {
  if (!userId || !jobId || !isRedisReady()) return;

  await redis.del(REDIS_KEYS.applicationDraft(userId, jobId));
  await redis.srem(REDIS_KEYS.applicationDraftIndex(userId), jobId);
  const remaining = await redis.scard(REDIS_KEYS.applicationDraftIndex(userId));
  if (remaining === 0) {
    await redis.srem(REDIS_KEYS.applicationDraftUsers, userId);
  }
}

export async function getUserApplicationDrafts(userId) {
  if (!userId || !isRedisReady()) return [];

  const jobIds = await redis.smembers(REDIS_KEYS.applicationDraftIndex(userId));
  if (!jobIds.length) return [];

  const drafts = [];
  for (const jobId of jobIds) {
    const raw = await redis.get(REDIS_KEYS.applicationDraft(userId, jobId));
    if (!raw) {
      await redis.srem(REDIS_KEYS.applicationDraftIndex(userId), jobId);
      continue;
    }
    try {
      drafts.push(JSON.parse(raw));
    } catch {
      await redis.del(REDIS_KEYS.applicationDraft(userId, jobId));
    }
  }

  if (drafts.length === 0) {
    await redis.srem(REDIS_KEYS.applicationDraftUsers, userId);
    return [];
  }

  // Prune any drafts already settled in Supabase or for closed/deleted jobs
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const draftJobIds = drafts.map((d) => d.job_id);
      const [{ data: existingApps }, { data: activeJobs }] = await Promise.all([
        supabase
          .from('applications')
          .select('job_id')
          .eq('user_id', userId)
          .in('job_id', draftJobIds),
        supabase
          .from('jobs')
          .select('id, title, location, target_country, deadline, status')
          .in('id', draftJobIds)
      ]);

      const appliedSet = new Set((existingApps || []).map((a) => a.job_id));
      const activeJobMap = new Map(
        (activeJobs || [])
          .filter((j) => j.status === 'active')
          .map((j) => [j.id, j])
      );

      const validDrafts = [];
      for (const draft of drafts) {
        const liveJob = activeJobMap.get(draft.job_id);
        if (appliedSet.has(draft.job_id) || !liveJob) {
          await clearApplicationDraft(userId, draft.job_id);
        } else {
          validDrafts.push({
            ...draft,
            job_title: liveJob.title,
            job_location: liveJob.location,
            target_country: liveJob.target_country,
            deadline: liveJob.deadline
          });
        }
      }

      return validDrafts.sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
    } catch {
      // Fall back to Redis drafts if Supabase lookup temporarily fails
    }
  }

  return drafts.sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
}

// ============================================================================
// UNIFIED NOTIFICATION DISPATCH (Supabase + uWebSockets.js + SMTP)
// ============================================================================

async function acquireNotificationCooldown(type, userId, refId = 'default', force = false) {
  if (force || !isRedisReady()) return true;
  const ttlSeconds = env.NOTIFICATION_COOLDOWN_HOURS * 3600;
  const key = REDIS_KEYS.notificationCooldown(type, userId, refId);
  const acquired = await redis.set(key, new Date().toISOString(), 'EX', ttlSeconds, 'NX');
  return acquired === 'OK';
}

export async function createAndDispatchNotification({
  userId,
  type = 'system',
  title,
  message,
  actionUrl = '/dashboard',
  metadata = {},
  emailSender = null
}) {
  if (!userId || !title || !message) return { notification: null, emailResult: null };

  let storedNotification = {
    id: null,
    user_id: userId,
    type,
    title,
    message,
    action_url: actionUrl,
    metadata,
    is_read: false,
    email_sent: false,
    created_at: new Date().toISOString()
  };

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('notifications')
        .insert({
          user_id: userId,
          type,
          title,
          message,
          action_url: actionUrl,
          metadata
        })
        .select('*')
        .single();

      if (!error && data) {
        storedNotification = data;
      } else if (error) {
        console.warn(`[Notifications] Unable to persist notification (${type}): ${error.message}`);
      }
    } catch (err) {
      console.warn(`[Notifications] Persistence skipped (${type}): ${err.message}`);
    }
  }

  // Push instantaneously over uWebSockets.js to the user's private channel
  await publishRealtimeEvent(`user:${userId}`, 'notification:new', {
    notification: storedNotification
  });

  // Dispatch SMTP email if requested
  let emailResult = null;
  if (typeof emailSender === 'function') {
    emailResult = await emailSender();
    if (emailResult?.sent && storedNotification.id && isSupabaseConfigured()) {
      try {
        const supabase = getSupabaseAdmin();
        const nowIso = new Date().toISOString();
        await supabase
          .from('notifications')
          .update({ email_sent: true, email_sent_at: nowIso })
          .eq('id', storedNotification.id);
        storedNotification.email_sent = true;
        storedNotification.email_sent_at = nowIso;
      } catch {
        // Non-blocking audit update
      }
    }
  }

  return { notification: storedNotification, emailResult };
}

// ============================================================================
// CATEGORY-MATCHED NEW JOB POSTING ALERTS
// ============================================================================

export async function notifyUsersOfNewCategoryJob(job) {
  if (!job || !job.category_id || job.status !== 'active' || !isSupabaseConfigured()) {
    return { matchedUsers: 0, notified: 0, emailsSent: 0 };
  }

  const supabase = getSupabaseAdmin();
  const { data: candidates, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, role, preferred_category_ids')
    .eq('role', 'applicant')
    .contains('preferred_category_ids', [job.category_id]);

  if (error) {
    console.error('[Notifications] Failed querying category-matched users:', error.message);
    return { matchedUsers: 0, notified: 0, emailsSent: 0 };
  }

  const recipients = (candidates || []).filter(
    (u) => u.id !== job.created_by && Boolean(u.email)
  );

  if (recipients.length === 0) {
    return { matchedUsers: 0, notified: 0, emailsSent: 0 };
  }

  const categoryName = job.categories?.category_name || job.role_name || 'Your Preferred Category';
  let notified = 0;
  let emailsSent = 0;

  // Dispatch in small parallel batches to respect SMTP connection limits
  const BATCH_SIZE = 8;
  for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
    const batch = recipients.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((candidate) =>
        createAndDispatchNotification({
          userId: candidate.id,
          type: 'job_category_alert',
          title: `New ${categoryName} Vacancy: ${job.title}`,
          message: `A new ${job.employment_type || 'Full-Time'} role in ${job.location} (${job.target_country}) matches your preferred job categories.`,
          actionUrl: `/dashboard?job=${encodeURIComponent(job.id)}`,
          metadata: {
            job_id: job.id,
            category_id: job.category_id,
            category_name: categoryName,
            location: job.location,
            target_country: job.target_country
          },
          emailSender: () =>
            sendNewJobCategoryAlertEmail({
              to: candidate.email,
              candidateName: candidate.full_name,
              jobTitle: job.title,
              categoryName,
              location: job.location,
              targetCountry: job.target_country,
              employmentType: job.employment_type,
              salaryRange: job.salary_range,
              deadline: job.deadline,
              jobId: job.id
            })
        })
      )
    );

    for (const r of results) {
      if (r.status === 'fulfilled') {
        notified += 1;
        if (r.value?.emailResult?.sent) emailsSent += 1;
      }
    }
  }

  return { matchedUsers: recipients.length, notified, emailsSent };
}

// ============================================================================
// PENDING APPLICATION & INCOMPLETE PROFILE SETUP REMINDER SWEEP
// ============================================================================

export async function runPendingRemindersSweep({ force = false } = {}) {
  const summary = {
    pendingApplicationReminders: 0,
    profileSetupReminders: 0,
    emailsSent: 0,
    skippedCooldown: 0
  };

  if (!isSupabaseConfigured()) {
    return summary;
  }

  const supabase = getSupabaseAdmin();
  const minAgeMs = env.PENDING_APP_REMINDER_DELAY_MINUTES * 60 * 1000;
  const nowMs = Date.now();

  // 1. Pending Application Draft Reminders (from Redis)
  if (isRedisReady()) {
    const userIds = await redis.smembers(REDIS_KEYS.applicationDraftUsers);
    for (const userId of userIds) {
      const drafts = await getUserApplicationDrafts(userId);
      if (!drafts.length) continue;

      const { data: profile } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('id', userId)
        .maybeSingle();

      if (!profile?.email) continue;

      for (const draft of drafts) {
        const updatedMs = new Date(draft.updated_at || draft.created_at || 0).getTime();
        if (!force && nowMs - updatedMs < minAgeMs) continue;

        const allowed = await acquireNotificationCooldown('pending_application', userId, draft.job_id, force);
        if (!allowed) {
          summary.skippedCooldown += 1;
          continue;
        }

        const { emailResult } = await createAndDispatchNotification({
          userId: profile.id,
          type: 'pending_application',
          title: `Complete Your Pending Application: ${draft.job_title}`,
          message: `You started applying for ${draft.job_title} (${draft.job_location || 'HireMeToday'}) and have not submitted yet. Resume now to complete your application.`,
          actionUrl: `/dashboard?job=${encodeURIComponent(draft.job_id)}`,
          metadata: {
            job_id: draft.job_id,
            job_title: draft.job_title,
            deadline: draft.deadline || null
          },
          emailSender: () =>
            sendPendingApplicationReminderEmail({
              to: profile.email,
              candidateName: profile.full_name,
              jobTitle: draft.job_title,
              jobLocation: draft.job_location,
              deadline: draft.deadline,
              jobId: draft.job_id
            })
        });

        summary.pendingApplicationReminders += 1;
        if (emailResult?.sent) summary.emailsSent += 1;
      }
    }
  }

  // 2. Incomplete Candidate Profile Setup Reminders
  const { data: applicants, error: appErr } = await supabase
    .from('profiles')
    .select('id, full_name, email, role, academic_level, bio, skills, preferred_category_ids, qualification_documents, kyc_status, created_at')
    .eq('role', 'applicant');

  if (!appErr && Array.isArray(applicants)) {
    for (const profile of applicants) {
      if (!profile.email) continue;

      const createdMs = new Date(profile.created_at || 0).getTime();
      if (!force && nowMs - createdMs < minAgeMs) continue;

      const completeness = evaluateProfileCompleteness(profile);
      if (completeness.isComplete) continue;

      const allowed = await acquireNotificationCooldown('profile_setup', profile.id, 'profile', force);
      if (!allowed) {
        summary.skippedCooldown += 1;
        continue;
      }

      const missingPreview = completeness.missingItems
        .slice(0, 3)
        .map((i) => i.label)
        .join(', ');

      const { emailResult } = await createAndDispatchNotification({
        userId: profile.id,
        type: 'profile_setup',
        title: `Complete Your Profile Setup (${completeness.percent}% Done)`,
        message: `Finish setting up your HireMeToday profile (${missingPreview}) to unlock matched job alerts and employer verification.`,
        actionUrl: completeness.missingItems[0]?.actionUrl || '/profile',
        metadata: {
          completion_percent: completeness.percent,
          missing_keys: completeness.missingItems.map((i) => i.key)
        },
        emailSender: () =>
          sendProfileSetupReminderEmail({
            to: profile.email,
            fullName: profile.full_name,
            completionPercent: completeness.percent,
            missingItems: completeness.missingItems
          })
      });

      summary.profileSetupReminders += 1;
      if (emailResult?.sent) summary.emailsSent += 1;
    }
  }

  return summary;
}

export function startNotificationScheduler() {
  if (reminderTimer) return;
  const intervalMs = env.REMINDER_INTERVAL_MINUTES * 60 * 1000;

  reminderTimer = setInterval(() => {
    runPendingRemindersSweep({ force: false })
      .then((res) => {
        if (res.pendingApplicationReminders > 0 || res.profileSetupReminders > 0) {
          console.log('[Notifications] Reminder sweep dispatched:', res);
        }
      })
      .catch((err) => {
        console.error('[Notifications] Scheduled reminder sweep error:', err.message);
      });
  }, intervalMs);

  // Do not keep Node process alive solely for background timer
  if (typeof reminderTimer.unref === 'function') {
    reminderTimer.unref();
  }

  console.log(`[HireMeToday] Notification reminder scheduler active (every ${env.REMINDER_INTERVAL_MINUTES} min).`);
}

export function stopNotificationScheduler() {
  if (reminderTimer) {
    clearInterval(reminderTimer);
    reminderTimer = null;
  }
}
