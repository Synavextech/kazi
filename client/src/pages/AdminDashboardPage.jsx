import { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  Briefcase,
  Building2,
  CalendarClock,
  FileCheck2,
  Globe2,
  MailCheck,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Users
} from 'lucide-react';
import { api } from '../lib/api';
import { wsClient } from '../lib/wsClient';
import { AdminJobsTab } from '../components/admin/AdminJobsTab';
import { AdminApplicationsInterviewsTab } from '../components/admin/AdminApplicationsInterviewsTab';
import { AdminUsersKycTab } from '../components/admin/AdminUsersKycTab';
import { AdminOperationsTab } from '../components/admin/AdminOperationsTab';
import { AdminLiveChatTab } from '../components/admin/AdminLiveChatTab';

export function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState('jobs');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState({ type: '', text: '' });

  const [metrics, setMetrics] = useState({
    activeJobs: 0,
    totalApplications: 0,
    scheduledInterviews: 0,
    pendingKyc: 0,
    pendingExpertRequests: 0,
    activeTravelServices: 0,
    totalUsers: 0,
    activeChats: 0,
    onlineClients: 0
  });

  const [categories, setCategories] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [applications, setApplications] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [users, setUsers] = useState([]);
  const [hiringRequests, setHiringRequests] = useState([]);
  const [travelServices, setTravelServices] = useState([]);
  const [travelRules, setTravelRules] = useState([]);
  const [partners, setPartners] = useState([]);
  const [testimonials, setTestimonials] = useState([]);
  const [faqs, setFaqs] = useState([]);
  const [smtpBusy, setSmtpBusy] = useState(false);
  const [reminderBusy, setReminderBusy] = useState(false);

  const notify = useCallback((type, text) => {
    setNotice({ type, text });
  }, []);

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        ovRes,
        catsRes,
        jobsRes,
        appsRes,
        ivRes,
        usersRes,
        hiringRes,
        travelRes,
        travelRulesRes,
        partnersRes,
        testRes,
        faqsRes
      ] = await Promise.all([
        api.get('/api/admin/overview'),
        api.get('/api/jobs/categories'),
        api.get('/api/admin/jobs'),
        api.get('/api/admin/applications'),
        api.get('/api/admin/interviews'),
        api.get('/api/admin/users'),
        api.get('/api/admin/hiring-requests'),
        api.get('/api/admin/travel-services'),
        api.get('/api/admin/travel-rules'),
        api.get('/api/admin/partners'),
        api.get('/api/admin/testimonials'),
        api.get('/api/admin/faqs')
      ]);

      setMetrics(ovRes.metrics || {});
      setCategories(catsRes.categories || []);
      setJobs(jobsRes.jobs || []);
      setApplications(appsRes.applications || []);
      setInterviews(ivRes.interviews || []);
      setUsers(usersRes.users || []);
      setHiringRequests(hiringRes.requests || []);
      setTravelServices(travelRes.services || []);
      setTravelRules(travelRulesRes.rules || []);
      setPartners(partnersRes.partners || []);
      setTestimonials(testRes.testimonials || []);
      setFaqs(faqsRes.faqs || []);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAllAdminData();

    const fullRefreshEvents = [
      'application:created',
      'interview:accepted',
      'kyc:submitted',
      'expert_request:created',
      'travel_service:created'
    ];
    const overviewOnlyEvents = ['chat:thread_updated', 'chat:completed'];

    const unsubs = [
      ...fullRefreshEvents.map((evt) => wsClient.on(evt, () => loadAllAdminData())),
      ...overviewOnlyEvents.map((evt) =>
        wsClient.on(evt, () => {
          api.get('/api/admin/overview').then((res) => setMetrics(res.metrics || {})).catch(() => {});
        })
      )
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [loadAllAdminData]);

  async function handleInspectDocument(bucket, storagePath) {
    if (!storagePath) return;
    try {
      const res = await api.post('/api/admin/documents/sign', { bucket, storage_path: storagePath });
      window.open(res.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function handleTestSmtp() {
    setSmtpBusy(true);
    try {
      const res = await api.post('/api/admin/notifications/test-smtp', {});
      notify('success', `Test email sent successfully to ${res.to}.`);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSmtpBusy(false);
    }
  }

  async function handleRunReminders() {
    setReminderBusy(true);
    try {
      const res = await api.post('/api/admin/notifications/run-reminders', { force: false });
      const s = res.summary || {};
      notify(
        'success',
        `Reminder sweep complete: ${s.pendingApplicationReminders || 0} pending application reminder(s), ${s.profileSetupReminders || 0} profile setup reminder(s), ${s.emailsSent || 0} email(s) sent (${s.skippedCooldown || 0} skipped due to cooldown).`
      );
    } catch (err) {
      notify('error', err.message);
    } finally {
      setReminderBusy(false);
    }
  }

  const tabs = [
    { id: 'jobs', label: `Vacancies (${jobs.length})`, icon: Briefcase },
    { id: 'applications', label: `Applications (${applications.length})`, icon: FileCheck2 },
    { id: 'interviews', label: `Interviews (${interviews.length})`, icon: CalendarClock },
    { id: 'users', label: `Users & KYC (${users.length})`, icon: Users },
    { id: 'hiring', label: `Expert Requests (${hiringRequests.length})`, icon: ShieldCheck },
    { id: 'travel', label: `Passport & Visa (${travelServices.length})`, icon: Globe2 },
    { id: 'livechat', label: `LiveChat (${metrics.activeChats || 0})`, icon: MessageSquare },
    { id: 'content', label: 'Landing Content', icon: Building2 }
  ];

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-coral-soft px-2.5 py-0.5 text-[11px] font-bold text-coral">
            <ShieldCheck className="h-3.5 w-3.5" />
            Admin Full System Control
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-primary">
            Recruitment &amp; Operations Control Center
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTestSmtp}
            disabled={smtpBusy}
            className="btn-outline text-xs"
            title="Verify email delivery and send a test email to your admin inbox"
          >
            <MailCheck className="h-3.5 w-3.5 text-teal" />
            {smtpBusy ? 'Testing Email...' : 'Test Email'}
          </button>
          <button
            type="button"
            onClick={handleRunReminders}
            disabled={reminderBusy}
            className="btn-secondary text-xs"
            title="Dispatch pending application and incomplete profile setup reminders"
          >
            <BellRing className="h-3.5 w-3.5" />
            {reminderBusy ? 'Dispatching...' : 'Send Pending Reminders'}
          </button>
          <button type="button" onClick={loadAllAdminData} disabled={loading} className="btn-outline text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh All
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {[
          { label: 'Active Jobs', value: metrics.activeJobs },
          { label: 'Applications', value: metrics.totalApplications },
          { label: 'Interviews', value: metrics.scheduledInterviews },
          { label: 'Pending KYC', value: metrics.pendingKyc },
          { label: 'Expert Reqs', value: metrics.pendingExpertRequests },
          { label: 'Travel Cases', value: metrics.activeTravelServices },
          { label: 'Live Chats', value: metrics.activeChats },
          { label: 'Online Users', value: metrics.onlineClients }
        ].map((kpi) => (
          <div key={kpi.label} className="card p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">{kpi.label}</div>
            <div className="mt-1 text-xl font-extrabold text-primary">{kpi.value ?? 0}</div>
          </div>
        ))}
      </div>

      {notice.text && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
            notice.type === 'success'
              ? 'border-teal/30 bg-teal-soft text-teal'
              : 'border-coral/40 bg-coral-soft text-coral'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice({ type: '', text: '' })} className="font-bold">
            &times;
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-subtle pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                activeTab === t.id
                  ? 'bg-teal text-white dark:text-[#121212]'
                  : 'border border-subtle bg-surface text-muted hover:text-primary'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Active Tab Content */}
      <div>
        {activeTab === 'jobs' && (
          <AdminJobsTab jobs={jobs} categories={categories} onRefresh={loadAllAdminData} onNotify={notify} />
        )}

        {(activeTab === 'applications' || activeTab === 'interviews') && (
          <AdminApplicationsInterviewsTab
            mode={activeTab}
            applications={applications}
            interviews={interviews}
            onRefresh={loadAllAdminData}
            onNotify={notify}
            onInspectDoc={handleInspectDocument}
          />
        )}

        {activeTab === 'users' && (
          <AdminUsersKycTab
            users={users}
            onRefresh={loadAllAdminData}
            onNotify={notify}
            onInspectDoc={handleInspectDocument}
          />
        )}

        {(activeTab === 'hiring' || activeTab === 'travel' || activeTab === 'content') && (
          <AdminOperationsTab
            mode={activeTab}
            hiringRequests={hiringRequests}
            travelServices={travelServices}
            travelRules={travelRules}
            partners={partners}
            testimonials={testimonials}
            faqs={faqs}
            onRefresh={loadAllAdminData}
            onNotify={notify}
            onInspectDoc={handleInspectDocument}
          />
        )}

        {activeTab === 'livechat' && <AdminLiveChatTab onNotify={notify} />}
      </div>
    </div>
  );
}
