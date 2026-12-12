import { useEffect, useState } from 'react';
import { Building2, ExternalLink, FileText, Globe2, HelpCircle, Plus, Quote, Save, ShieldCheck, Trash2, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { ALL_COUNTRIES, findCountryByCode } from '../../lib/countries';
import { StatusBadge } from '../common/StatusBadge';
import { EmptyState } from '../common/EmptyState';

function buildRuleFormState(countryCode, travelRules = []) {
  const country = findCountryByCode(countryCode) || ALL_COUNTRIES.find((c) => c.code === 'USA');
  const canonicalCode = country?.code || String(countryCode || 'USA').toUpperCase();
  const existing =
    (travelRules || []).find((r) => String(r.country_code || '').toUpperCase() === canonicalCode) ||
    (travelRules || []).find((r) => {
      const c = String(r.country_code || '').toUpperCase();
      return (canonicalCode === 'ARE' && c === 'UAE') || (canonicalCode === 'GBR' && c === 'UK');
    });

  if (existing) {
    return {
      country_code: canonicalCode,
      country_name: existing.country_name,
      min_passport_validity_months: existing.min_passport_validity_months ?? 6,
      blank_passport_pages_needed: existing.blank_passport_pages_needed ?? 2,
      yellow_fever_required: Boolean(existing.yellow_fever_required),
      police_clearance_required: Boolean(existing.police_clearance_required),
      medical_exam_required: Boolean(existing.medical_exam_required),
      medical_authority: existing.medical_authority || '',
      attestation_required: Boolean(existing.attestation_required),
      processing_time_estimate: existing.processing_time_estimate || '2 - 4 Weeks',
      visa_types_text: (existing.visa_types_available || [])
        .map((v) => `${v.type} | ${v.code}`)
        .join('\n'),
      required_documents_text: (existing.required_documents || []).join('\n'),
      notes: existing.notes || '',
      isExisting: true
    };
  }

  return {
    country_code: canonicalCode,
    country_name: country?.name || canonicalCode,
    min_passport_validity_months: 6,
    blank_passport_pages_needed: 2,
    yellow_fever_required: false,
    police_clearance_required: true,
    medical_exam_required: false,
    medical_authority: '',
    attestation_required: false,
    processing_time_estimate: '2 - 4 Weeks',
    visa_types_text: 'Employment / Work Visa | WORK\nBusiness Visa | BUSINESS',
    required_documents_text:
      'Valid passport with minimum 6 months remaining validity\nNational Police Clearance / Background Check\nSigned Employer Offer / Sponsor Letter',
    notes: '',
    isExisting: false
  };
}

export function AdminOperationsTab({
  mode,
  hiringRequests,
  travelServices,
  travelRules = [],
  partners,
  testimonials,
  faqs = [],
  onRefresh,
  onNotify,
  onInspectDoc
}) {
  const [ruleCountryCode, setRuleCountryCode] = useState('USA');
  const [ruleForm, setRuleForm] = useState(() => buildRuleFormState('USA', travelRules));
  const [savingRule, setSavingRule] = useState(false);

  useEffect(() => {
    setRuleForm(buildRuleFormState(ruleCountryCode, travelRules));
  }, [ruleCountryCode, travelRules]);
  const [partnerForm, setPartnerForm] = useState({ name: '', sector: '', website_url: '' });
  const [partnerLogo, setPartnerLogo] = useState(null);
  const [testimonialForm, setTestimonialForm] = useState({
    author_name: '',
    author_role: '',
    author_location: '',
    quote: '',
    rating: 5
  });
  const [faqForm, setFaqForm] = useState({
    category: 'Passport & Visa Services',
    question: '',
    answer: '',
    display_order: 0
  });

  async function updateHiringStatus(id, status) {
    const adminNotes = window.prompt('Optional admin note for client:', '');
    if (adminNotes === null) return;
    try {
      await api.patch(`/api/admin/hiring-requests/${id}`, {
        status,
        admin_notes: adminNotes || undefined
      });
      onNotify('success', `Expert hiring request marked ${status}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function updateTravelStatus(id, service_status) {
    const adminNotes = window.prompt('Optional travel desk update note:', '');
    if (adminNotes === null) return;
    try {
      await api.patch(`/api/admin/travel-services/${id}`, {
        service_status,
        admin_notes: adminNotes || undefined
      });
      onNotify('success', `Travel service status updated to ${service_status}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function handleSaveTravelRule(e) {
    e.preventDefault();
    setSavingRule(true);
    try {
      const visaTypes = ruleForm.visa_types_text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [typePart, codePart] = line.split('|').map((s) => s.trim());
          return {
            type: typePart,
            code: codePart || typePart.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 16)
          };
        });

      const requiredDocs = ruleForm.required_documents_text
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      await api.post('/api/admin/travel-rules', {
        country_code: ruleForm.country_code,
        country_name: ruleForm.country_name.trim(),
        min_passport_validity_months: Number(ruleForm.min_passport_validity_months || 0),
        blank_passport_pages_needed: Number(ruleForm.blank_passport_pages_needed || 0),
        yellow_fever_required: Boolean(ruleForm.yellow_fever_required),
        police_clearance_required: Boolean(ruleForm.police_clearance_required),
        medical_exam_required: Boolean(ruleForm.medical_exam_required),
        medical_authority: ruleForm.medical_authority.trim() || null,
        attestation_required: Boolean(ruleForm.attestation_required),
        processing_time_estimate: ruleForm.processing_time_estimate.trim() || '2 - 4 Weeks',
        visa_types_available: visaTypes,
        required_documents: requiredDocs,
        notes: ruleForm.notes.trim() || null
      });

      onNotify('success', `Real-time passport & visa rules saved for ${ruleForm.country_name}. Automatic checks updated immediately.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setSavingRule(false);
    }
  }

  async function handleDeleteTravelRule(countryCode) {
    if (!window.confirm(`Remove custom compliance rules for ${countryCode} and revert to the standard international baseline?`)) {
      return;
    }
    try {
      await api.delete(`/api/admin/travel-rules/${countryCode}`);
      onNotify('success', `Custom rules removed for ${countryCode}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function handleAddPartner(e) {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('name', partnerForm.name.trim());
      if (partnerForm.sector) fd.append('sector', partnerForm.sector.trim());
      if (partnerForm.website_url) fd.append('website_url', partnerForm.website_url.trim());
      if (partnerLogo) fd.append('logo', partnerLogo);
      await api.post('/api/admin/partners', fd);
      setPartnerForm({ name: '', sector: '', website_url: '' });
      setPartnerLogo(null);
      onNotify('success', 'Partner published to Landing Page.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function handleDeletePartner(id) {
    try {
      await api.delete(`/api/admin/partners/${id}`);
      onNotify('success', 'Partner removed.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function handleAddTestimonial(e) {
    e.preventDefault();
    try {
      await api.post('/api/admin/testimonials', {
        ...testimonialForm,
        rating: Number(testimonialForm.rating || 5)
      });
      setTestimonialForm({ author_name: '', author_role: '', author_location: '', quote: '', rating: 5 });
      onNotify('success', 'Testimonial published to Landing Page.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function handleDeleteTestimonial(id) {
    try {
      await api.delete(`/api/admin/testimonials/${id}`);
      onNotify('success', 'Testimonial removed.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function handleAddFaq(e) {
    e.preventDefault();
    try {
      await api.post('/api/admin/faqs', {
        ...faqForm,
        display_order: Number(faqForm.display_order || 0)
      });
      setFaqForm({ category: 'Passport & Visa Services', question: '', answer: '', display_order: 0 });
      onNotify('success', 'FAQ published to the FAQ page.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function handleDeleteFaq(id) {
    try {
      await api.delete(`/api/admin/faqs/${id}`);
      onNotify('success', 'FAQ removed.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  if (mode === 'hiring') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-primary">Find an Expert — Employer Requests</h2>
          <p className="text-xs text-muted">Review client talent requirements submitted from the Hiring page.</p>
        </div>

        {hiringRequests.length === 0 ? (
          <EmptyState icon={Users} title="No expert hiring requests yet" description="Employer submissions will show up here immediately." />
        ) : (
          <div className="space-y-3">
            {hiringRequests.map((req) => (
              <div key={req.id} className="card p-4 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-primary">
                        {req.required_role} ({req.number_of_personnel} personnel)
                      </h3>
                      <StatusBadge status={req.status} />
                    </div>
                    <div className="mt-0.5 text-xs text-muted">
                      Client: <strong className="text-primary">{req.client_name}</strong> ({req.client_email} • {req.client_phone})
                    </div>
                    <div className="text-xs text-muted">
                      Location: {req.location} {req.budget_range ? `• Budget: ${req.budget_range}` : ''}
                    </div>
                  </div>
                  <select
                    value={req.status}
                    onChange={(e) => updateHiringStatus(req.id, e.target.value)}
                    className="input-field w-auto py-1.5 text-xs"
                  >
                    <option value="pending">Pending</option>
                    <option value="under_review">Under Review</option>
                    <option value="assigned">Assigned</option>
                    <option value="fulfilled">Fulfilled</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <p className="rounded-lg border border-subtle bg-main p-3 text-xs text-primary">{req.project_description}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (mode === 'travel') {
    const dedupedTravelRules = (() => {
      const byCanonical = new Map();
      for (const r of travelRules) {
        const raw = String(r.country_code || '').toUpperCase();
        const canonical = raw === 'UAE' ? 'ARE' : raw === 'UK' ? 'GBR' : raw;
        if (!byCanonical.has(canonical) || raw === canonical) {
          byCanonical.set(canonical, { ...r, canonicalCode: canonical });
        }
      }
      return Array.from(byCanonical.values());
    })();
    const configuredCodes = new Set(dedupedTravelRules.map((r) => r.canonicalCode));

    return (
      <div className="space-y-6">
        {/* Real-Time Passport & Visa Compliance Rules Editor (Powers Automatic Verification) */}
        <div className="card p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-primary">
                <ShieldCheck className="h-4 w-4 text-teal" />
                Real-Time Passport &amp; Visa Compliance Rules ({dedupedTravelRules.length} Countries Configured)
              </h2>
              <p className="text-xs text-muted">
                Update any country&apos;s passport validity, blank pages, medical, or attestation rules manually — changes take effect immediately for automatic passport verification.
              </p>
            </div>
            <select
              value={ruleCountryCode}
              onChange={(e) => setRuleCountryCode(e.target.value)}
              className="input-field w-full sm:w-72 py-2 text-xs"
              aria-label="Select country to configure passport rules"
            >
              {ALL_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code}) {configuredCodes.has(c.code) ? '✓ Configured' : ''}
                </option>
              ))}
            </select>
          </div>

          {dedupedTravelRules.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {dedupedTravelRules.map((r) => {
                const canonicalCode = r.canonicalCode;
                return (
                  <button
                    key={canonicalCode}
                    type="button"
                    onClick={() => setRuleCountryCode(canonicalCode)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      ruleCountryCode === canonicalCode
                        ? 'bg-teal text-white dark:text-[#121212]'
                        : 'border border-subtle bg-main text-muted hover:text-primary'
                    }`}
                  >
                    {canonicalCode} &bull; {r.min_passport_validity_months}mo / {r.blank_passport_pages_needed}pg
                  </button>
                );
              })}
            </div>
          )}

          <form onSubmit={handleSaveTravelRule} className="space-y-4 border-t border-subtle pt-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Country Display Name *</label>
                <input
                  type="text"
                  required
                  value={ruleForm.country_name}
                  onChange={(e) => setRuleForm({ ...ruleForm, country_name: e.target.value })}
                  className="input-field text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Min Passport Validity (Months) *</label>
                <input
                  type="number"
                  min={0}
                  max={36}
                  required
                  value={ruleForm.min_passport_validity_months}
                  onChange={(e) => setRuleForm({ ...ruleForm, min_passport_validity_months: e.target.value })}
                  className="input-field text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Blank Visa Pages Needed *</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  required
                  value={ruleForm.blank_passport_pages_needed}
                  onChange={(e) => setRuleForm({ ...ruleForm, blank_passport_pages_needed: e.target.value })}
                  className="input-field text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Processing Time Estimate *</label>
                <input
                  type="text"
                  required
                  value={ruleForm.processing_time_estimate}
                  onChange={(e) => setRuleForm({ ...ruleForm, processing_time_estimate: e.target.value })}
                  placeholder="e.g. 2 - 4 Weeks"
                  className="input-field text-xs"
                />
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { key: 'police_clearance_required', label: 'Police Clearance Required' },
                { key: 'medical_exam_required', label: 'Medical Exam Required' },
                { key: 'yellow_fever_required', label: 'Yellow Fever Card Required' },
                { key: 'attestation_required', label: 'Document Attestation Required' }
              ].map((toggle) => (
                <label
                  key={toggle.key}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-subtle bg-main px-3 py-2 text-xs text-primary"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(ruleForm[toggle.key])}
                    onChange={(e) => setRuleForm({ ...ruleForm, [toggle.key]: e.target.checked })}
                    className="accent-teal"
                  />
                  <span>{toggle.label}</span>
                </label>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Accredited Medical Authority (optional)</label>
              <input
                type="text"
                value={ruleForm.medical_authority}
                onChange={(e) => setRuleForm({ ...ruleForm, medical_authority: e.target.value })}
                placeholder="e.g. USCIS Civil Surgeon / IRCC Panel Physician / GAMCA"
                className="input-field text-xs"
              />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">
                  Available Visa Types (one per line: Name | CODE)
                </label>
                <textarea
                  rows={4}
                  value={ruleForm.visa_types_text}
                  onChange={(e) => setRuleForm({ ...ruleForm, visa_types_text: e.target.value })}
                  placeholder={"Skilled Worker Visa | SKILLED\nBusiness Visitor | BUSINESS"}
                  className="input-field text-xs resize-y"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">
                  Required Documents (one per line)
                </label>
                <textarea
                  rows={4}
                  value={ruleForm.required_documents_text}
                  onChange={(e) => setRuleForm({ ...ruleForm, required_documents_text: e.target.value })}
                  placeholder={"Valid passport with 6+ months validity\nPolice Clearance Certificate"}
                  className="input-field text-xs resize-y"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Compliance Notes &amp; Embassy Guidance</label>
              <textarea
                rows={2}
                value={ruleForm.notes}
                onChange={(e) => setRuleForm({ ...ruleForm, notes: e.target.value })}
                placeholder="Important country-specific notes displayed to users during passport & visa checks..."
                className="input-field text-xs resize-y"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {ruleForm.isExisting ? (
                <button
                  type="button"
                  onClick={() => handleDeleteTravelRule(ruleForm.country_code)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-coral/40 px-3 py-1.5 text-xs font-semibold text-coral hover:bg-coral-soft transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Revert {ruleForm.country_code} to Baseline
                </button>
              ) : (
                <span className="text-[11px] text-muted">
                  Creating custom verified rules for {ruleForm.country_name} ({ruleForm.country_code})
                </span>
              )}

              <button type="submit" disabled={savingRule} className="btn-primary text-xs">
                <Save className="h-3.5 w-3.5" />
                {savingRule ? 'Saving Real-Time Rules...' : 'Save Real-Time Passport Rules'}
              </button>
            </div>
          </form>
        </div>

        {/* User Passport & Visa Support Cases */}
        <div className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-primary">Passport &amp; Visa Support Requests</h2>
          <p className="text-xs text-muted">Track and update candidate passport verification, visa processing, and attestation cases.</p>
        </div>

        {travelServices.length === 0 ? (
          <EmptyState icon={Globe2} title="No travel or visa requests yet" description="Requests submitted from the Passport & Visa Support Hub appear here." />
        ) : (
          <div className="space-y-3">
            {travelServices.map((svc) => (
              <div key={svc.id} className="card p-4 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-primary">
                        {svc.applicant_name} — {svc.service_type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                      </h3>
                      <StatusBadge status={svc.service_status} />
                      <StatusBadge status={svc.payment_status} />
                    </div>
                    <div className="mt-0.5 text-xs text-muted">
                      {svc.email} &bull; {svc.phone_number} &bull; Destination: {svc.destination_country || 'Unspecified'}
                      {svc.passport_number ? ` • Passport: ${svc.passport_number}` : ''}
                    </div>
                  </div>

                  <select
                    value={svc.service_status}
                    onChange={(e) => updateTravelStatus(svc.id, e.target.value)}
                    className="input-field w-auto py-1.5 text-xs"
                  >
                    <option value="submitted">Submitted</option>
                    <option value="under_review">Under Review</option>
                    <option value="document_verification">Document Verification</option>
                    <option value="embassy_processing">Embassy Processing</option>
                    <option value="ready_for_collection">Ready for Collection</option>
                    <option value="completed">Completed</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>

                {(svc.supporting_documents || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(svc.supporting_documents || []).map((doc, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => onInspectDoc(doc.bucket || 'travel-documents', doc.storage_path || doc.file_url)}
                        className="inline-flex items-center gap-1 rounded-md border border-subtle bg-main px-2.5 py-1 text-[11px] text-teal hover:border-teal"
                      >
                        <FileText className="h-3 w-3" />
                        {doc.doc_name}
                        <ExternalLink className="h-2.5 w-2.5" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        </div>
      </div>
    );
  }

  // Landing Page Content (Dynamic Partners, Testimonials & FAQs)
  return (
    <div className="space-y-6">
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="card p-5 space-y-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-primary">
          <Building2 className="h-4 w-4 text-teal" />
          Manage Landing Page Partners
        </h2>
        <form onSubmit={handleAddPartner} className="space-y-3">
          <input
            type="text"
            required
            value={partnerForm.name}
            onChange={(e) => setPartnerForm({ ...partnerForm, name: e.target.value })}
            placeholder="Partner Organization Name *"
            className="input-field text-xs"
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={partnerForm.sector}
              onChange={(e) => setPartnerForm({ ...partnerForm, sector: e.target.value })}
              placeholder="Industry Sector"
              className="input-field text-xs"
            />
            <input
              type="url"
              value={partnerForm.website_url}
              onChange={(e) => setPartnerForm({ ...partnerForm, website_url: e.target.value })}
              placeholder="https://partner.com"
              className="input-field text-xs"
            />
          </div>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setPartnerLogo(e.target.files?.[0] || null)}
            className="input-field py-1.5 text-xs"
          />
          <button type="submit" className="btn-secondary text-xs">
            <Plus className="h-3.5 w-3.5" />
            Add Partner
          </button>
        </form>

        <div className="space-y-2 border-t border-subtle pt-3">
          {partners.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-lg border border-subtle bg-main px-3 py-2 text-xs">
              <div>
                <div className="font-semibold text-primary">{p.name}</div>
                <div className="text-[11px] text-muted">{p.sector || 'Partner'}</div>
              </div>
              <button type="button" onClick={() => handleDeletePartner(p.id)} className="text-coral hover:opacity-80">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="card p-5 space-y-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-primary">
          <Quote className="h-4 w-4 text-coral" />
          Manage Landing Page Testimonials
        </h2>
        <form onSubmit={handleAddTestimonial} className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              required
              value={testimonialForm.author_name}
              onChange={(e) => setTestimonialForm({ ...testimonialForm, author_name: e.target.value })}
              placeholder="Author Name *"
              className="input-field text-xs"
            />
            <input
              type="text"
              required
              value={testimonialForm.author_role}
              onChange={(e) => setTestimonialForm({ ...testimonialForm, author_role: e.target.value })}
              placeholder="Role / Placement *"
              className="input-field text-xs"
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={testimonialForm.author_location}
              onChange={(e) => setTestimonialForm({ ...testimonialForm, author_location: e.target.value })}
              placeholder="City / Country"
              className="input-field text-xs"
            />
            <input
              type="number"
              min={1}
              max={5}
              value={testimonialForm.rating}
              onChange={(e) => setTestimonialForm({ ...testimonialForm, rating: e.target.value })}
              className="input-field text-xs"
            />
          </div>
          <textarea
            required
            minLength={10}
            rows={2}
            value={testimonialForm.quote}
            onChange={(e) => setTestimonialForm({ ...testimonialForm, quote: e.target.value })}
            placeholder="Verified quote..."
            className="input-field text-xs resize-none"
          />
          <button type="submit" className="btn-primary text-xs">
            <Plus className="h-3.5 w-3.5" />
            Publish Testimonial
          </button>
        </form>

        <div className="space-y-2 border-t border-subtle pt-3">
          {testimonials.map((t) => (
            <div key={t.id} className="flex items-start justify-between gap-2 rounded-lg border border-subtle bg-main px-3 py-2 text-xs">
              <div>
                <div className="font-semibold text-primary">{t.author_name} ({t.author_role})</div>
                <div className="text-[11px] text-muted line-clamp-2">{t.quote}</div>
              </div>
              <button type="button" onClick={() => handleDeleteTestimonial(t.id)} className="text-coral hover:opacity-80 shrink-0">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>

    <div className="card p-5 space-y-4">
      <h2 className="flex items-center gap-2 text-sm font-bold text-primary">
        <HelpCircle className="h-4 w-4 text-teal" />
        Manage FAQs ({faqs.length})
      </h2>
      <form onSubmit={handleAddFaq} className="grid gap-3 md:grid-cols-12">
        <div className="md:col-span-4">
          <input
            type="text"
            required
            value={faqForm.category}
            onChange={(e) => setFaqForm({ ...faqForm, category: e.target.value })}
            placeholder="Category *"
            className="input-field text-xs"
          />
        </div>
        <div className="md:col-span-6">
          <input
            type="text"
            required
            minLength={5}
            value={faqForm.question}
            onChange={(e) => setFaqForm({ ...faqForm, question: e.target.value })}
            placeholder="Frequently Asked Question *"
            className="input-field text-xs"
          />
        </div>
        <div className="md:col-span-2">
          <input
            type="number"
            value={faqForm.display_order}
            onChange={(e) => setFaqForm({ ...faqForm, display_order: e.target.value })}
            placeholder="Order"
            className="input-field text-xs"
          />
        </div>
        <div className="md:col-span-10">
          <textarea
            required
            minLength={10}
            rows={2}
            value={faqForm.answer}
            onChange={(e) => setFaqForm({ ...faqForm, answer: e.target.value })}
            placeholder="Detailed answer..."
            className="input-field text-xs resize-none"
          />
        </div>
        <div className="md:col-span-2 flex items-end">
          <button type="submit" className="btn-secondary w-full text-xs">
            <Plus className="h-3.5 w-3.5" />
            Add FAQ
          </button>
        </div>
      </form>

      <div className="space-y-2 border-t border-subtle pt-3">
        {faqs.map((f) => (
          <div key={f.id} className="flex items-start justify-between gap-2 rounded-lg border border-subtle bg-main px-3 py-2 text-xs">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-teal">{f.category}</span>
              <div className="font-semibold text-primary">{f.question}</div>
              <div className="text-[11px] text-muted line-clamp-2">{f.answer}</div>
            </div>
            <button type="button" onClick={() => handleDeleteFaq(f.id)} className="text-coral hover:opacity-80 shrink-0">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
    </div>
  );
}
