import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Briefcase,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileUp,
  Globe2,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  User,
  Users
} from 'lucide-react';
import { api } from '../lib/api';
import { wsClient } from '../lib/wsClient';
import {
  ALL_COUNTRIES,
  GLOBAL_ACADEMIC_LEVELS,
  PREFERRED_COUNTRY_ANY,
  applyCountryDialCode,
  buildCountryComplianceRule,
  isDialCodeOnly,
  normalizeCountryName,
  normalizePreferredCountry
} from '../lib/countries';
import { useAuthStore } from '../store/useAuthStore';
import { useNotificationStore } from '../store/useNotificationStore';
import { StatusBadge } from '../components/common/StatusBadge';
import { EmptyState } from '../components/common/EmptyState';

const TRAVEL_SERVICE_TYPES = [
  { value: 'verify_passport', label: 'Verify Passport Status & Compliance' },
  { value: 'help_get_passport', label: 'Passport Application Assistance' },
  { value: 'acquire_visa', label: 'Work / Travel Visa Acquisition' },
  { value: 'travel_documents', label: 'Travel Documents & Clearance Prep' },
  { value: 'document_attestation', label: 'Apostille & Embassy Document Attestation' }
];

export function ProfilePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'summary';
  const { user, setUser, refreshProfile } = useAuthStore();
  const fetchNotifications = useNotificationStore((s) => s.fetchNotifications);

  const [notice, setNotice] = useState({ type: '', text: '' });
  const [saving, setSaving] = useState(false);

  // Summary form state
  const [profileForm, setProfileForm] = useState({
    full_name: '',
    phone_number: '',
    country: 'United States',
    bio: '',
    academic_level: '',
    experience_years: 0,
    skills_text: '',
    certifications_text: '',
    passport_number: '',
    passport_validity: ''
  });

  // Preferences state
  const [categories, setCategories] = useState([]);
  const [prefForm, setPrefForm] = useState({
    target_region: PREFERRED_COUNTRY_ANY,
    preferred_city: '',
    preferred_category_ids: [],
    preferred_roles_text: ''
  });

  // Qualification upload & KYC state
  const [qualLabel, setQualLabel] = useState('');
  const [qualType, setQualType] = useState('certificate');
  const [qualFile, setQualFile] = useState(null);
  const [kycIdType, setKycIdType] = useState('National ID');
  const [kycIdNumber, setKycIdNumber] = useState('');
  const [kycFiles, setKycFiles] = useState([]);

  // Applications & Employer Hiring Requests state
  const [applications, setApplications] = useState([]);
  const [myHiringRequests, setMyHiringRequests] = useState([]);

  // Travel & Visa Hub state
  const [travelRules, setTravelRules] = useState([]);
  const [selectedCountryCode, setSelectedCountryCode] = useState('USA');
  const [travelServices, setTravelServices] = useState([]);
  const [travelFiles, setTravelFiles] = useState([]);
  const [travelForm, setTravelForm] = useState({
    service_type: 'acquire_visa',
    destination_country: 'United States',
    passport_number: '',
    travel_purpose: 'Skilled Employment',
    intended_travel_date: '',
    notes: ''
  });

  const isApplicant = user?.role === 'applicant';
  const isEmployer = user?.role === 'employer';

  useEffect(() => {
    refreshProfile();
    api.get('/api/jobs/categories').then((res) => setCategories(res.categories || [])).catch(() => {});
    api.get('/api/travel/rules').then((res) => {
      setTravelRules(res.rules || []);
    }).catch(() => {});
    api.get('/api/travel/services/mine').then((res) => setTravelServices(res.services || [])).catch(() => {});

    const unsubs = [
      wsClient.on('travel:updated', () => {
        api.get('/api/travel/services/mine').then((res) => setTravelServices(res.services || [])).catch(() => {});
      }),
      wsClient.on('travel_rules:updated', () => {
        api.get('/api/travel/rules').then((res) => setTravelRules(res.rules || [])).catch(() => {});
      }),
      wsClient.on('application:updated', () => {
        if (useAuthStore.getState().user?.role === 'applicant') {
          api.get('/api/applications/mine').then((res) => setApplications(res.applications || [])).catch(() => {});
        }
      })
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [refreshProfile]);

  useEffect(() => {
    if (isApplicant) {
      api.get('/api/applications/mine').then((res) => setApplications(res.applications || [])).catch(() => {});
    }
    if (isEmployer) {
      api.get('/api/hiring/requests/mine').then((res) => setMyHiringRequests(res.requests || [])).catch(() => {});
    }
  }, [isApplicant, isEmployer]);

  useEffect(() => {
    if (!user) return;
    setProfileForm({
      full_name: user.full_name || '',
      phone_number: user.phone_number || '',
      country: normalizeCountryName(user.country, 'United States'),
      bio: user.bio || '',
      academic_level: user.academic_level || '',
      experience_years: user.experience_years || 0,
      skills_text: (user.skills || []).join(', '),
      certifications_text: (user.certifications || []).join(', '),
      passport_number: user.passport_number || '',
      passport_validity: user.passport_validity || ''
    });
    setPrefForm({
      target_region: normalizePreferredCountry(user.target_region),
      preferred_city: user.preferred_city || '',
      preferred_category_ids: user.preferred_category_ids || [],
      preferred_roles_text: (user.preferred_roles || []).join(', ')
    });
    setTravelForm((prev) => ({
      ...prev,
      passport_number: prev.passport_number || user.passport_number || ''
    }));
  }, [user]);

  function setTab(tab) {
    setNotice({ type: '', text: '' });
    setSearchParams({ tab });
  }

  function showSuccess(text) {
    setNotice({ type: 'success', text });
  }

  function showError(text) {
    setNotice({ type: 'error', text });
  }

  async function handleSaveSummary(e) {
    e.preventDefault();
    setSaving(true);
    setNotice({ type: '', text: '' });
    try {
      const cleanedPhone = profileForm.phone_number?.trim() || '';
      const res = await api.put('/api/profile', {
        full_name: profileForm.full_name,
        phone_number: cleanedPhone && !isDialCodeOnly(cleanedPhone) ? cleanedPhone : null,
        country: profileForm.country || null,
        bio: profileForm.bio || null,
        academic_level: profileForm.academic_level || null,
        experience_years: Number(profileForm.experience_years || 0),
        skills: profileForm.skills_text.split(',').map((s) => s.trim()).filter(Boolean),
        certifications: profileForm.certifications_text.split(',').map((s) => s.trim()).filter(Boolean),
        passport_number: profileForm.passport_number || null,
        passport_validity: profileForm.passport_validity || null
      });
      setUser(res.profile);
      fetchNotifications();
      showSuccess('Profile summary updated and saved.');
    } catch (err) {
      showError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadQualification(e) {
    e.preventDefault();
    if (!qualFile) return;
    setSaving(true);
    setNotice({ type: '', text: '' });
    try {
      const fd = new FormData();
      fd.append('doc_label', qualLabel.trim() || qualFile.name);
      fd.append('doc_type', qualType);
      fd.append('file', qualFile);
      const res = await api.post('/api/profile/documents/qualification', fd);
      setUser(res.profile);
      fetchNotifications();
      setQualLabel('');
      setQualFile(null);
      showSuccess('Qualification document uploaded successfully.');
    } catch (err) {
      showError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteQualification(storagePath) {
    try {
      const res = await api.delete('/api/profile/documents/qualification', { storage_path: storagePath });
      setUser(res.profile);
      showSuccess('Document removed.');
    } catch (err) {
      showError(err.message);
    }
  }

  async function handleSubmitKyc(e) {
    e.preventDefault();
    if (kycFiles.length === 0) return;
    setSaving(true);
    setNotice({ type: '', text: '' });
    try {
      const fd = new FormData();
      fd.append('id_type', kycIdType);
      fd.append('id_number', kycIdNumber.trim());
      for (const file of kycFiles) {
        fd.append('kyc_document', file);
      }
      const res = await api.post('/api/profile/kyc', fd);
      setUser(res.profile);
      fetchNotifications();
      setKycFiles([]);
      showSuccess('KYC documents submitted for Administrator verification.');
    } catch (err) {
      showError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function openSignedDocument(bucket, storagePath) {
    try {
      const res = await api.post('/api/profile/documents/sign', { bucket, storage_path: storagePath });
      window.open(res.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showError(err.message);
    }
  }

  async function handleSavePreferences(e) {
    e.preventDefault();
    setSaving(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await api.put('/api/profile/preferences', {
        target_region: prefForm.target_region,
        preferred_city: prefForm.preferred_city || null,
        preferred_category_ids: prefForm.preferred_category_ids,
        preferred_roles: prefForm.preferred_roles_text.split(',').map((s) => s.trim()).filter(Boolean)
      });
      setUser(res.profile);
      fetchNotifications();
      showSuccess('Job preferences saved! You will now be notified automatically when new vacancies match your selected categories.');
    } catch (err) {
      showError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function toggleCategoryPref(catId) {
    setPrefForm((prev) => {
      const exists = prev.preferred_category_ids.includes(catId);
      return {
        ...prev,
        preferred_category_ids: exists
          ? prev.preferred_category_ids.filter((id) => id !== catId)
          : [...prev.preferred_category_ids, catId]
      };
    });
  }

  async function handleAcceptInterview(interviewId) {
    try {
      await api.post(`/api/interviews/${interviewId}/accept`);
      const res = await api.get('/api/applications/mine');
      setApplications(res.applications || []);
      showSuccess('Interview invitation accepted! Please prepare all listed documents for the interview date.');
    } catch (err) {
      showError(err.message);
    }
  }

  async function handleSubmitTravelService(e) {
    e.preventDefault();
    setSaving(true);
    setNotice({ type: '', text: '' });
    try {
      const fd = new FormData();
      Object.entries(travelForm).forEach(([k, v]) => {
        if (v) fd.append(k, v);
      });
      for (const file of travelFiles) {
        fd.append('documents', file);
      }
      const res = await api.post('/api/travel/services', fd);
      setTravelServices((prev) => [res.service, ...prev]);
      setTravelFiles([]);
      setTravelForm((prev) => ({ ...prev, notes: '' }));
      showSuccess('Passport & Visa Support request submitted successfully.');
    } catch (err) {
      showError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const dedupedTravelRules = useMemo(() => {
    const byCanonical = new Map();
    for (const rule of travelRules) {
      const raw = String(rule.country_code || '').toUpperCase();
      const canonical = raw === 'UAE' ? 'ARE' : raw === 'UK' ? 'GBR' : raw;
      if (!byCanonical.has(canonical) || raw === canonical) {
        byCanonical.set(canonical, { ...rule, canonicalCode: canonical });
      }
    }
    return Array.from(byCanonical.values());
  }, [travelRules]);

  const activeRule = buildCountryComplianceRule(selectedCountryCode, dedupedTravelRules);

  const tabs = isApplicant
    ? [
        { id: 'summary', label: 'Profile & KYC', icon: User },
        { id: 'preferences', label: 'Job Preferences', icon: SlidersHorizontal },
        { id: 'applications', label: `Applications (${applications.length})`, icon: FileCheck2 },
        { id: 'travel', label: 'Passport & Visa Hub', icon: Globe2 }
      ]
    : isEmployer
      ? [
          { id: 'summary', label: 'Company Profile & KYC', icon: User },
          { id: 'hiring', label: `My Hiring Requests (${myHiringRequests.length})`, icon: Users },
          { id: 'travel', label: 'Passport & Visa Hub', icon: Globe2 }
        ]
      : [
          { id: 'summary', label: 'Profile & KYC', icon: User },
          { id: 'travel', label: 'Passport & Visa Hub', icon: Globe2 }
        ];

  const resolvedTab = tabs.some((t) => t.id === activeTab) ? activeTab : 'summary';

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6">
      {/* Header Banner */}
      <div className="card mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold text-primary">{user?.full_name || 'Account Profile'}</h1>
            <StatusBadge status={user?.role} />
            <StatusBadge status={user?.kyc_status || 'unverified'} prefix="KYC" />
          </div>
          <p className="mt-1 text-xs text-muted">
            {user?.email} &bull; {user?.country || 'United States'} {user?.phone_number ? `• ${user.phone_number}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  resolvedTab === tab.id
                    ? 'bg-teal text-white dark:text-[#121212]'
                    : 'border border-subtle bg-main text-muted hover:text-primary'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice.text && (
        <div
          className={`mb-5 rounded-xl border px-4 py-3 text-xs ${
            notice.type === 'success'
              ? 'border-teal/30 bg-teal-soft text-teal'
              : 'border-coral/40 bg-coral-soft text-coral'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* TAB 1: Profile Summary & KYC Verification Handler */}
      {resolvedTab === 'summary' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-6">
            <form onSubmit={handleSaveSummary} className="card p-6 space-y-4">
              <h2 className="text-sm font-bold text-primary">Profile Summary &amp; Credentials</h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={profileForm.full_name}
                    onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Phone Number</label>
                  <input
                    type="tel"
                    value={profileForm.phone_number}
                    onChange={(e) => setProfileForm({ ...profileForm, phone_number: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Country *</label>
                  <select
                    required
                    value={profileForm.country}
                    onChange={(e) => {
                      const nextCountry = e.target.value;
                      setProfileForm((prev) => ({
                        ...prev,
                        country: nextCountry,
                        phone_number: applyCountryDialCode(prev.phone_number, nextCountry, prev.country)
                      }));
                    }}
                    className="input-field"
                  >
                    {ALL_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.name}>
                        {c.name} ({c.dialCode})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Education Level</label>
                  <select
                    value={profileForm.academic_level}
                    onChange={(e) => setProfileForm({ ...profileForm, academic_level: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Select education level</option>
                    {profileForm.academic_level && !GLOBAL_ACADEMIC_LEVELS.includes(profileForm.academic_level) && (
                      <option value={profileForm.academic_level}>{profileForm.academic_level}</option>
                    )}
                    {GLOBAL_ACADEMIC_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>{lvl}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Years of Experience</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={profileForm.experience_years}
                    onChange={(e) => setProfileForm({ ...profileForm, experience_years: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Passport Number</label>
                  <input
                    type="text"
                    value={profileForm.passport_number}
                    onChange={(e) => setProfileForm({ ...profileForm, passport_number: e.target.value })}
                    placeholder="Optional"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Passport Expiry Date</label>
                  <input
                    type="date"
                    value={profileForm.passport_validity}
                    onChange={(e) => setProfileForm({ ...profileForm, passport_validity: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Professional Summary / Bio</label>
                <textarea
                  rows={3}
                  value={profileForm.bio}
                  onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                  placeholder="Summarize your core trade skills, career background, and availability..."
                  className="input-field resize-y"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Skills (comma-separated)</label>
                  <input
                    type="text"
                    value={profileForm.skills_text}
                    onChange={(e) => setProfileForm({ ...profileForm, skills_text: e.target.value })}
                    placeholder="Diesel Diagnostics, HVAC, Class CE Driving"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Certifications (comma-separated)</label>
                  <input
                    type="text"
                    value={profileForm.certifications_text}
                    onChange={(e) => setProfileForm({ ...profileForm, certifications_text: e.target.value })}
                    placeholder="OSHA, CompTIA, ASE, AWS, First Aid"
                    className="input-field"
                  />
                </div>
              </div>

              <button type="submit" disabled={saving} className="btn-secondary text-xs">
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Profile Summary'}
              </button>
            </form>

            {/* Qualification Documents */}
            <div className="card p-6 space-y-4">
              <h2 className="text-sm font-bold text-primary">Uploaded Qualification Documents</h2>
              <form onSubmit={handleUploadQualification} className="grid gap-3 sm:grid-cols-12 items-end">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-muted">Document Label</label>
                  <input
                    type="text"
                    value={qualLabel}
                    onChange={(e) => setQualLabel(e.target.value)}
                    placeholder="e.g. Updated Resume / Degree Diploma"
                    className="input-field py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] font-medium text-muted">Type</label>
                  <select
                    value={qualType}
                    onChange={(e) => setQualType(e.target.value)}
                    className="input-field py-2 text-xs"
                  >
                    <option value="cv">CV / Resume</option>
                    <option value="certificate">Academic / Trade Cert</option>
                    <option value="license">License / Clearance</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] font-medium text-muted">File *</label>
                  <input
                    type="file"
                    required
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                    onChange={(e) => setQualFile(e.target.files?.[0] || null)}
                    className="input-field py-1.5 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button type="submit" disabled={saving || !qualFile} className="btn-primary w-full py-2 text-xs">
                    Upload
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {(user?.qualification_documents || []).length === 0 ? (
                  <p className="text-xs text-muted">No qualification documents uploaded yet.</p>
                ) : (
                  (user?.qualification_documents || []).map((doc) => (
                    <div
                      key={doc.storage_path}
                      className="flex items-center justify-between gap-2 rounded-lg border border-subtle bg-main px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-primary">{doc.doc_name}</div>
                        <div className="text-[10px] text-muted">{doc.doc_type || 'document'}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openSignedDocument(doc.bucket || 'qualification-documents', doc.storage_path)}
                          className="inline-flex items-center gap-1 text-teal hover:underline"
                        >
                          View <ExternalLink className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteQualification(doc.storage_path)}
                          className="text-coral hover:opacity-80"
                          aria-label="Delete document"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right Column: KYC Verification Handler */}
          <div className="lg:col-span-5">
            <div className="card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-primary">
                  {user?.kyc_status === 'verified' ? (
                    <ShieldCheck className="h-4 w-4 text-teal" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-coral" />
                  )}
                  Profile KYC Verification
                </h2>
                <StatusBadge status={user?.kyc_status || 'unverified'} />
              </div>

              <p className="text-xs leading-relaxed text-muted">
                Verify your identity by uploading a clear copy of your National ID or Passport bio page.
                Verified profiles receive priority screening from employers and administrators.
              </p>

              {user?.kyc_status === 'rejected' && user?.kyc_rejection_reason && (
                <div className="rounded-lg border border-coral/40 bg-coral-soft p-3 text-xs text-coral">
                  <strong>Rejection Reason:</strong> {user.kyc_rejection_reason}
                </div>
              )}

              {user?.kyc_status === 'verified' ? (
                <div className="rounded-xl border border-teal/30 bg-teal-soft p-4 text-xs text-teal">
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle2 className="h-4 w-4" />
                    Identity Verified
                  </div>
                  <p className="mt-1 text-primary">
                    Your KYC documents were verified on{' '}
                    {user.kyc_verified_at ? new Date(user.kyc_verified_at).toLocaleDateString() : 'file'}.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmitKyc} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Document Type</label>
                    <select
                      value={kycIdType}
                      onChange={(e) => setKycIdType(e.target.value)}
                      className="input-field text-xs"
                    >
                      <option value="National ID">National ID Card</option>
                      <option value="Passport Biodata Page">Passport Biodata Page</option>
                      <option value="Alien / Resident Permit">Alien / Resident Permit</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">ID / Passport Number</label>
                    <input
                      type="text"
                      value={kycIdNumber}
                      onChange={(e) => setKycIdNumber(e.target.value)}
                      placeholder="Enter ID or Passport number"
                      className="input-field text-xs"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">
                      Upload Front/Back ID or Passport Scan + Selfie *
                    </label>
                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-subtle bg-main px-4 py-4 text-xs text-muted hover:border-teal transition">
                      <FileUp className="h-4 w-4 text-teal" />
                      <span>
                        {kycFiles.length > 0
                          ? `${kycFiles.length} KYC file(s) ready`
                          : 'Click to attach PDF, JPG, or PNG'}
                      </span>
                      <input
                        type="file"
                        multiple
                        required
                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                        onChange={(e) => setKycFiles(Array.from(e.target.files || []))}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <button type="submit" disabled={saving || kycFiles.length === 0} className="btn-primary w-full text-xs">
                    {saving ? 'Uploading KYC...' : 'Submit KYC for Verification'}
                  </button>
                </form>
              )}

              {(user?.kyc_documents || []).length > 0 && (
                <div className="border-t border-subtle pt-3 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Submitted KYC Files
                  </div>
                  {(user?.kyc_documents || []).map((doc) => (
                    <div
                      key={doc.storage_path}
                      className="flex items-center justify-between rounded-lg border border-subtle bg-main px-3 py-2 text-xs"
                    >
                      <span className="truncate text-primary">{doc.doc_name}</span>
                      <button
                        type="button"
                        onClick={() => openSignedDocument('kyc-documents', doc.storage_path)}
                        className="text-teal hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        View <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Job Preference Settings (Applicants Only) */}
      {resolvedTab === 'preferences' && isApplicant && (
        <form onSubmit={handleSavePreferences} className="card max-w-3xl p-6 space-y-5">
          <div>
            <h2 className="text-sm font-bold text-primary">Job Preference Settings</h2>
            <p className="mt-1 text-xs text-muted">
              Set your preferred region, city, job categories, and target roles to power personalized job
              matching and instant vacancy alerts on your Dashboard.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-primary">Preferred Country of Work</label>
              <select
                value={prefForm.target_region}
                onChange={(e) => setPrefForm({ ...prefForm, target_region: e.target.value })}
                className="input-field"
              >
                <option value={PREFERRED_COUNTRY_ANY}>{PREFERRED_COUNTRY_ANY}</option>
                {ALL_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-primary">Preferred City / Location</label>
              <input
                type="text"
                value={prefForm.preferred_city}
                onChange={(e) => setPrefForm({ ...prefForm, preferred_city: e.target.value })}
                placeholder="e.g. New York, London, Dubai, Sydney"
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-medium text-primary">Preferred Job Categories</label>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {categories.map((cat) => {
                const checked = prefForm.preferred_category_ids.includes(cat.id);
                return (
                  <label
                    key={cat.id}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition ${
                      checked ? 'border-teal bg-teal-soft/60' : 'border-subtle bg-main hover:border-teal/50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCategoryPref(cat.id)}
                      className="mt-0.5 accent-teal"
                    />
                    <div>
                      <div className="text-xs font-semibold text-primary">{cat.category_name}</div>
                      <div className="text-[11px] text-muted line-clamp-2">{cat.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-primary">
              Preferred Job Roles / Titles (comma-separated)
            </label>
            <input
              type="text"
              value={prefForm.preferred_roles_text}
              onChange={(e) => setPrefForm({ ...prefForm, preferred_roles_text: e.target.value })}
              placeholder="e.g. Fleet Driver, Diesel Mechanic, SIRA Guard, HVAC Technician"
              className="input-field"
            />
          </div>

          <button type="submit" disabled={saving} className="btn-primary text-xs">
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving Preferences...' : 'Save Job Preferences'}
          </button>
        </form>
      )}

      {/* TAB 3: Job Applications & Scheduled Interviews (Applicants Only) */}
      {resolvedTab === 'applications' && isApplicant && (
        <div className="space-y-4">
          {applications.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              title="No job applications submitted yet"
              description="Browse live opportunities on your Dashboard and submit your application."
            />
          ) : (
            applications.map((app) => (
              <div key={app.id} className="card p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-primary">{app.jobs?.title || 'Job Vacancy'}</h3>
                    <div className="mt-0.5 text-xs text-muted">
                      {app.jobs?.location} ({app.jobs?.target_country}) &bull; Applied{' '}
                      {new Date(app.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <StatusBadge status={app.status} />
                </div>

                {app.admin_notes && (
                  <div className="rounded-lg border border-subtle bg-main p-3 text-xs text-muted">
                    <strong className="text-primary">Admin Review Note:</strong> {app.admin_notes}
                  </div>
                )}

                {Array.isArray(app.interviews) && app.interviews.length > 0 && (
                  <div className="space-y-2 border-t border-subtle pt-3">
                    <div className="text-xs font-bold text-teal">Interview Schedule &amp; Required Documents</div>
                    {app.interviews.map((iv) => (
                      <div key={iv.id} className="rounded-xl border border-teal/30 bg-main p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-primary">
                            {new Date(iv.scheduled_date).toLocaleString()} &bull; {iv.interview_type}
                          </div>
                          <StatusBadge status={iv.status} />
                        </div>
                        <div className="text-xs text-muted">Venue / Link: <strong className="text-primary">{iv.location_or_link}</strong></div>
                        {Array.isArray(iv.required_documents_checklist) && iv.required_documents_checklist.length > 0 && (
                          <div>
                            <div className="text-[11px] font-semibold text-coral">Required Documents on Interview Date:</div>
                            <ul className="mt-1 list-disc pl-4 text-xs text-primary">
                              {iv.required_documents_checklist.map((doc, i) => (
                                <li key={i}>{doc}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {!iv.user_accepted && iv.status === 'scheduled' && (
                          <button
                            type="button"
                            onClick={() => handleAcceptInterview(iv.id)}
                            className="btn-secondary py-1.5 text-xs"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Accept Interview
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* EMPLOYER TAB: My Submitted Expert Hiring Requests */}
      {resolvedTab === 'hiring' && isEmployer && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-primary">My Expert Hiring Requests</h2>
              <p className="text-xs text-muted">Track the status of your submitted staffing and talent requests.</p>
            </div>
            <Link to="/hiring" className="btn-primary text-xs">
              <Users className="h-3.5 w-3.5" />
              Submit New Expert Request
            </Link>
          </div>
          {myHiringRequests.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No hiring requests submitted yet"
              description="Use Find an Expert to submit your staffing requirements to our recruitment team."
              action={
                <Link to="/hiring" className="btn-secondary text-xs">
                  Go to Find an Expert
                </Link>
              }
            />
          ) : (
            myHiringRequests.map((req) => (
              <div key={req.id} className="card p-5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-primary">
                      {req.required_role} ({req.number_of_personnel} personnel)
                    </h3>
                    <div className="text-xs text-muted">
                      {req.location} &bull; Submitted {new Date(req.created_at).toLocaleDateString()}
                      {req.budget_range ? ` • Budget: ${req.budget_range}` : ''}
                    </div>
                  </div>
                  <StatusBadge status={req.status} />
                </div>
                <p className="text-xs text-muted">{req.project_description}</p>
                {req.admin_notes && (
                  <div className="rounded-lg border border-subtle bg-main p-3 text-xs text-muted">
                    <strong className="text-primary">Recruitment Team Update:</strong> {req.admin_notes}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 4: Passport & Visa Support Hub */}
      {resolvedTab === 'travel' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Country Compliance Rules Browser */}
          <div className="lg:col-span-7 space-y-4">
            <div className="card p-5 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-bold text-primary">Destination Passport &amp; Visa Compliance Rules</h2>
                  <p className="text-xs text-muted">Check real-time entry requirements for any country in the world</p>
                </div>
                <select
                  value={selectedCountryCode}
                  onChange={(e) => {
                    const code = e.target.value;
                    setSelectedCountryCode(code);
                    const resolved = buildCountryComplianceRule(code, travelRules);
                    setTravelForm((prev) => ({ ...prev, destination_country: resolved.country_name }));
                  }}
                  className="input-field w-full sm:w-64 py-2 text-xs"
                  aria-label="Select any destination country"
                >
                  {ALL_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>

              {dedupedTravelRules.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {dedupedTravelRules.map((rule) => {
                    const canonicalCode = rule.canonicalCode;
                    return (
                      <button
                        key={canonicalCode}
                        type="button"
                        onClick={() => {
                          setSelectedCountryCode(canonicalCode);
                          setTravelForm((prev) => ({
                            ...prev,
                            destination_country: normalizeCountryName(rule.country_name, prev.destination_country)
                          }));
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                          activeRule.country_code === canonicalCode
                            ? 'bg-teal text-white dark:text-[#121212]'
                            : 'border border-subtle bg-main text-muted hover:text-primary'
                        }`}
                      >
                        {canonicalCode}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="rounded-xl border border-subtle bg-main p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-primary">{activeRule.country_name}</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        activeRule.isVerifiedRule
                          ? 'bg-teal-soft text-teal'
                          : 'border border-subtle bg-surface text-muted'
                      }`}
                    >
                      {activeRule.isVerifiedRule ? 'Verified Rules' : 'International Baseline'}
                    </span>
                  </div>
                  <span className="rounded-full bg-teal-soft px-2.5 py-0.5 text-[11px] font-semibold text-teal">
                    Est. {activeRule.processing_time_estimate}
                  </span>
                </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                    <div className="rounded-lg bg-surface p-2.5">
                      <div className="text-[10px] text-muted">Min Passport Validity</div>
                      <div className="font-bold text-primary">{activeRule.min_passport_validity_months} Months</div>
                    </div>
                    <div className="rounded-lg bg-surface p-2.5">
                      <div className="text-[10px] text-muted">Police Clearance</div>
                      <div className="font-bold text-primary">{activeRule.police_clearance_required ? 'Required' : 'Optional'}</div>
                    </div>
                    <div className="rounded-lg bg-surface p-2.5">
                      <div className="text-[10px] text-muted">Medical Exam</div>
                      <div className="font-bold text-primary">{activeRule.medical_exam_required ? 'Required' : 'No'}</div>
                    </div>
                    <div className="rounded-lg bg-surface p-2.5">
                      <div className="text-[10px] text-muted">Attestation</div>
                      <div className="font-bold text-primary">{activeRule.attestation_required ? 'Required' : 'No'}</div>
                    </div>
                  </div>

                  {activeRule.medical_authority && (
                    <div className="text-xs text-muted">
                      Medical Authority: <strong className="text-primary">{activeRule.medical_authority}</strong>
                    </div>
                  )}

                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Required Documents</div>
                    <ul className="mt-1.5 space-y-1 text-xs text-primary">
                      {(activeRule.required_documents || []).map((doc, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
                          <span>{doc}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {activeRule.notes && (
                    <p className="rounded-lg bg-surface p-3 text-xs text-muted">{activeRule.notes}</p>
                  )}
                </div>
            </div>

            {/* User's Travel Service Requests */}
            <div className="card p-5 space-y-3">
              <h2 className="text-sm font-bold text-primary">My Passport &amp; Visa Service Requests</h2>
              {travelServices.length === 0 ? (
                <p className="text-xs text-muted">No travel or passport support requests submitted yet.</p>
              ) : (
                travelServices.map((svc) => (
                  <div key={svc.id} className="rounded-xl border border-subtle bg-main p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-primary">
                        {svc.service_type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                        {svc.destination_country ? ` — ${svc.destination_country}` : ''}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={svc.service_status} />
                        <StatusBadge status={svc.payment_status} />
                      </div>
                    </div>
                    {svc.admin_notes && (
                      <p className="mt-2 rounded-lg bg-surface p-2 text-xs text-muted">
                        <strong className="text-primary">Admin Update:</strong> {svc.admin_notes}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Submit Travel Support Request Form */}
          <div className="lg:col-span-5">
            <form onSubmit={handleSubmitTravelService} className="card p-6 space-y-4">
              <h2 className="text-sm font-bold text-primary">Request Passport &amp; Visa Support</h2>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Support Service Type *</label>
                <select
                  value={travelForm.service_type}
                  onChange={(e) => setTravelForm({ ...travelForm, service_type: e.target.value })}
                  className="input-field text-xs"
                >
                  {TRAVEL_SERVICE_TYPES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Destination Country</label>
                <select
                  value={travelForm.destination_country}
                  onChange={(e) => setTravelForm({ ...travelForm, destination_country: e.target.value })}
                  className="input-field text-xs"
                >
                  {ALL_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Passport Number</label>
                  <input
                    type="text"
                    value={travelForm.passport_number}
                    onChange={(e) => setTravelForm({ ...travelForm, passport_number: e.target.value })}
                    placeholder="If available"
                    className="input-field text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Intended Travel Date</label>
                  <input
                    type="date"
                    value={travelForm.intended_travel_date}
                    onChange={(e) => setTravelForm({ ...travelForm, intended_travel_date: e.target.value })}
                    className="input-field text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Additional Notes / Details</label>
                <textarea
                  rows={3}
                  value={travelForm.notes}
                  onChange={(e) => setTravelForm({ ...travelForm, notes: e.target.value })}
                  placeholder="Share any offer letters, passport expiry dates, or attestation needs..."
                  className="input-field text-xs resize-y"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Supporting Documents (optional)</label>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-subtle bg-main px-4 py-3 text-xs text-muted hover:border-teal transition">
                  <FileUp className="h-4 w-4 text-teal" />
                  <span>
                    {travelFiles.length > 0 ? `${travelFiles.length} file(s) selected` : 'Upload passport scan / certificates'}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    onChange={(e) => setTravelFiles(Array.from(e.target.files || []))}
                    className="hidden"
                  />
                </label>
              </div>

              <button type="submit" disabled={saving} className="btn-primary w-full text-xs">
                {saving ? 'Submitting Request...' : 'Submit Support Request'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
