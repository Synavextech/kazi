import { useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileText,
  UserCheck
} from 'lucide-react';
import { api } from '../../lib/api';
import { StatusBadge } from '../common/StatusBadge';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';

export function AdminApplicationsInterviewsTab({
  mode = 'applications',
  applications,
  interviews,
  onRefresh,
  onNotify,
  onInspectDoc
}) {
  const [inviteApp, setInviteApp] = useState(null);
  const [inviteForm, setInviteForm] = useState({
    scheduled_date: '',
    interview_type: 'In-Person',
    location_or_link: '',
    required_documents_text: 'Government Photo ID / Passport\nAcademic & Trade Certificates\nUpdated Resume / CV',
    notes: ''
  });
  const [submitting, setSubmitting] = useState(false);

  async function handleStatusChange(appId, status) {
    const adminNotes = window.prompt(`Optional note for candidate regarding status "${status}":`, '');
    if (adminNotes === null) return;
    try {
      await api.patch(`/api/admin/applications/${appId}/status`, {
        status,
        admin_notes: adminNotes || undefined
      });
      onNotify(
        'success',
        status === 'hired'
          ? 'Candidate marked as HIRED and published to the Recent Platform Hiring feed.'
          : `Application updated to ${status}.`
      );
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function handleScheduleInterview(e) {
    e.preventDefault();
    if (!inviteApp) return;
    setSubmitting(true);
    try {
      await api.post('/api/admin/interviews', {
        application_id: inviteApp.id,
        scheduled_date: new Date(inviteForm.scheduled_date).toISOString(),
        interview_type: inviteForm.interview_type,
        location_or_link: inviteForm.location_or_link.trim(),
        required_documents_checklist: inviteForm.required_documents_text
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        notes: inviteForm.notes.trim() || null
      });
      onNotify('success', 'Interview invitation sent with required documents checklist.');
      setInviteApp(null);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateInterviewStatus(interviewId, status) {
    try {
      await api.patch(`/api/admin/interviews/${interviewId}`, { status });
      onNotify('success', `Interview marked as ${status}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  if (mode === 'interviews') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-primary">Scheduled Interviews &amp; Day-Of Acceptance</h2>
          <p className="text-xs text-muted">
            Inspect candidate documents, verify required interview documents, accept interviews on the scheduled day, and finalize hiring.
          </p>
        </div>

        {interviews.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No interviews scheduled yet"
            description="Invite shortlisted applicants from the Applications tab to schedule interviews and specify required documents."
          />
        ) : (
          <div className="space-y-3">
            {interviews.map((iv) => (
              <div key={iv.id} className="card p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-primary">
                        {iv.applications?.applicant_name || iv.profiles?.full_name}
                      </h3>
                      <StatusBadge status={iv.status} />
                      <StatusBadge
                        status={iv.user_accepted ? 'accepted' : 'pending'}
                        label={iv.user_accepted ? 'Candidate Accepted' : 'Awaiting Candidate'}
                      />
                    </div>
                    <div className="mt-1 text-xs text-muted">
                      Role: <strong className="text-primary">{iv.applications?.jobs?.title}</strong> &bull;{' '}
                      {new Date(iv.scheduled_date).toLocaleString()} &bull; {iv.interview_type}
                    </div>
                    <div className="text-xs text-muted">Venue / Link: {iv.location_or_link}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {iv.status === 'scheduled' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateInterviewStatus(iv.id, 'accepted')}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Accept on Scheduled Day
                      </button>
                    )}
                    {iv.status !== 'completed' && iv.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateInterviewStatus(iv.id, 'completed')}
                        className="btn-outline px-3 py-1.5 text-xs"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-teal" />
                        Mark Completed
                      </button>
                    )}
                    {iv.applications?.id && iv.applications?.status !== 'hired' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(iv.applications.id, 'hired')}
                        className="btn-primary px-3 py-1.5 text-xs"
                      >
                        Mark Candidate Hired
                      </button>
                    )}
                  </div>
                </div>

                {/* Required Documents & Candidate Uploaded Docs */}
                <div className="grid gap-3 border-t border-subtle pt-3 sm:grid-cols-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-coral">
                      Required Documents on Interview Date
                    </div>
                    <ul className="mt-1 space-y-0.5 text-xs text-primary">
                      {(iv.required_documents_checklist || []).map((doc, idx) => (
                        <li key={idx}>&bull; {doc}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-teal">
                      Candidate Uploaded Documents
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {(iv.applications?.uploaded_documents || []).map((doc, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onInspectDoc(doc.bucket || 'qualification-documents', doc.storage_path || doc.file_url)}
                          className="inline-flex items-center gap-1 rounded-md border border-subtle bg-main px-2.5 py-1 text-[11px] font-medium text-teal hover:border-teal"
                        >
                          <FileText className="h-3 w-3" />
                          {doc.doc_name}
                          <ExternalLink className="h-2.5 w-2.5" />
                        </button>
                      ))}
                      {(iv.applications?.uploaded_documents || []).length === 0 && (
                        <span className="text-xs text-muted">No documents attached</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-primary">Job Applications &amp; Document Verification</h2>
        <p className="text-xs text-muted">
          Inspect candidate credentials, preview uploaded documents securely, invite candidates to interviews, or mark as hired.
        </p>
      </div>

      {applications.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No applications received yet"
          description="Candidate job applications will appear here immediately after submission."
        />
      ) : (
        <div className="space-y-3">
          {applications.map((app) => (
            <div key={app.id} className="card p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-primary">{app.applicant_name}</h3>
                    <StatusBadge status={app.status} />
                    {app.profiles?.kyc_status && (
                      <StatusBadge status={app.profiles.kyc_status} label={`KYC: ${app.profiles.kyc_status}`} />
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    Applied for <strong className="text-primary">{app.jobs?.title}</strong> ({app.jobs?.location}) &bull;{' '}
                    {app.applicant_email} &bull; {app.applicant_phone}
                  </div>
                  <div className="mt-1 text-xs text-muted">
                    Qualification: <strong className="text-primary">{app.academic_qualification}</strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={app.status}
                    onChange={(e) => handleStatusChange(app.id, e.target.value)}
                    className="input-field w-auto py-1.5 text-xs"
                  >
                    <option value="applied">Applied</option>
                    <option value="under_review">Under Review</option>
                    <option value="shortlisted">Shortlisted</option>
                    <option value="interview_scheduled">Interview Scheduled</option>
                    <option value="hired">Hired</option>
                    <option value="rejected">Rejected</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      setInviteApp(app);
                      setInviteForm({
                        scheduled_date: '',
                        interview_type: 'In-Person',
                        location_or_link: '',
                        required_documents_text: 'Government Photo ID / Passport\nAcademic & Trade Certificates\nNational Police Clearance / Background Check',
                        notes: ''
                      });
                    }}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Invite to Interview
                  </button>
                </div>
              </div>

              <p className="rounded-lg border border-subtle bg-main p-3 text-xs text-primary">
                {app.qualifications_summary}
              </p>

              {/* Uploaded Documents Viewer */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-muted">Attached Documents:</span>
                {(app.uploaded_documents || []).map((doc, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onInspectDoc(doc.bucket || 'qualification-documents', doc.storage_path || doc.file_url)}
                    className="inline-flex items-center gap-1 rounded-md border border-subtle bg-main px-2.5 py-1 text-[11px] font-medium text-teal hover:border-teal"
                  >
                    <FileText className="h-3 w-3" />
                    {doc.doc_name}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </button>
                ))}
                {(app.uploaded_documents || []).length === 0 && (
                  <span className="text-xs text-muted">None uploaded</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Schedule Interview Modal */}
      <Modal
        open={Boolean(inviteApp)}
        onClose={() => setInviteApp(null)}
        title={inviteApp ? `Invite ${inviteApp.applicant_name} for Interview` : 'Schedule Interview'}
        subtitle={inviteApp ? `Position: ${inviteApp.jobs?.title}` : ''}
      >
        <form onSubmit={handleScheduleInterview} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Interview Date &amp; Time *</label>
              <input
                type="datetime-local"
                required
                value={inviteForm.scheduled_date}
                onChange={(e) => setInviteForm({ ...inviteForm, scheduled_date: e.target.value })}
                className="input-field text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Interview Format</label>
              <select
                value={inviteForm.interview_type}
                onChange={(e) => setInviteForm({ ...inviteForm, interview_type: e.target.value })}
                className="input-field text-xs"
              >
                <option value="In-Person">In-Person</option>
                <option value="Video Call">Video Call</option>
                <option value="Technical Practical Assessment">Technical Practical Assessment</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-primary">Physical Venue or Virtual Meeting Link *</label>
            <input
              type="text"
              required
              value={inviteForm.location_or_link}
              onChange={(e) => setInviteForm({ ...inviteForm, location_or_link: e.target.value })}
              placeholder="e.g. US HQ Office, Austin TX OR https://meet.google.com/..."
              className="input-field text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-coral">
              Required Documents on Interview Date (one per line) *
            </label>
            <textarea
              required
              rows={4}
              value={inviteForm.required_documents_text}
              onChange={(e) => setInviteForm({ ...inviteForm, required_documents_text: e.target.value })}
              className="input-field text-xs resize-y"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-primary">Additional Instructions</label>
            <textarea
              rows={2}
              value={inviteForm.notes}
              onChange={(e) => setInviteForm({ ...inviteForm, notes: e.target.value })}
              placeholder="Arrival time, dress code, practical assessment notes..."
              className="input-field text-xs resize-y"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setInviteApp(null)} className="btn-outline text-xs">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary text-xs">
              {submitting ? 'Sending Invite...' : 'Send Interview Invitation'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
