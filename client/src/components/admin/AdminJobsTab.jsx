import { useState } from 'react';
import { Briefcase, Edit3, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { ALL_COUNTRIES, normalizeCountryName } from '../../lib/countries';
import { StatusBadge } from '../common/StatusBadge';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';

const EMPTY_JOB = {
  title: '',
  category_id: '',
  role_name: '',
  target_country: 'United States',
  location: '',
  employment_type: 'Full-Time',
  salary_range: '',
  description: '',
  requirements_text: '',
  required_documents_text: '',
  status: 'active',
  deadline: ''
};

export function AdminJobsTab({ jobs, categories, onRefresh, onNotify }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_JOB);
  const [saving, setSaving] = useState(false);

  function openCreate() {
    setEditingId(null);
    setForm({ ...EMPTY_JOB, category_id: categories[0]?.id || '' });
    setModalOpen(true);
  }

  function openEdit(job) {
    setEditingId(job.id);
    const rawTargetCountry = String(job.target_country || '').trim();
    const normalizedTargetCountry =
      rawTargetCountry.toLowerCase() === 'global'
        ? 'Global'
        : normalizeCountryName(rawTargetCountry, 'United States');
    setForm({
      title: job.title || '',
      category_id: job.category_id || '',
      role_name: job.role_name || '',
      target_country: normalizedTargetCountry,
      location: job.location || '',
      employment_type: job.employment_type || 'Full-Time',
      salary_range: job.salary_range || '',
      description: job.description || '',
      requirements_text: (job.requirements || []).join('\n'),
      required_documents_text: (job.required_documents || []).join('\n'),
      status: job.status || 'active',
      deadline: job.deadline ? job.deadline.slice(0, 10) : ''
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        category_id: form.category_id,
        role_name: form.role_name.trim(),
        target_country: form.target_country.trim(),
        location: form.location.trim(),
        employment_type: form.employment_type,
        salary_range: form.salary_range.trim() || null,
        description: form.description.trim(),
        requirements: form.requirements_text.split('\n').map((s) => s.trim()).filter(Boolean),
        required_documents: form.required_documents_text.split('\n').map((s) => s.trim()).filter(Boolean),
        status: form.status,
        deadline: form.deadline ? new Date(form.deadline).toISOString() : null
      };

      if (editingId) {
        await api.put(`/api/admin/jobs/${editingId}`, payload);
        onNotify('success', 'Job vacancy updated and published.');
      } else {
        await api.post('/api/admin/jobs', payload);
        onNotify('success', 'New job vacancy published to candidate dashboards.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this job vacancy? Existing applications for this vacancy will also be removed.')) return;
    try {
      await api.delete(`/api/admin/jobs/${id}`);
      onNotify('success', 'Job vacancy deleted.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-primary">Job Vacancies &amp; Declaration</h2>
          <p className="text-xs text-muted">
            Publish, edit, close, or archive vacancies. Active postings appear immediately on candidate dashboards.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="btn-primary text-xs">
          <Plus className="h-4 w-4" />
          Declare New Vacancy
        </button>
      </div>

      {jobs.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No job vacancies declared yet"
          description="Click 'Declare New Vacancy' to publish the first opportunity across the platform."
        />
      ) : (
        <div className="grid gap-3">
          {jobs.map((job) => (
            <div key={job.id} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-primary">{job.title}</h3>
                  <StatusBadge status={job.status} />
                  <span className="rounded-md bg-main border border-subtle px-2 py-0.5 text-[11px] text-muted">
                    {job.categories?.category_name || job.category_id}
                  </span>
                </div>
                <div className="mt-1 text-xs text-muted">
                  {job.role_name} &bull; {job.location} ({job.target_country}) &bull; {job.employment_type}
                  {job.salary_range ? ` • ${job.salary_range}` : ''}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button type="button" onClick={() => openEdit(job)} className="btn-outline px-3 py-1.5 text-xs">
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(job.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-coral/40 px-3 py-1.5 text-xs font-medium text-coral hover:bg-coral-soft transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Job Vacancy' : 'Declare New Job Vacancy'}
        subtitle="Vacancies set to Active appear immediately for matching candidates."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-primary">Job Title *</label>
              <input
                type="text"
                required
                minLength={3}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Heavy Commercial Trailer Driver (Class CE)"
                className="input-field text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Category *</label>
              <select
                required
                value={form.category_id}
                onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                className="input-field text-xs"
              >
                <option value="">Select category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.category_name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Role Name *</label>
              <input
                type="text"
                required
                value={form.role_name}
                onChange={(e) => setForm({ ...form, role_name: e.target.value })}
                placeholder="e.g. Heavy Truck Driver"
                className="input-field text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Target Country *</label>
              <select
                required
                value={form.target_country}
                onChange={(e) => setForm({ ...form, target_country: e.target.value })}
                className="input-field text-xs"
              >
                <option value="Global">Global (Remote / Any Country)</option>
                {form.target_country &&
                  form.target_country !== 'Global' &&
                  !ALL_COUNTRIES.some((c) => c.name === form.target_country) && (
                    <option value={form.target_country}>{form.target_country}</option>
                  )}
                {ALL_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Work Location / City *</label>
              <input
                type="text"
                required
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="e.g. Austin, TX / London, UK / Dubai, UAE"
                className="input-field text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Employment Type</label>
              <select
                value={form.employment_type}
                onChange={(e) => setForm({ ...form, employment_type: e.target.value })}
                className="input-field text-xs"
              >
                <option value="Full-Time">Full-Time</option>
                <option value="Contract">Contract</option>
                <option value="Overseas Placement">Overseas Placement</option>
                <option value="Apprenticeship">Apprenticeship</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Salary Range</label>
              <input
                type="text"
                value={form.salary_range}
                onChange={(e) => setForm({ ...form, salary_range: e.target.value })}
                placeholder="e.g. USD 55,000 - 75,000 / year"
                className="input-field text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="input-field text-xs"
              >
                <option value="active">Active (Live)</option>
                <option value="draft">Draft</option>
                <option value="closed">Closed</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Application Deadline</label>
              <input
                type="date"
                value={form.deadline}
                onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                className="input-field text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-primary">Job Description *</label>
            <textarea
              required
              minLength={15}
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Full job responsibilities, shift schedule, benefits, and deployment details..."
              className="input-field text-xs resize-y"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Requirements (one per line)</label>
              <textarea
                rows={3}
                value={form.requirements_text}
                onChange={(e) => setForm({ ...form, requirements_text: e.target.value })}
                placeholder={"Valid Commercial License / Trade Cert\nMinimum 3 years experience"}
                className="input-field text-xs resize-y"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Required Documents (one per line)</label>
              <textarea
                rows={3}
                value={form.required_documents_text}
                onChange={(e) => setForm({ ...form, required_documents_text: e.target.value })}
                placeholder={"Updated Resume / CV\nNational Police Clearance\nValid Passport Copy"}
                className="input-field text-xs resize-y"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-outline text-xs">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary text-xs">
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Publish Vacancy'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
