import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BadgeCheck,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileUp,
  MapPin,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/useAuthStore';
import { useDashboardStore } from '../store/useDashboardStore';
import { useNotificationStore } from '../store/useNotificationStore';
import { StatusBadge } from '../components/common/StatusBadge';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';

export function DashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuthStore();
  const {
    activeJobs,
    matchedJobs,
    recentHirings,
    myInterviews,
    categories,
    filters,
    loading,
    error,
    setFilters,
    loadDashboardData,
    refreshJobsAndMatched,
    refreshMyInterviews
  } = useDashboardStore();
  const {
    profileCompleteness,
    pendingDrafts,
    loading: notificationsLoading,
    fetchNotifications,
    saveDraft,
    discardDraft
  } = useNotificationStore();

  const [mobilePane, setMobilePane] = useState('matched'); // 'positions' | 'matched' | 'execution'
  const [applyModalJob, setApplyModalJob] = useState(null);
  const [applyForm, setApplyForm] = useState({
    academic_qualification: '',
    qualifications_summary: '',
    attached_profile_doc_paths: []
  });
  const [applyFiles, setApplyFiles] = useState([]);
  const [applySubmitting, setApplySubmitting] = useState(false);
  const [applyFeedback, setApplyFeedback] = useState({ type: '', text: '' });
  const [draftSavedNotice, setDraftSavedNotice] = useState('');
  const [acceptingInterviewId, setAcceptingInterviewId] = useState(null);
  const draftTimerRef = useRef(null);

  useEffect(() => {
    loadDashboardData();
    fetchNotifications();
  }, [loadDashboardData, fetchNotifications]);

  // Auto-open job application modal if navigated via email/notification link (?job=<id>)
  useEffect(() => {
    const requestedJobId = searchParams.get('job');
    if (!requestedJobId || loading || notificationsLoading || applyModalJob) return;
    const found =
      matchedJobs.find((j) => j.id === requestedJobId) ||
      activeJobs.find((j) => j.id === requestedJobId);
    if (found && !found.already_applied) {
      openApplyModal(found);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('job');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, loading, notificationsLoading, matchedJobs, activeJobs, pendingDrafts, applyModalJob, setSearchParams]);

  // Background auto-save of in-progress job application draft to Redis
  useEffect(() => {
    if (!applyModalJob) return undefined;
    const hasContent =
      applyForm.academic_qualification.trim().length > 0 ||
      applyForm.qualifications_summary.trim().length > 0;
    if (!hasContent) return undefined;

    clearTimeout(draftTimerRef.current);
    draftTimerRef.current = setTimeout(() => {
      saveDraft(applyModalJob, applyForm).then((saved) => {
        if (saved) {
          setDraftSavedNotice('Draft auto-saved');
        }
      });
    }, 900);

    return () => clearTimeout(draftTimerRef.current);
  }, [applyModalJob, applyForm, saveDraft]);

  const filteredLeftJobs = useMemo(() => {
    const q = (filters.search || '').trim().toLowerCase();
    return activeJobs.filter((job) => {
      if (filters.category_id && job.category_id !== filters.category_id) return false;
      if (q) {
        const hay = `${job.title} ${job.role_name} ${job.location} ${job.target_country}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeJobs, filters.search, filters.category_id]);

  function openApplyModal(job) {
    setApplyFeedback({ type: '', text: '' });
    setDraftSavedNotice('');
    setApplyFiles([]);
    const profileDocs = Array.isArray(user?.qualification_documents) ? user.qualification_documents : [];
    const savedDraft = pendingDrafts.find((d) => d.job_id === job.id);
    setApplyForm({
      academic_qualification: savedDraft?.academic_qualification || user?.academic_level || '',
      qualifications_summary: savedDraft?.qualifications_summary || user?.bio || '',
      attached_profile_doc_paths:
        Array.isArray(savedDraft?.attached_profile_doc_paths) && savedDraft.attached_profile_doc_paths.length > 0
          ? savedDraft.attached_profile_doc_paths
          : profileDocs.map((d) => d.storage_path)
    });
    if (savedDraft) {
      setDraftSavedNotice('Restored your saved pending application draft');
    }
    api.post(`/api/jobs/${job.id}/click`, {}).catch(() => {});
    setApplyModalJob(job);
  }

  async function handleSaveDraftAndClose() {
    if (!applyModalJob) return;
    await saveDraft(applyModalJob, applyForm);
    setApplyModalJob(null);
  }

  function resumeDraft(draft) {
    const found =
      matchedJobs.find((j) => j.id === draft.job_id) ||
      activeJobs.find((j) => j.id === draft.job_id);
    if (found) {
      openApplyModal(found);
    }
  }

  function toggleProfileDoc(path) {
    setApplyForm((prev) => {
      const exists = prev.attached_profile_doc_paths.includes(path);
      return {
        ...prev,
        attached_profile_doc_paths: exists
          ? prev.attached_profile_doc_paths.filter((p) => p !== path)
          : [...prev.attached_profile_doc_paths, path]
      };
    });
  }

  async function handleApplySubmit(e) {
    e.preventDefault();
    if (!applyModalJob) return;
    setApplySubmitting(true);
    setApplyFeedback({ type: '', text: '' });

    try {
      const fd = new FormData();
      fd.append('job_id', applyModalJob.id);
      fd.append('academic_qualification', applyForm.academic_qualification.trim());
      fd.append('qualifications_summary', applyForm.qualifications_summary.trim());
      fd.append('attached_profile_doc_paths', JSON.stringify(applyForm.attached_profile_doc_paths));
      for (const file of applyFiles) {
        fd.append('documents', file);
      }

      await api.post('/api/applications', fd);
      setApplyFeedback({ type: 'success', text: 'Application submitted successfully! Track updates in Profile -> Applications.' });
      await Promise.all([refreshJobsAndMatched(), fetchNotifications()]);
      setTimeout(() => setApplyModalJob(null), 1100);
    } catch (err) {
      setApplyFeedback({ type: 'error', text: err.message });
    } finally {
      setApplySubmitting(false);
    }
  }

  async function handleAcceptInterview(interviewId) {
    setAcceptingInterviewId(interviewId);
    try {
      await api.post(`/api/interviews/${interviewId}/accept`);
      await refreshMyInterviews();
    } catch (err) {
      alert(err.message);
    } finally {
      setAcceptingInterviewId(null);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {/* Top Bar Summary & Mobile Pane Switcher */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-primary">
            Candidate Command Dashboard
          </h1>
          <p className="text-xs text-muted">
            Live job postings, qualification-matched opportunities, and real-time platform hiring activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/profile?tab=preferences" className="btn-outline px-3 py-1.5 text-xs">
            <SlidersHorizontal className="h-3.5 w-3.5 text-teal" />
            Tune Job Preferences
          </Link>
          <Link to="/profile?tab=applications" className="btn-secondary px-3 py-1.5 text-xs">
            <ClipboardList className="h-3.5 w-3.5" />
            My Applications
          </Link>
        </div>
      </div>

      {/* Mobile Pane Selector */}
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl border border-subtle bg-surface p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('positions')}
          className={`rounded-lg py-2 text-xs font-semibold ${
            mobilePane === 'positions' ? 'bg-teal text-white dark:text-[#121212]' : 'text-muted'
          }`}
        >
          New Jobs ({filteredLeftJobs.length})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('matched')}
          className={`rounded-lg py-2 text-xs font-semibold ${
            mobilePane === 'matched' ? 'bg-teal text-white dark:text-[#121212]' : 'text-muted'
          }`}
        >
          Matched ({matchedJobs.length})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('execution')}
          className={`rounded-lg py-2 text-xs font-semibold ${
            mobilePane === 'execution' ? 'bg-coral text-white' : 'text-muted'
          }`}
        >
          Hiring &amp; Interviews ({recentHirings.length})
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-coral/40 bg-coral-soft px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      {/* Actionable Completion Reminders: Profile Setup & Pending Application Drafts */}
      {((profileCompleteness && !profileCompleteness.isComplete) || pendingDrafts.length > 0) && (
        <div className="mb-5 grid gap-3 lg:grid-cols-2">
          {profileCompleteness && !profileCompleteness.isComplete && (
            <div className="rounded-xl border border-teal/35 bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
                  <div>
                    <h2 className="text-xs font-bold text-primary">
                      Complete Your Profile Setup ({profileCompleteness.percent}% Complete)
                    </h2>
                    <p className="mt-0.5 text-[11px] text-muted">
                      Finish the remaining items below to receive automated category job alerts and priority screening.
                    </p>
                  </div>
                </div>
                <Link
                  to={profileCompleteness.missingItems[0]?.actionUrl || '/profile'}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal px-2.5 py-1.5 text-[11px] font-semibold text-white dark:text-[#121212] hover:opacity-90 transition"
                >
                  Complete Setup <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-main">
                <div
                  className="h-full rounded-full bg-teal transition-all"
                  style={{ width: `${profileCompleteness.percent}%` }}
                />
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {profileCompleteness.missingItems.map((item) => (
                  <Link
                    key={item.key}
                    to={item.actionUrl}
                    className="rounded-md border border-subtle bg-main px-2 py-0.5 text-[11px] text-muted hover:border-teal hover:text-teal transition"
                  >
                    + {item.label}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {pendingDrafts.length > 0 && (
            <div className="rounded-xl border border-coral/40 bg-coral-soft/60 p-4">
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-coral" />
                <div className="min-w-0 flex-1">
                  <h2 className="text-xs font-bold text-primary">
                    Pending Job Application{pendingDrafts.length > 1 ? 's' : ''} ({pendingDrafts.length})
                  </h2>
                  <p className="mt-0.5 text-[11px] text-muted">
                    You have unfinished application draft{pendingDrafts.length > 1 ? 's' : ''}. Resume and submit before deadlines close.
                  </p>
                  <div className="mt-2.5 space-y-2">
                    {pendingDrafts.slice(0, 3).map((draft) => (
                      <div
                        key={draft.job_id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-subtle bg-main px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-primary">{draft.job_title}</div>
                          <div className="text-[10px] text-muted">
                            {draft.job_location || 'Active Vacancy'}
                            {draft.deadline ? ` • Deadline ${new Date(draft.deadline).toLocaleDateString()}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => resumeDraft(draft)}
                            className="rounded-md bg-coral px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90 transition"
                          >
                            Resume
                          </button>
                          <button
                            type="button"
                            onClick={() => discardDraft(draft.job_id)}
                            className="rounded-md border border-subtle p-1 text-muted hover:text-coral transition"
                            title="Discard draft"
                            aria-label="Discard draft"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3-Pane Workspace Layout */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* LEFT PANE: Positions Component (Persistent Side Panel for New Job Postings) */}
        <aside
          className={`card p-4 lg:col-span-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6.5rem)] lg:flex lg:flex-col ${
            mobilePane === 'positions' ? 'block' : 'hidden lg:flex'
          }`}
        >
          <div className="flex items-center justify-between border-b border-subtle pb-3">
            <div className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-teal" />
              <h2 className="text-sm font-bold text-primary">New Job Postings</h2>
            </div>
            <span className="rounded-full bg-teal-soft px-2 py-0.5 text-[11px] font-bold text-teal">
              {filteredLeftJobs.length}
            </span>
          </div>

          <div className="mt-3 space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
              <input
                type="text"
                value={filters.search}
                onChange={(e) => setFilters({ search: e.target.value })}
                placeholder="Search title, role, city..."
                className="input-field py-2 pl-8 text-xs"
              />
            </div>
            <select
              value={filters.category_id}
              onChange={(e) => setFilters({ category_id: e.target.value })}
              className="input-field py-2 text-xs"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.category_name}</option>
              ))}
            </select>
          </div>

          <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
            {loading ? (
              <div className="py-10 text-center text-xs text-muted">Loading live vacancies...</div>
            ) : filteredLeftJobs.length === 0 ? (
              <EmptyState
                icon={Briefcase}
                title="No vacancies posted yet"
                description="New opportunities published by Admin appear here instantaneously."
              />
            ) : (
              filteredLeftJobs.map((job) => (
                <div
                  key={job.id}
                  className="rounded-xl border border-subtle bg-main p-3 hover:border-teal transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs font-bold text-primary leading-snug">{job.title}</h3>
                    {job.already_applied && <StatusBadge status="applied" />}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted">
                    <span className="inline-flex items-center gap-0.5">
                      <MapPin className="h-3 w-3 text-teal" /> {job.location}
                    </span>
                    <span>&bull;</span>
                    <span>{job.employment_type}</span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-muted">
                      {new Date(job.created_at).toLocaleDateString()}
                    </span>
                    <button
                      type="button"
                      disabled={job.already_applied}
                      onClick={() => openApplyModal(job)}
                      className="rounded-md bg-coral px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-40 transition"
                    >
                      {job.already_applied ? 'Applied' : 'Apply'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* CENTER PANE: Highly Optimized User-Matched Jobs Based on Qualification & Interest */}
        <section
          className={`lg:col-span-6 space-y-4 ${
            mobilePane === 'matched' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="card p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-teal" />
                <h2 className="text-sm font-bold text-primary">
                  Matched Jobs for Your Qualifications &amp; Preferences
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                <span className="rounded-md border border-subtle bg-main px-2 py-0.5">
                  Preferred Country: <strong className="text-primary">{user?.target_region || 'Global / Any Country'}</strong>
                </span>
                {user?.preferred_city && (
                  <span className="rounded-md border border-subtle bg-main px-2 py-0.5">
                    City: <strong className="text-primary">{user.preferred_city}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="card p-10 text-center text-xs text-muted">Calculating qualification matches...</div>
          ) : matchedJobs.length === 0 ? (
            <EmptyState
              icon={Sparkles}
              title="No active jobs matched yet"
              description="Once administrators publish job vacancies, your personalized matches ranked by qualifications, education, preferred region, and category will display here."
              action={
                <Link to="/profile?tab=preferences" className="btn-secondary text-xs">
                  Configure Job Preferences
                </Link>
              }
            />
          ) : (
            <div className="space-y-4">
              {matchedJobs.map((job) => (
                <article key={job.id} className="card p-5 hover:border-teal/60 transition">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-teal-soft px-2.5 py-0.5 text-[11px] font-bold text-teal">
                          {job.match_score}% Match
                        </span>
                        <span className="rounded-full border border-subtle bg-main px-2.5 py-0.5 text-[11px] text-muted">
                          {job.categories?.category_name || job.role_name}
                        </span>
                        <span className="rounded-full border border-subtle bg-main px-2.5 py-0.5 text-[11px] text-muted">
                          {job.employment_type}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-bold text-primary">{job.title}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-teal" />
                          {job.location} ({job.target_country})
                        </span>
                        {job.salary_range && (
                          <span className="font-semibold text-primary">{job.salary_range}</span>
                        )}
                        {job.deadline && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            Deadline: {new Date(job.deadline).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      {job.already_applied ? (
                        <StatusBadge status={job.application_status || 'applied'} />
                      ) : (
                        <button
                          type="button"
                          onClick={() => openApplyModal(job)}
                          className="btn-primary px-4 py-2 text-xs"
                        >
                          Apply Now
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Match Reasons */}
                  {Array.isArray(job.match_reasons) && job.match_reasons.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {job.match_reasons.map((reason, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 rounded-md bg-main border border-subtle px-2 py-0.5 text-[11px] text-teal"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {reason}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="mt-3 text-xs leading-relaxed text-muted line-clamp-3">
                    {job.description}
                  </p>

                  {/* Requirements & Required Documents */}
                  <div className="mt-4 grid gap-3 border-t border-subtle pt-3 sm:grid-cols-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Key Requirements
                      </div>
                      <ul className="mt-1.5 space-y-1 text-xs text-primary">
                        {(job.requirements || []).slice(0, 4).map((req, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" />
                            <span>{req}</span>
                          </li>
                        ))}
                        {(!job.requirements || job.requirements.length === 0) && (
                          <li className="text-muted">See full job description</li>
                        )}
                      </ul>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Required Documents
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {(job.required_documents || []).map((doc, idx) => (
                          <span
                            key={idx}
                            className="rounded-md border border-coral/30 bg-coral-soft px-2 py-0.5 text-[11px] font-medium text-coral"
                          >
                            {doc}
                          </span>
                        ))}
                        {(!job.required_documents || job.required_documents.length === 0) && (
                          <span className="text-xs text-muted">Standard CV / Profile Docs</span>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* RIGHT PANE: The Execution Panel (Recent Hiring in Platform + Scheduled Interviews) */}
        <aside
          className={`space-y-4 lg:col-span-3 lg:sticky lg:top-20 ${
            mobilePane === 'execution' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Execution Card 1: Upcoming Interviews Action Queue */}
          <div className="card p-4">
            <div className="flex items-center justify-between border-b border-subtle pb-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-coral" />
                <h2 className="text-sm font-bold text-primary">My Interviews</h2>
              </div>
              <span className="rounded-full bg-coral-soft px-2 py-0.5 text-[11px] font-bold text-coral">
                {myInterviews.length}
              </span>
            </div>

            <div className="mt-3 space-y-2.5">
              {myInterviews.length === 0 ? (
                <p className="text-xs text-muted py-2">
                  No interviews scheduled yet. Invitations from Admin appear here with required interview documents.
                </p>
              ) : (
                myInterviews.map((iv) => (
                  <div key={iv.id} className="rounded-xl border border-subtle bg-main p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-primary">
                        {iv.applications?.jobs?.title || 'Interview Invite'}
                      </div>
                      <StatusBadge status={iv.status} />
                    </div>
                    <div className="text-[11px] text-muted space-y-0.5">
                      <div>Date: <strong className="text-primary">{new Date(iv.scheduled_date).toLocaleString()}</strong></div>
                      <div>Format: {iv.interview_type} &bull; {iv.location_or_link}</div>
                    </div>
                    {Array.isArray(iv.required_documents_checklist) && iv.required_documents_checklist.length > 0 && (
                      <div className="rounded-lg bg-surface p-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-coral">
                          Bring / Prepare Documents:
                        </div>
                        <ul className="mt-1 space-y-0.5 text-[11px] text-primary">
                          {iv.required_documents_checklist.map((doc, i) => (
                            <li key={i}>&bull; {doc}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {!iv.user_accepted && iv.status === 'scheduled' && (
                      <button
                        type="button"
                        disabled={acceptingInterviewId === iv.id}
                        onClick={() => handleAcceptInterview(iv.id)}
                        className="btn-secondary w-full py-1.5 text-xs"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {acceptingInterviewId === iv.id ? 'Confirming...' : 'Accept Interview Slot'}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Execution Card 2: Recent Hiring in Platform (Live Feed) */}
          <div className="card p-4">
            <div className="flex items-center justify-between border-b border-subtle pb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-teal" />
                <h2 className="text-sm font-bold text-primary">Recent Platform Hiring</h2>
              </div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-teal">Live</span>
            </div>

            <div className="mt-3 space-y-2.5 max-h-[380px] overflow-y-auto pr-0.5">
              {recentHirings.length === 0 ? (
                <EmptyState
                  icon={Award}
                  title="No recent placements yet"
                  description="Confirmed placements across HireMeToday appear here as soon as they are finalized."
                />
              ) : (
                recentHirings.map((item) => (
                  <div key={item.id} className="rounded-xl border border-subtle bg-main p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                        <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-teal" />
                        <span>{item.candidate_display}</span>
                      </div>
                      <StatusBadge status="hired" />
                    </div>
                    <div className="mt-1 text-xs font-medium text-teal">{item.job_title}</div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                      <span>{item.location || item.target_country}</span>
                      <span>{new Date(item.hired_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Job Application Modal */}
      <Modal
        open={Boolean(applyModalJob)}
        onClose={() => setApplyModalJob(null)}
        title={applyModalJob ? `Apply for ${applyModalJob.title}` : 'Apply'}
        subtitle={applyModalJob ? `${applyModalJob.location} • ${applyModalJob.employment_type}` : ''}
      >
        <form onSubmit={handleApplySubmit} className="space-y-4">
          {applyFeedback.text && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                applyFeedback.type === 'success'
                  ? 'border-teal/30 bg-teal-soft text-teal'
                  : 'border-coral/40 bg-coral-soft text-coral'
              }`}
            >
              {applyFeedback.text}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-primary">Academic / Trade Qualification *</label>
            <input
              type="text"
              required
              value={applyForm.academic_qualification}
              onChange={(e) => setApplyForm({ ...applyForm, academic_qualification: e.target.value })}
              placeholder="e.g. Associate Diploma / Bachelor's Degree / Trade Certification"
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-primary">
              Qualifications &amp; Experience Summary *
            </label>
            <textarea
              required
              minLength={10}
              rows={4}
              value={applyForm.qualifications_summary}
              onChange={(e) => setApplyForm({ ...applyForm, qualifications_summary: e.target.value })}
              placeholder="Highlight your hands-on experience, licenses, certifications, and readiness for this role..."
              className="input-field resize-y"
            />
          </div>

          {/* Reuse Uploaded Profile Qualification Docs */}
          {Array.isArray(user?.qualification_documents) && user.qualification_documents.length > 0 && (
            <div className="rounded-xl border border-subtle bg-surface p-3.5">
              <div className="text-xs font-semibold text-primary">Attach Saved Profile Documents</div>
              <div className="mt-2 space-y-1.5">
                {user.qualification_documents.map((doc) => (
                  <label key={doc.storage_path} className="flex items-center gap-2 text-xs text-primary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyForm.attached_profile_doc_paths.includes(doc.storage_path)}
                      onChange={() => toggleProfileDoc(doc.storage_path)}
                      className="rounded border-subtle accent-teal"
                    />
                    <span className="truncate">{doc.doc_name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-primary">
              Upload Additional Job-Specific Documents (optional)
            </label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-subtle bg-surface px-4 py-3 text-xs text-muted hover:border-teal transition">
              <FileUp className="h-4 w-4 text-teal" />
              <span>
                {applyFiles.length > 0
                  ? `${applyFiles.length} file(s) attached: ${applyFiles.map((f) => f.name).join(', ')}`
                  : 'Attach CV, licenses, police clearance, or certificates'}
              </span>
              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setApplyFiles(Array.from(e.target.files || []))}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <span className="text-[11px] text-teal">{draftSavedNotice}</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveDraftAndClose}
                className="btn-outline text-xs"
              >
                <Save className="h-3.5 w-3.5" />
                Save Draft &amp; Continue Later
              </button>
              <button type="submit" disabled={applySubmitting} className="btn-primary text-xs">
                {applySubmitting ? 'Submitting Application...' : 'Complete & Submit Application'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
