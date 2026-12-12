import nodemailer from 'nodemailer';
import { env, isSmtpConfigured } from './env.js';

let transporter = null;

function escapeHtml(value = '') {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildAppUrl(pathname = '/') {
  const base = (env.CLIENT_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const cleanPath = String(pathname || '/').startsWith('/') ? pathname : `/${pathname}`;
  return `${base}${cleanPath}`;
}

function renderCtaButton(label, pathOrUrl) {
  const href = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : buildAppUrl(pathOrUrl);
  return `
    <div style="margin:20px 0 8px;">
      <a
        href="${escapeHtml(href)}"
        style="display:inline-block;background:#E05A47;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:13px;padding:11px 20px;border-radius:8px;"
      >
        ${escapeHtml(label)}
      </a>
    </div>
  `;
}

function getTransporter() {
  if (!isSmtpConfigured()) {
    return null;
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      requireTLS: !env.SMTP_SECURE && env.SMTP_PORT === 587,
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS
      }
    });
  }
  return transporter;
}

export async function verifySmtpConnection() {
  if (!isSmtpConfigured()) {
    return {
      ok: false,
      configured: false,
      host: env.SMTP_HOST || null,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      from: env.SMTP_FROM,
      error: 'SMTP credentials are missing or still using placeholders in .env.'
    };
  }

  const client = getTransporter();
  try {
    await client.verify();
    return {
      ok: true,
      configured: true,
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      from: env.SMTP_FROM,
      error: null
    };
  } catch (err) {
    transporter = null;
    return {
      ok: false,
      configured: true,
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      from: env.SMTP_FROM,
      error: err.message
    };
  }
}

function wrapEmailLayout(title, bodyHtml) {
  return `
  <!doctype html>
  <html>
    <body style="margin:0;padding:24px;background:#F4F7F8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#11181C;">
      <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #DCE4E6;border-radius:12px;overflow:hidden;">
        <div style="background:#00798C;padding:20px 24px;color:#FFFFFF;">
          <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">HireMeToday</div>
          <div style="font-size:13px;opacity:0.92;margin-top:4px;">${escapeHtml(title)}</div>
        </div>
        <div style="padding:24px;line-height:1.6;font-size:14px;color:#11181C;">
          ${bodyHtml}
        </div>
        <div style="padding:16px 24px;background:#F4F7F8;border-top:1px solid #DCE4E6;font-size:12px;color:#526066;">
          HireMeToday Talent &amp; Global Workforce Placement Portal &bull; Automated Notification
        </div>
      </div>
    </body>
  </html>`;
}

export async function sendMailSafe({ to, subject, html, text, replyTo }) {
  if (!to) {
    return { sent: false, reason: 'missing_recipient' };
  }

  const client = getTransporter();
  if (!client) {
    console.warn(`[Mailer] SMTP not configured. Skipped sending "${subject}" to ${to}.`);
    return { sent: false, reason: 'smtp_not_configured' };
  }

  try {
    const info = await client.sendMail({
      from: env.SMTP_FROM,
      to,
      replyTo: replyTo || undefined,
      subject,
      text,
      html
    });
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    console.error(`[Mailer] Failed to send email to ${to}:`, err.message);
    if (err.code === 'ECONNECTION' || err.code === 'ETIMEDOUT' || err.code === 'ESOCKET') {
      transporter = null;
    }
    return { sent: false, reason: err.message };
  }
}

export async function sendWelcomeEmail({ to, fullName, missingProfileItems = [] }) {
  const safeName = escapeHtml(fullName || 'Candidate');
  const checklistHtml = missingProfileItems.length > 0
    ? `
      <div style="background:#F4F7F8;border:1px solid #DCE4E6;border-radius:8px;padding:14px 16px;margin:16px 0;">
        <strong style="color:#00798C;">Complete your profile setup to unlock priority matching &amp; job alerts:</strong>
        <ul style="margin:8px 0 0;padding-left:20px;">
          ${missingProfileItems.map((item) => `<li style="margin-bottom:4px;">${escapeHtml(item.label || item)}</li>`).join('')}
        </ul>
      </div>
    `
    : '';

  const html = wrapEmailLayout(
    'Welcome to HireMeToday',
    `
      <p>Hello <strong>${safeName}</strong>,</p>
      <p>Welcome to <strong>HireMeToday</strong>! Your candidate account has been created and is ready for use.</p>
      ${checklistHtml}
      <p>Set your preferred job categories so we can alert you automatically whenever new opportunities matching your skills are posted.</p>
      ${renderCtaButton('Complete Your Profile', '/profile')}
    `
  );

  return sendMailSafe({
    to,
    subject: 'Welcome to HireMeToday — Complete Your Profile Setup',
    text: `Hello ${fullName || 'Candidate'}, welcome to HireMeToday! Visit ${buildAppUrl('/profile')} to complete your profile setup and select your preferred job categories.`,
    html
  });
}

export async function sendPendingApplicationReminderEmail({
  to,
  candidateName,
  jobTitle,
  jobLocation,
  deadline,
  jobId
}) {
  const safeName = escapeHtml(candidateName || 'Candidate');
  const safeTitle = escapeHtml(jobTitle || 'Job Vacancy');
  const safeLocation = escapeHtml(jobLocation || 'Global / Remote');
  const deadlineText = deadline ? new Date(deadline).toLocaleDateString() : 'Open until filled';
  const resumePath = jobId ? `/dashboard?job=${encodeURIComponent(jobId)}` : '/dashboard';

  const html = wrapEmailLayout(
    'Action Needed: Complete Your Pending Job Application',
    `
      <p>Hello <strong>${safeName}</strong>,</p>
      <p>You started an application on <strong>HireMeToday</strong> that has not been submitted yet:</p>
      <div style="background:#F4F7F8;border:1px solid #DCE4E6;border-radius:8px;padding:16px;margin:16px 0;">
        <p style="margin:0 0 6px;"><strong>Position:</strong> ${safeTitle}</p>
        <p style="margin:0 0 6px;"><strong>Location:</strong> ${safeLocation}</p>
        <p style="margin:0;"><strong>Application Deadline:</strong> ${escapeHtml(deadlineText)}</p>
      </div>
      <p>Your saved draft is waiting for you. Sign in now to review your qualifications, attach any required documents, and complete your submission.</p>
      ${renderCtaButton('Resume & Complete Application', resumePath)}
    `
  );

  return sendMailSafe({
    to,
    subject: `Reminder: Complete Your Pending Application for ${jobTitle} — HireMeToday`,
    text: `Hello ${candidateName}, you have an unfinished application for ${jobTitle} (${jobLocation || ''}). Resume and submit it at ${buildAppUrl(resumePath)}.`,
    html
  });
}

export async function sendProfileSetupReminderEmail({
  to,
  fullName,
  completionPercent,
  missingItems = []
}) {
  const safeName = escapeHtml(fullName || 'Candidate');
  const itemsHtml = missingItems.length > 0
    ? `<ul style="margin:8px 0 0;padding-left:20px;">${missingItems
        .map((item) => `<li style="margin-bottom:4px;">${escapeHtml(item.label || item)}</li>`)
        .join('')}</ul>`
    : '';

  const html = wrapEmailLayout(
    'Complete Your HireMeToday Profile Setup',
    `
      <p>Hello <strong>${safeName}</strong>,</p>
      <p>Your <strong>HireMeToday</strong> profile is currently <strong>${Number(completionPercent || 0)}% complete</strong>. Completing your profile helps employers trust your credentials and ensures you receive relevant job alerts.</p>
      <div style="background:#F4F7F8;border:1px solid #DCE4E6;border-radius:8px;padding:16px;margin:16px 0;">
        <strong style="color:#E05A47;">Remaining Profile Setup Items:</strong>
        ${itemsHtml}
      </div>
      <p>Take two minutes now to finish your profile and select your preferred job categories.</p>
      ${renderCtaButton('Finish Profile Setup', '/profile')}
    `
  );

  return sendMailSafe({
    to,
    subject: `Action Required: Finish Setting Up Your HireMeToday Profile (${completionPercent}% Complete)`,
    text: `Hello ${fullName}, your HireMeToday profile is ${completionPercent}% complete. Remaining items: ${missingItems.map((i) => i.label || i).join(', ')}. Complete setup at ${buildAppUrl('/profile')}.`,
    html
  });
}

export async function sendNewJobCategoryAlertEmail({
  to,
  candidateName,
  jobTitle,
  categoryName,
  location,
  targetCountry,
  employmentType,
  salaryRange,
  deadline,
  jobId
}) {
  const safeName = escapeHtml(candidateName || 'Candidate');
  const safeTitle = escapeHtml(jobTitle);
  const safeCategory = escapeHtml(categoryName || 'Your Preferred Category');
  const safeLocation = escapeHtml([location, targetCountry].filter(Boolean).join(', ') || 'See listing');
  const applyPath = jobId ? `/dashboard?job=${encodeURIComponent(jobId)}` : '/dashboard';

  const html = wrapEmailLayout(
    'New Job Match in Your Preferred Category',
    `
      <p>Hello <strong>${safeName}</strong>,</p>
      <p>A new job vacancy matching your selected category <strong>${safeCategory}</strong> has just been published on <strong>HireMeToday</strong>:</p>
      <div style="background:#F4F7F8;border:1px solid #DCE4E6;border-radius:8px;padding:16px;margin:16px 0;">
        <p style="margin:0 0 6px;font-size:16px;font-weight:700;color:#00798C;">${safeTitle}</p>
        <p style="margin:0 0 6px;"><strong>Category:</strong> ${safeCategory}</p>
        <p style="margin:0 0 6px;"><strong>Location:</strong> ${safeLocation}</p>
        <p style="margin:0 0 6px;"><strong>Employment Type:</strong> ${escapeHtml(employmentType || 'Full-Time')}</p>
        ${salaryRange ? `<p style="margin:0 0 6px;"><strong>Salary Range:</strong> ${escapeHtml(salaryRange)}</p>` : ''}
        ${deadline ? `<p style="margin:0;"><strong>Deadline:</strong> ${escapeHtml(new Date(deadline).toLocaleDateString())}</p>` : ''}
      </div>
      <p>Sign in to your dashboard to review the required documents and apply early.</p>
      ${renderCtaButton('View & Apply Now', applyPath)}
    `
  );

  return sendMailSafe({
    to,
    subject: `New ${categoryName || 'Matched'} Job: ${jobTitle} — HireMeToday`,
    text: `Hello ${candidateName}, a new job matching your preferred category (${categoryName}) was posted on HireMeToday: ${jobTitle} in ${location} (${targetCountry}). Apply at ${buildAppUrl(applyPath)}.`,
    html
  });
}

export async function sendApplicationSubmittedEmail({ to, candidateName, jobTitle, location }) {
  const html = wrapEmailLayout(
    'Application Received',
    `
      <p>Hello <strong>${escapeHtml(candidateName)}</strong>,</p>
      <p>Your application for <strong>${escapeHtml(jobTitle)}</strong>${location ? ` (${escapeHtml(location)})` : ''} has been submitted successfully on <strong>HireMeToday</strong>.</p>
      <p>Our recruitment team will review your credentials and notify you as soon as your application progresses.</p>
      ${renderCtaButton('Track My Applications', '/profile?tab=applications')}
    `
  );

  return sendMailSafe({
    to,
    subject: `Application Received: ${jobTitle} — HireMeToday`,
    text: `Hello ${candidateName}, your application for ${jobTitle} has been received on HireMeToday. Track status at ${buildAppUrl('/profile?tab=applications')}.`,
    html
  });
}

export async function sendInterviewInviteEmail({
  to,
  candidateName,
  jobTitle,
  scheduledDate,
  interviewType,
  locationOrLink,
  requiredDocuments = [],
  notes = ''
}) {
  const formattedDate = new Date(scheduledDate).toUTCString();
  const docsListHtml = requiredDocuments.length > 0
    ? `<ul style="margin:8px 0 0;padding-left:20px;">${requiredDocuments.map((d) => `<li style="margin-bottom:4px;">${escapeHtml(d)}</li>`).join('')}</ul>`
    : '<p style="margin:6px 0 0;color:#526066;">No additional documents specified beyond your submitted profile documents.</p>';

  const html = wrapEmailLayout(
    'Interview Invitation & Required Documents',
    `
      <p>Hello <strong>${escapeHtml(candidateName)}</strong>,</p>
      <p>You have been invited for an interview for the position of <strong>${escapeHtml(jobTitle)}</strong>.</p>
      <div style="background:#F4F7F8;border:1px solid #DCE4E6;border-radius:8px;padding:16px;margin:16px 0;">
        <p style="margin:0 0 6px;"><strong>Date &amp; Time:</strong> ${escapeHtml(formattedDate)}</p>
        <p style="margin:0 0 6px;"><strong>Format:</strong> ${escapeHtml(interviewType)}</p>
        <p style="margin:0;"><strong>Venue / Link:</strong> ${escapeHtml(locationOrLink)}</p>
      </div>
      <div style="margin:16px 0;">
        <strong style="color:#E05A47;">Required Documents for Interview Date:</strong>
        ${docsListHtml}
      </div>
      ${notes ? `<p><strong>Additional Instructions:</strong> ${escapeHtml(notes)}</p>` : ''}
      <p>Please sign in to your HireMeToday dashboard to accept your interview slot.</p>
      ${renderCtaButton('Accept Interview Slot', '/dashboard')}
    `
  );

  return sendMailSafe({
    to,
    subject: `Interview Invitation: ${jobTitle} — HireMeToday`,
    text: `Hello ${candidateName}, you are invited for an interview for ${jobTitle} on ${formattedDate} (${interviewType} - ${locationOrLink}). Required documents: ${requiredDocuments.join(', ') || 'None specified'}.`,
    html
  });
}

export async function sendApplicationStatusEmail({ to, candidateName, jobTitle, status, adminNotes }) {
  const statusLabel = status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const html = wrapEmailLayout(
    'Application Status Update',
    `
      <p>Hello <strong>${escapeHtml(candidateName)}</strong>,</p>
      <p>Your application for <strong>${escapeHtml(jobTitle)}</strong> has been updated to: <strong style="color:#00798C;">${escapeHtml(statusLabel)}</strong>.</p>
      ${adminNotes ? `<p style="background:#F4F7F8;border:1px solid #DCE4E6;padding:12px;border-radius:8px;">${escapeHtml(adminNotes)}</p>` : ''}
      <p>Log in to your HireMeToday dashboard for full details.</p>
      ${renderCtaButton('View Application Status', '/profile?tab=applications')}
    `
  );

  return sendMailSafe({
    to,
    subject: `Application Update (${statusLabel}): ${jobTitle} — HireMeToday`,
    text: `Hello ${candidateName}, your application for ${jobTitle} is now ${statusLabel}. ${adminNotes || ''}`,
    html
  });
}

export async function sendKycStatusEmail({ to, fullName, status, rejectionReason }) {
  const html = wrapEmailLayout(
    'Profile KYC Verification Update',
    `
      <p>Hello <strong>${escapeHtml(fullName)}</strong>,</p>
      <p>Your profile KYC verification status has been updated to: <strong style="color:${status === 'verified' ? '#00798C' : '#E05A47'};">${escapeHtml(status.toUpperCase())}</strong>.</p>
      ${rejectionReason ? `<p><strong>Review Notes:</strong> ${escapeHtml(rejectionReason)}</p>` : ''}
      <p>Visit your Profile &amp; KYC section on HireMeToday to view your status.</p>
      ${renderCtaButton('Open Profile & KYC', '/profile')}
    `
  );

  return sendMailSafe({
    to,
    subject: `KYC Verification ${status.toUpperCase()} — HireMeToday`,
    text: `Hello ${fullName}, your KYC verification status is now ${status.toUpperCase()}. ${rejectionReason || ''}`,
    html
  });
}

export async function sendExpertRequestConfirmationEmail({ to, clientName, requiredRole, location }) {
  const html = wrapEmailLayout(
    'Expert Hiring Request Received',
    `
      <p>Hello <strong>${escapeHtml(clientName)}</strong>,</p>
      <p>We have received your expert hiring requirements for <strong>${escapeHtml(requiredRole)}</strong> (${escapeHtml(location)}).</p>
      <p>Our recruitment administration team is reviewing your request and will reach out shortly with vetted candidates.</p>
      ${renderCtaButton('Track Hiring Requests', '/hiring')}
    `
  );

  return sendMailSafe({
    to,
    subject: `Hiring Request Confirmed: ${requiredRole} — HireMeToday`,
    text: `Hello ${clientName}, we received your hiring request for ${requiredRole} in ${location}.`,
    html
  });
}

export async function sendTravelServiceSubmittedEmail({
  to,
  applicantName,
  serviceType,
  destinationCountry
}) {
  const serviceLabel = String(serviceType || 'travel_service')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const html = wrapEmailLayout(
    'Passport & Travel Support Request Received',
    `
      <p>Hello <strong>${escapeHtml(applicantName)}</strong>,</p>
      <p>We have received your <strong>${escapeHtml(serviceLabel)}</strong> request${destinationCountry ? ` for <strong>${escapeHtml(destinationCountry)}</strong>` : ''} on <strong>HireMeToday</strong>.</p>
      <p>Our travel and compliance desk will review your details and supporting documents and keep you updated at every processing milestone.</p>
      ${renderCtaButton('Track Travel Request', '/travel-services')}
    `
  );

  return sendMailSafe({
    to,
    subject: `Travel Service Request Received: ${serviceLabel} — HireMeToday`,
    text: `Hello ${applicantName}, your ${serviceLabel} request has been submitted on HireMeToday.`,
    html
  });
}

export async function sendTravelServiceStatusEmail({
  to,
  applicantName,
  serviceType,
  destinationCountry,
  serviceStatus,
  adminNotes
}) {
  const serviceLabel = String(serviceType || 'travel_service')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const statusLabel = String(serviceStatus || 'updated')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const html = wrapEmailLayout(
    'Passport & Travel Service Status Update',
    `
      <p>Hello <strong>${escapeHtml(applicantName)}</strong>,</p>
      <p>Your <strong>${escapeHtml(serviceLabel)}</strong> request${destinationCountry ? ` (${escapeHtml(destinationCountry)})` : ''} is now: <strong style="color:#00798C;">${escapeHtml(statusLabel)}</strong>.</p>
      ${adminNotes ? `<p style="background:#F4F7F8;border:1px solid #DCE4E6;padding:12px;border-radius:8px;">${escapeHtml(adminNotes)}</p>` : ''}
      ${renderCtaButton('View Request Details', '/travel-services')}
    `
  );

  return sendMailSafe({
    to,
    subject: `Travel Request Update (${statusLabel}): ${serviceLabel} — HireMeToday`,
    text: `Hello ${applicantName}, your ${serviceLabel} request is now ${statusLabel}. ${adminNotes || ''}`,
    html
  });
}

export async function sendTestSmtpEmail({ to, requestedBy }) {
  const html = wrapEmailLayout(
    'SMTP Configuration Verification',
    `
      <p>Hello,</p>
      <p>This is a live test email from <strong>HireMeToday</strong> confirming that your SMTP server configuration is active and delivering messages properly.</p>
      <div style="background:#F4F7F8;border:1px solid #DCE4E6;border-radius:8px;padding:14px;margin:16px 0;font-size:13px;">
        <div><strong>Triggered By:</strong> ${escapeHtml(requestedBy || 'Administrator')}</div>
        <div><strong>SMTP Host:</strong> ${escapeHtml(env.SMTP_HOST)}:${escapeHtml(env.SMTP_PORT)}</div>
        <div><strong>Timestamp (UTC):</strong> ${escapeHtml(new Date().toUTCString())}</div>
      </div>
    `
  );

  return sendMailSafe({
    to,
    subject: 'HireMeToday SMTP Verification Test',
    text: `HireMeToday SMTP test succeeded via ${env.SMTP_HOST}:${env.SMTP_PORT} at ${new Date().toUTCString()}.`,
    html
  });
}

export async function sendPasswordResetEmail({ to, fullName, resetToken, expiresMinutes = 30 }) {
  const safeName = escapeHtml(fullName || 'Member');
  const resetPath = `/auth?mode=reset&token=${encodeURIComponent(resetToken)}`;

  const html = wrapEmailLayout(
    'Password Reset Request',
    `
      <p>Hello <strong>${safeName}</strong>,</p>
      <p>We received a request to reset the password for your <strong>HireMeToday</strong> account.</p>
      <p>Click the button below to choose a new password, or copy the reset code into the Reset Password screen:</p>
      <div style="background:#F4F7F8;border:1px solid #DCE4E6;border-radius:8px;padding:14px 16px;margin:16px 0;text-align:center;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#526066;">Your Reset Code</div>
        <div style="margin-top:6px;font-family:monospace;font-size:16px;font-weight:700;color:#00798C;word-break:break-all;">${escapeHtml(resetToken)}</div>
      </div>
      ${renderCtaButton('Reset My Password', resetPath)}
      <p style="margin-top:16px;font-size:12px;color:#526066;">
        This link and code expire in ${Number(expiresMinutes)} minutes. If you did not request a password reset, you can safely ignore this email.
      </p>
    `
  );

  return sendMailSafe({
    to,
    subject: 'Reset Your HireMeToday Password',
    text: `Hello ${fullName || 'Member'}, reset your HireMeToday password at ${buildAppUrl(resetPath)} or use reset code: ${resetToken}. Expires in ${expiresMinutes} minutes.`,
    html
  });
}
