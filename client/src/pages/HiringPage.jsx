import { useEffect, useState } from 'react';
import { Briefcase, CheckCircle2, MapPin, Send, ShieldCheck, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/useAuthStore';
import { StatusBadge } from '../components/common/StatusBadge';
import { EmptyState } from '../components/common/EmptyState';

export function HiringPage() {
  const { user, authenticated } = useAuthStore();
  const [categories, setCategories] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [form, setForm] = useState({
    client_name: '',
    client_email: '',
    client_phone: '',
    category_id: '',
    required_role: '',
    number_of_personnel: 1,
    location: '',
    budget_range: '',
    project_description: ''
  });

  useEffect(() => {
    api.get('/api/jobs/categories').then((res) => setCategories(res.categories || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (authenticated && user) {
      setForm((prev) => ({
        ...prev,
        client_name: prev.client_name || user.full_name || '',
        client_email: prev.client_email || user.email || '',
        client_phone: prev.client_phone || user.phone_number || ''
      }));
      api.get('/api/hiring/requests/mine').then((res) => setMyRequests(res.requests || [])).catch(() => {});
    }
  }, [authenticated, user]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await api.post('/api/hiring/requests', {
        ...form,
        number_of_personnel: Number(form.number_of_personnel || 1)
      });
      setSuccessMsg('Your expert hiring requirements have been submitted to our recruitment admin team.');
      if (authenticated && res.request) {
        setMyRequests((prev) => [res.request, ...prev]);
      }
      setForm((prev) => ({
        ...prev,
        required_role: '',
        number_of_personnel: 1,
        location: '',
        budget_range: '',
        project_description: ''
      }));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6">
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Request Submission Form */}
        <div className="lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal/30 bg-teal-soft px-3 py-1 text-xs font-semibold text-teal">
            <Users className="h-3.5 w-3.5" />
            Find an Expert — Employer Sourcing Portal
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-primary sm:text-3xl">
            Hire Vetted Experts Through Our Recruitment Desk
          </h1>
          <p className="mt-2 text-sm text-muted">
            Submit your role requirements, headcount, and location directly to our administration team. We
            match and verify KYC-cleared specialists ready for domestic or international deployment.
          </p>

          <form onSubmit={handleSubmit} className="card mt-6 p-6 space-y-4">
            {successMsg && (
              <div className="flex items-start gap-2 rounded-lg border border-teal/30 bg-teal-soft p-3.5 text-xs text-teal">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}
            {errorMsg && (
              <div className="rounded-lg border border-coral/40 bg-coral-soft p-3.5 text-xs text-coral">
                {errorMsg}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-primary">Your Name / Organization *</label>
                <input
                  type="text"
                  required
                  value={form.client_name}
                  onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                  placeholder="Company or contact name"
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-primary">Contact Email *</label>
                <input
                  type="email"
                  required
                  value={form.client_email}
                  onChange={(e) => setForm({ ...form, client_email: e.target.value })}
                  placeholder="hiring@company.com"
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-primary">Contact Phone *</label>
                <input
                  type="tel"
                  required
                  value={form.client_phone}
                  onChange={(e) => setForm({ ...form, client_phone: e.target.value })}
                  placeholder="+1 415 555 0199"
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-primary">Expertise Category *</label>
                <select
                  required
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                  className="input-field"
                >
                  <option value="">Select category</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>{cat.category_name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-primary">Required Role / Title *</label>
                <input
                  type="text"
                  required
                  value={form.required_role}
                  onChange={(e) => setForm({ ...form, required_role: e.target.value })}
                  placeholder="e.g. Heavy Diesel Mechanic, HVAC Tech"
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-primary">Number of Personnel *</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  required
                  value={form.number_of_personnel}
                  onChange={(e) => setForm({ ...form, number_of_personnel: e.target.value })}
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-primary">Deployment Location *</label>
                <input
                  type="text"
                  required
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="e.g. New York, London, Dubai, Sydney"
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-primary">Budget / Salary Range</label>
                <input
                  type="text"
                  value={form.budget_range}
                  onChange={(e) => setForm({ ...form, budget_range: e.target.value })}
                  placeholder="e.g. USD 4,500 - 6,500 / month"
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-primary">
                Project Scope, Qualifications &amp; Required Certifications *
              </label>
              <textarea
                required
                minLength={15}
                rows={4}
                value={form.project_description}
                onChange={(e) => setForm({ ...form, project_description: e.target.value })}
                placeholder="Detail the required skills, certifications, shift expectations, contract duration, and onboarding timeline..."
                className="input-field resize-y"
              />
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full sm:w-auto px-6">
              <Send className="h-4 w-4" />
              {submitting ? 'Submitting Requirements...' : 'Submit Requirements to Admin'}
            </button>
          </form>
        </div>

        {/* Right: Process Guide & User's Submitted Requests */}
        <div className="lg:col-span-5 space-y-6">
          <div className="card p-6">
            <h2 className="flex items-center gap-2 text-sm font-bold text-primary">
              <ShieldCheck className="h-4 w-4 text-teal" />
              How Expert Hiring Works
            </h2>
            <ol className="mt-4 space-y-3 text-xs text-muted">
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-soft text-[11px] font-bold text-teal">1</span>
                <span>Submit your role specifications, headcount, location, and budget to Admin.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-soft text-[11px] font-bold text-teal">2</span>
                <span>Our Admin team shortlists KYC-verified candidates and inspects trade/academic documents.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-soft text-[11px] font-bold text-teal">3</span>
                <span>Structured interviews and travel/visa compliance are coordinated directly through the platform.</span>
              </li>
            </ol>
          </div>

          {authenticated && (
            <div className="card p-6">
              <h2 className="text-sm font-bold text-primary">Your Submitted Hiring Requests</h2>
              <div className="mt-4 space-y-3">
                {myRequests.length === 0 ? (
                  <EmptyState
                    icon={Briefcase}
                    title="No requests submitted yet"
                    description="Any expert hiring requirements you submit will appear here with real-time admin status."
                  />
                ) : (
                  myRequests.map((req) => (
                    <div key={req.id} className="rounded-xl border border-subtle bg-main p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-primary">{req.required_role}</div>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted">
                            <span>{req.number_of_personnel} personnel</span>
                            <span>&bull;</span>
                            <span className="inline-flex items-center gap-0.5">
                              <MapPin className="h-3 w-3" /> {req.location}
                            </span>
                          </div>
                        </div>
                        <StatusBadge status={req.status} />
                      </div>
                      {req.admin_notes && (
                        <p className="mt-2 rounded-lg bg-surface px-2.5 py-1.5 text-[11px] text-muted">
                          <strong className="text-primary">Admin Update:</strong> {req.admin_notes}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
