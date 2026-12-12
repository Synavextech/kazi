import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BadgeCheck,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileUp,
  Globe2,
  HelpCircle,
  Plane,
  ShieldCheck,
  Stamp
} from 'lucide-react';
import { api } from '../lib/api';
import { wsClient } from '../lib/wsClient';
import { ALL_COUNTRIES, buildCountryComplianceRule, normalizeCountryName } from '../lib/countries';
import { useAuthStore } from '../store/useAuthStore';
import { StatusBadge } from '../components/common/StatusBadge';
import { EmptyState } from '../components/common/EmptyState';

const SERVICE_TABS = [
  {
    id: 'verify_passport',
    label: 'Verify Passport',
    shortDesc: 'Instant validity check & official verification',
    icon: ShieldCheck
  },
  {
    id: 'acquire_visa',
    label: 'Acquire Visa',
    shortDesc: 'Work, business & travel visa processing',
    icon: Stamp
  },
  {
    id: 'travel_documents',
    label: 'Get Travel Documents',
    shortDesc: 'Police clearance, medicals, apostille & dossier',
    icon: FileCheck2
  },
  {
    id: 'help_get_passport',
    label: 'Help Me Get a Passport',
    shortDesc: 'Guided first-time, renewal & replacement help',
    icon: BookOpenCheck
  }
];

const TRAVEL_DOC_CATALOG = [
  { id: 'police_clearance', label: 'National Police Clearance / Background Check' },
  { id: 'medical_clearance', label: 'Accredited Panel Medical Exam & Fitness Clearance' },
  { id: 'yellow_fever', label: 'Yellow Fever / International Vaccination Certificate' },
  { id: 'mfa_attestation', label: 'Apostille / Foreign Affairs & Embassy Document Attestation' },
  { id: 'flight_dossier', label: 'Pre-Deployment Travel Itinerary & Insurance Dossier' },
  { id: 'tax_clearance', label: 'Tax & Regulatory Compliance Verification' }
];

const PASSPORT_BOOKLET_OPTIONS = [
  'Standard Ordinary Passport',
  'Extended / Frequent Traveler Passport (50+ Pages)',
  'Passport Card + Booklet Bundle',
  'Official / Service Passport'
];

const PASSPORT_PREREQUISITES = [
  'Proof of citizenship (Birth Certificate or Naturalization Certificate)',
  'Valid government-issued photo ID (both sides)',
  'Compliant passport-size photographs (plain white background)',
  'Completed national passport application or renewal form',
  'Previous passport booklet (if renewing an expiring or full passport)'
];

export function TravelServicesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedService = searchParams.get('service');
  const activeService = SERVICE_TABS.some((t) => t.id === requestedService)
    ? requestedService
    : 'verify_passport';

  const { user, authenticated } = useAuthStore();

  const [rules, setRules] = useState([]);
  const [selectedCountryCode, setSelectedCountryCode] = useState('USA');
  const [myServices, setMyServices] = useState([]);
  const [notice, setNotice] = useState({ type: '', text: '' });
  const [submitting, setSubmitting] = useState(false);

  // Verify Passport interactive check state
  const [verifyForm, setVerifyForm] = useState({
    passport_number: '',
    issuing_country: 'United States',
    expiry_date: '',
    blank_pages: 4,
    destination_country_code: 'USA',
    intended_travel_date: ''
  });
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const issuingCountryTouchedRef = useRef(false);

  // Acquire Visa form state
  const [visaForm, setVisaForm] = useState({
    visa_type: '',
    passport_number: '',
    travel_purpose: 'Skilled Employment',
    intended_travel_date: '',
    notes: ''
  });

  // Get Travel Documents form state
  const [selectedDocs, setSelectedDocs] = useState(['police_clearance', 'medical_clearance']);
  const [docForm, setDocForm] = useState({
    passport_number: '',
    intended_travel_date: '',
    urgency: 'Standard',
    notes: ''
  });

  // Help Me Get a Passport form state
  const [passportHelpForm, setPassportHelpForm] = useState({
    application_type: 'First-Time New Application',
    passport_type: PASSPORT_BOOKLET_OPTIONS[0],
    passport_number: '',
    county_or_city: 'Austin, TX (United States)',
    intended_travel_date: '',
    checked_prereqs: [
      'Proof of citizenship (Birth Certificate or Naturalization Certificate)',
      'Valid government-issued photo ID (both sides)'
    ],
    notes: ''
  });

  // Shared supporting file attachments per form submission
  const [files, setFiles] = useState([]);

  const loadMyServices = useCallback(async () => {
    if (!authenticated) {
      setMyServices([]);
      return;
    }
    try {
      const res = await api.get('/api/travel/services/mine');
      setMyServices(res.services || []);
    } catch {
      // Non-blocking
    }
  }, [authenticated]);

  const loadTravelRules = useCallback(async () => {
    try {
      const res = await api.get('/api/travel/rules');
      setRules(res.rules || []);
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    loadTravelRules();
    const unsubRules = wsClient.on('travel_rules:updated', () => loadTravelRules());
    return () => unsubRules();
  }, [loadTravelRules]);

  useEffect(() => {
    loadMyServices();
    const unsub = wsClient.on('travel:updated', () => loadMyServices());
    return () => unsub();
  }, [loadMyServices]);

  useEffect(() => {
    if (!user) return;
    if (user.passport_number) {
      setVerifyForm((prev) => ({ ...prev, passport_number: prev.passport_number || user.passport_number }));
      setVisaForm((prev) => ({ ...prev, passport_number: prev.passport_number || user.passport_number }));
      setDocForm((prev) => ({ ...prev, passport_number: prev.passport_number || user.passport_number }));
    }
    if (user.passport_validity) {
      setVerifyForm((prev) => ({ ...prev, expiry_date: prev.expiry_date || user.passport_validity }));
    }
    if (user.country && !issuingCountryTouchedRef.current) {
      setVerifyForm((prev) => ({
        ...prev,
        issuing_country: normalizeCountryName(user.country, prev.issuing_country)
      }));
    }
  }, [user]);

  const dedupedRules = useMemo(() => {
    const byCanonical = new Map();
    for (const rule of rules) {
      const raw = String(rule.country_code || '').toUpperCase();
      const canonical = raw === 'UAE' ? 'ARE' : raw === 'UK' ? 'GBR' : raw;
      if (!byCanonical.has(canonical) || raw === canonical) {
        byCanonical.set(canonical, { ...rule, canonicalCode: canonical });
      }
    }
    return Array.from(byCanonical.values());
  }, [rules]);

  const activeRule = useMemo(
    () => buildCountryComplianceRule(selectedCountryCode, dedupedRules),
    [dedupedRules, selectedCountryCode]
  );

  // Sync recommended visa type and travel docs when destination changes
  useEffect(() => {
    if (!activeRule) return;
    setVerifyForm((prev) => ({ ...prev, destination_country_code: activeRule.country_code }));
    const firstVisa = Array.isArray(activeRule.visa_types_available) && activeRule.visa_types_available[0]
      ? `${activeRule.visa_types_available[0].type} (${activeRule.visa_types_available[0].code})`
      : '';
    setVisaForm((prev) => ({ ...prev, visa_type: firstVisa }));

    const recommended = [];
    if (activeRule.police_clearance_required) recommended.push('police_clearance');
    if (activeRule.medical_exam_required) recommended.push('medical_clearance');
    if (activeRule.yellow_fever_required) recommended.push('yellow_fever');
    if (activeRule.attestation_required) recommended.push('mfa_attestation');
    if (recommended.length > 0) setSelectedDocs(recommended);
  }, [activeRule]);

  function selectService(id) {
    setNotice({ type: '', text: '' });
    setFiles([]);
    setSearchParams({ service: id });
  }

  function toggleTravelDoc(docId) {
    setSelectedDocs((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  }

  function togglePassportPrereq(label) {
    setPassportHelpForm((prev) => {
      const exists = prev.checked_prereqs.includes(label);
      return {
        ...prev,
        checked_prereqs: exists
          ? prev.checked_prereqs.filter((item) => item !== label)
          : [...prev.checked_prereqs, label]
      };
    });
  }

  async function handleRunPassportCheck(e) {
    e.preventDefault();
    setVerifyLoading(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await api.post('/api/travel/verify-passport', {
        ...verifyForm,
        destination_country_code: activeRule.country_code,
        destination_country_name: activeRule.country_name,
        blank_pages: Number(verifyForm.blank_pages || 0)
      });
      setVerifyResult(res.verification);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setVerifyLoading(false);
    }
  }

  async function submitTravelRequest({
    service_type,
    destination_country,
    passport_number,
    passport_type,
    travel_purpose,
    intended_travel_date,
    notes,
    details
  }) {
    if (!authenticated) {
      setNotice({
        type: 'error',
        text: 'Please sign in or create an account to submit and track your request with our Travel Desk.'
      });
      return;
    }

    setSubmitting(true);
    setNotice({ type: '', text: '' });
    try {
      const fd = new FormData();
      fd.append('service_type', service_type);
      if (destination_country) fd.append('destination_country', destination_country);
      if (passport_number) fd.append('passport_number', passport_number);
      if (passport_type) fd.append('passport_type', passport_type);
      if (travel_purpose) fd.append('travel_purpose', travel_purpose);
      if (intended_travel_date) fd.append('intended_travel_date', intended_travel_date);
      if (notes) fd.append('notes', notes);
      if (details) fd.append('details', JSON.stringify(details));
      for (const file of files) {
        fd.append('documents', file);
      }

      const res = await api.post('/api/travel/services', fd);
      setMyServices((prev) => [res.service, ...prev]);
      setFiles([]);
      setNotice({
        type: 'success',
        text: 'Request submitted successfully! A confirmation email and notification have been sent, and you can track progress below.'
      });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 space-y-6">
      {/* Page Header */}
      <div className="card p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-3 py-1 text-xs font-semibold text-teal">
              <Globe2 className="h-3.5 w-3.5" />
              HireMeToday Global Mobility &amp; Compliance Desk
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-primary sm:text-3xl">
              Passport, Visa &amp; Travel Documents Center
            </h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted sm:text-sm">
              Verify your passport against live destination compliance rules, acquire work or travel visas,
              prepare official travel documents, or get step-by-step passport application assistance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/faq" className="btn-outline px-3.5 py-2 text-xs">
              <HelpCircle className="h-3.5 w-3.5 text-teal" />
              Travel FAQs
            </Link>
            {authenticated ? (
              <Link to="/profile?tab=travel" className="btn-secondary px-3.5 py-2 text-xs">
                <Plane className="h-3.5 w-3.5" />
                My Profile Travel Hub
              </Link>
            ) : (
              <Link to="/auth?mode=register" className="btn-primary px-3.5 py-2 text-xs">
                Create Account to Track Cases
              </Link>
            )}
          </div>
        </div>

        {/* 4 Dedicated Feature Tabs */}
        <div className="mt-6 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeService === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectService(tab.id)}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                  active
                    ? 'border-teal bg-teal-soft/70 shadow-sm'
                    : 'border-subtle bg-main hover:border-teal/50'
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    active ? 'bg-teal text-white dark:text-[#121212]' : 'bg-surface text-teal'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-primary">{tab.label}</div>
                  <div className="mt-0.5 text-[11px] text-muted">{tab.shortDesc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Global Destination Selector Bar — Supports ANY Country in the World */}
      {activeService !== 'help_get_passport' && (
        <div className="card p-4 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="text-xs font-bold text-primary">
                Check Destination Country (All Countries Worldwide):
              </span>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted">
                <span>Currently viewing: <strong className="text-primary">{activeRule.country_name}</strong></span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    activeRule.isVerifiedRule
                      ? 'bg-teal-soft text-teal'
                      : 'border border-subtle bg-main text-muted'
                  }`}
                >
                  {activeRule.isVerifiedRule ? 'Verified Country Rules' : 'Standard International Baseline'}
                </span>
              </div>
            </div>
            <select
              value={selectedCountryCode}
              onChange={(e) => {
                setSelectedCountryCode(e.target.value);
                setVerifyResult(null);
              }}
              className="input-field w-full sm:w-72 py-2 text-xs"
              aria-label="Select destination country"
            >
              {ALL_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

          {dedupedRules.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-subtle pt-2.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted mr-1">
                Verified Corridors:
              </span>
              {dedupedRules.map((rule) => {
                const canonicalCode = rule.canonicalCode;
                return (
                  <button
                    key={canonicalCode}
                    type="button"
                    onClick={() => {
                      setSelectedCountryCode(canonicalCode);
                      setVerifyResult(null);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      activeRule.country_code === canonicalCode
                        ? 'bg-teal text-white dark:text-[#121212]'
                        : 'border border-subtle bg-main text-muted hover:text-primary'
                    }`}
                  >
                    {canonicalCode} &bull; {rule.country_name.split('(')[0].trim()}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {notice.text && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs ${
            notice.type === 'success'
              ? 'border-teal/30 bg-teal-soft text-teal'
              : 'border-coral/40 bg-coral-soft text-coral'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* ================================================================= */}
      {/* FEATURE 1: VERIFY PASSPORT                                        */}
      {/* ================================================================= */}
      {activeService === 'verify_passport' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleRunPassportCheck} className="card p-6 lg:col-span-6 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-primary">1. Instant Passport Compliance Verification</h2>
              <p className="mt-1 text-xs text-muted">
                Check your passport format, minimum validity months, and blank visa page readiness against{' '}
                <strong className="text-primary">{activeRule?.country_name || 'your target destination'}</strong>.
              </p>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Passport Number *</label>
                <input
                  type="text"
                  required
                  value={verifyForm.passport_number}
                  onChange={(e) => setVerifyForm({ ...verifyForm, passport_number: e.target.value.toUpperCase() })}
                  placeholder="e.g. 542189034"
                  className="input-field uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Issuing Country *</label>
                <select
                  required
                  value={verifyForm.issuing_country}
                  onChange={(e) => {
                    issuingCountryTouchedRef.current = true;
                    setVerifyForm({ ...verifyForm, issuing_country: e.target.value });
                  }}
                  className="input-field"
                >
                  {ALL_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Passport Expiry Date *</label>
                <input
                  type="date"
                  required
                  value={verifyForm.expiry_date}
                  onChange={(e) => setVerifyForm({ ...verifyForm, expiry_date: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Blank Visa Pages Available *</label>
                <input
                  type="number"
                  min={0}
                  max={66}
                  required
                  value={verifyForm.blank_pages}
                  onChange={(e) => setVerifyForm({ ...verifyForm, blank_pages: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-primary">Intended Travel Date (optional)</label>
                <input
                  type="date"
                  value={verifyForm.intended_travel_date}
                  onChange={(e) => setVerifyForm({ ...verifyForm, intended_travel_date: e.target.value })}
                  className="input-field"
                />
              </div>
            </div>

            <button type="submit" disabled={verifyLoading} className="btn-secondary w-full text-xs">
              <ShieldCheck className="h-4 w-4" />
              {verifyLoading ? 'Verifying Compliance...' : 'Run Instant Passport Verification'}
            </button>
          </form>

          <div className="lg:col-span-6 space-y-5">
            {verifyResult ? (
              <div className="card p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {verifyResult.compliant ? (
                      <BadgeCheck className="h-5 w-5 text-teal" />
                    ) : (
                      <AlertTriangle className="h-5 w-5 text-coral" />
                    )}
                    <h3 className="text-sm font-bold text-primary">
                      {verifyResult.compliant
                        ? 'Passport Meets Destination Compliance'
                        : 'Passport Requires Action Before Travel'}
                    </h3>
                  </div>
                  <StatusBadge
                    status={verifyResult.compliant ? 'verified' : 'rejected'}
                    label={verifyResult.compliant ? 'Eligible' : 'Action Needed'}
                  />
                </div>

                <div className="space-y-2">
                  {verifyResult.checks.map((chk) => (
                    <div
                      key={chk.key}
                      className={`rounded-xl border p-3 text-xs ${
                        chk.passed
                          ? 'border-teal/30 bg-teal-soft/40'
                          : 'border-coral/40 bg-coral-soft/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold text-primary">
                        <span>{chk.label}</span>
                        <span className={chk.passed ? 'text-teal' : 'text-coral'}>
                          {chk.passed ? 'PASS' : 'NEEDS ACTION'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted">{chk.detail}</p>
                    </div>
                  ))}
                </div>

                {!verifyResult.compliant && (
                  <button
                    type="button"
                    onClick={() => selectService('help_get_passport')}
                    className="btn-outline w-full text-xs"
                  >
                    Need a Renewal or New Passport? Open Help Me Get a Passport
                  </button>
                )}
              </div>
            ) : (
              <div className="card p-6">
                <EmptyState
                  icon={ShieldCheck}
                  title="Run a live compliance check"
                  description="Enter your passport number, expiry date, and blank pages to verify readiness against official destination rules instantly."
                />
              </div>
            )}

            {/* Official Manual Verification Submission */}
            <div className="card p-6 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-primary">2. Request Official Admin Passport Verification</h2>
                <p className="mt-1 text-xs text-muted">
                  Upload your passport biodata page for HireMeToday compliance desk authentication and employer clearance.
                </p>
              </div>

              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-subtle bg-main px-4 py-3 text-xs text-muted hover:border-teal transition">
                <FileUp className="h-4 w-4 text-teal" />
                <span>
                  {files.length > 0
                    ? `${files.length} file(s) selected: ${files.map((f) => f.name).join(', ')}`
                    : 'Upload Passport Biodata Page (PDF, JPG, PNG)'}
                </span>
                <input
                  type="file"
                  multiple
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={(e) => setFiles(Array.from(e.target.files || []))}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                disabled={submitting || !verifyForm.passport_number.trim()}
                onClick={() =>
                  submitTravelRequest({
                    service_type: 'verify_passport',
                    destination_country: activeRule?.country_name || verifyForm.destination_country_code,
                    passport_number: verifyForm.passport_number,
                    intended_travel_date: verifyForm.intended_travel_date || null,
                    details: {
                      issuing_country: verifyForm.issuing_country,
                      expiry_date: verifyForm.expiry_date || null,
                      blank_pages: Number(verifyForm.blank_pages || 0),
                      instant_check_status: verifyResult?.status || 'not_run'
                    }
                  })
                }
                className="btn-primary w-full text-xs"
              >
                {submitting ? 'Submitting Verification Request...' : 'Submit for Official Passport Verification'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* FEATURE 2: ACQUIRE VISA                                           */}
      {/* ================================================================= */}
      {activeService === 'acquire_visa' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="card p-6 lg:col-span-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-primary">
                {activeRule ? `${activeRule.country_name} — Visa Requirements` : 'Visa Requirements'}
              </h2>
              {activeRule && (
                <span className="rounded-full bg-teal-soft px-2.5 py-0.5 text-[11px] font-semibold text-teal">
                  Est. {activeRule.processing_time_estimate}
                </span>
              )}
            </div>

            {activeRule ? (
              <>
                <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                  <div className="rounded-lg border border-subtle bg-main p-2.5">
                    <div className="text-[10px] text-muted">Min Validity</div>
                    <div className="font-bold text-primary">{activeRule.min_passport_validity_months} Months</div>
                  </div>
                  <div className="rounded-lg border border-subtle bg-main p-2.5">
                    <div className="text-[10px] text-muted">Police Clearance</div>
                    <div className="font-bold text-primary">{activeRule.police_clearance_required ? 'Required' : 'Optional'}</div>
                  </div>
                  <div className="rounded-lg border border-subtle bg-main p-2.5">
                    <div className="text-[10px] text-muted">Medical Exam</div>
                    <div className="font-bold text-primary">{activeRule.medical_exam_required ? 'Required' : 'No'}</div>
                  </div>
                  <div className="rounded-lg border border-subtle bg-main p-2.5">
                    <div className="text-[10px] text-muted">Attestation</div>
                    <div className="font-bold text-primary">{activeRule.attestation_required ? 'Required' : 'No'}</div>
                  </div>
                </div>

                {Array.isArray(activeRule.visa_types_available) && activeRule.visa_types_available.length > 0 && (
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Available Visa Categories
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {activeRule.visa_types_available.map((vt, idx) => (
                        <span
                          key={idx}
                          className="rounded-md border border-teal/30 bg-teal-soft/60 px-2.5 py-1 text-xs font-medium text-teal"
                        >
                          {vt.type} ({vt.code})
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {activeRule.medical_authority && (
                  <div className="text-xs text-muted">
                    Accredited Medical Authority: <strong className="text-primary">{activeRule.medical_authority}</strong>
                  </div>
                )}

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Required Visa Documents
                  </div>
                  <ul className="mt-1.5 space-y-1.5 text-xs text-primary">
                    {(activeRule.required_documents || []).map((doc, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
                        <span>{doc}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {activeRule.notes && (
                  <p className="rounded-lg border border-subtle bg-main p-3 text-xs text-muted">{activeRule.notes}</p>
                )}
              </>
            ) : (
              <EmptyState icon={Stamp} title="No destination rules available yet" description="Destination visa requirements are being updated. Please check back shortly or contact Live Support." />
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitTravelRequest({
                service_type: 'acquire_visa',
                destination_country: activeRule?.country_name || selectedCountryCode,
                passport_number: visaForm.passport_number,
                travel_purpose: visaForm.travel_purpose,
                intended_travel_date: visaForm.intended_travel_date || null,
                notes: visaForm.notes,
                details: {
                  visa_type: visaForm.visa_type,
                  destination_country_code: activeRule?.country_code || selectedCountryCode
                }
              });
            }}
            className="card p-6 lg:col-span-6 space-y-4"
          >
            <div>
              <h2 className="text-sm font-bold text-primary">Submit Visa Acquisition Request</h2>
              <p className="mt-1 text-xs text-muted">
                Apply for coordinated work, business, or travel visa processing with HireMeToday.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Visa Category</label>
              <select
                value={visaForm.visa_type}
                onChange={(e) => setVisaForm({ ...visaForm, visa_type: e.target.value })}
                className="input-field text-xs"
              >
                {(activeRule?.visa_types_available || []).map((vt, idx) => {
                  const val = `${vt.type} (${vt.code})`;
                  return (
                    <option key={idx} value={val}>
                      {val}
                    </option>
                  );
                })}
                <option value="Other / Consultation Needed">Other / Consultation Needed</option>
              </select>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Passport Number *</label>
                <input
                  type="text"
                  required
                  value={visaForm.passport_number}
                  onChange={(e) => setVisaForm({ ...visaForm, passport_number: e.target.value.toUpperCase() })}
                  placeholder="e.g. 542189034"
                  className="input-field uppercase text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Travel Purpose</label>
                <select
                  value={visaForm.travel_purpose}
                  onChange={(e) => setVisaForm({ ...visaForm, travel_purpose: e.target.value })}
                  className="input-field text-xs"
                >
                  <option value="Skilled Employment">Skilled Employment</option>
                  <option value="Business">Business</option>
                  <option value="Tourism">Tourism / Visit</option>
                  <option value="Student">Student / Training</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Intended Travel Date</label>
              <input
                type="date"
                value={visaForm.intended_travel_date}
                onChange={(e) => setVisaForm({ ...visaForm, intended_travel_date: e.target.value })}
                className="input-field text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Offer Letter / Additional Details</label>
              <textarea
                rows={3}
                value={visaForm.notes}
                onChange={(e) => setVisaForm({ ...visaForm, notes: e.target.value })}
                placeholder="Include employer sponsor details, offer letter reference, or preferred processing timeline..."
                className="input-field text-xs resize-y"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-subtle bg-main px-4 py-3 text-xs text-muted hover:border-teal transition">
              <FileUp className="h-4 w-4 text-teal" />
              <span>
                {files.length > 0
                  ? `${files.length} file(s) attached`
                  : 'Attach Passport Bio Page, Offer Letter, or Supporting Docs'}
              </span>
              <input
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setFiles(Array.from(e.target.files || []))}
                className="hidden"
              />
            </label>

            <button type="submit" disabled={submitting} className="btn-primary w-full text-xs">
              {submitting ? 'Submitting Visa Request...' : 'Submit Acquire Visa Request'}
            </button>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* FEATURE 3: GET TRAVEL DOCUMENTS                                   */}
      {/* ================================================================= */}
      {activeService === 'travel_documents' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="card p-6 lg:col-span-6 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-primary">Select Required Travel &amp; Clearance Documents</h2>
              <p className="mt-1 text-xs text-muted">
                Recommended documents for <strong className="text-primary">{activeRule?.country_name || 'your destination'}</strong>{' '}
                are pre-selected below. Adjust your package as needed.
              </p>
            </div>

            <div className="space-y-2">
              {TRAVEL_DOC_CATALOG.map((item) => {
                const checked = selectedDocs.includes(item.id);
                return (
                  <label
                    key={item.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-xs transition ${
                      checked ? 'border-teal bg-teal-soft/50' : 'border-subtle bg-main hover:border-teal/50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTravelDoc(item.id)}
                      className="accent-teal"
                    />
                    <span className="font-medium text-primary">{item.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (selectedDocs.length === 0) {
                setNotice({ type: 'error', text: 'Please select at least one travel document to request.' });
                return;
              }
              submitTravelRequest({
                service_type: 'travel_documents',
                destination_country: activeRule?.country_name || selectedCountryCode,
                passport_number: docForm.passport_number || null,
                intended_travel_date: docForm.intended_travel_date || null,
                notes: docForm.notes,
                details: {
                  requested_documents: selectedDocs.map(
                    (id) => TRAVEL_DOC_CATALOG.find((c) => c.id === id)?.label || id
                  ),
                  urgency: docForm.urgency
                }
              });
            }}
            className="card p-6 lg:col-span-6 space-y-4"
          >
            <div>
              <h2 className="text-sm font-bold text-primary">Request Travel Document Preparation</h2>
              <p className="mt-1 text-xs text-muted">
                Our global coordination team assists with National Police Clearance, panel medical scheduling,
                international vaccinations, and Apostille / Foreign Affairs &amp; Embassy attestation.
              </p>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Passport Number (if available)</label>
                <input
                  type="text"
                  value={docForm.passport_number}
                  onChange={(e) => setDocForm({ ...docForm, passport_number: e.target.value.toUpperCase() })}
                  placeholder="Optional"
                  className="input-field uppercase text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Processing Urgency</label>
                <select
                  value={docForm.urgency}
                  onChange={(e) => setDocForm({ ...docForm, urgency: e.target.value })}
                  className="input-field text-xs"
                >
                  <option value="Standard">Standard Timeline</option>
                  <option value="Express">Express / Priority Deployment</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Target Travel / Deployment Date</label>
              <input
                type="date"
                value={docForm.intended_travel_date}
                onChange={(e) => setDocForm({ ...docForm, intended_travel_date: e.target.value })}
                className="input-field text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Specific Instructions</label>
              <textarea
                rows={3}
                value={docForm.notes}
                onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })}
                placeholder="Mention which certificates require Apostille / Foreign Affairs & Embassy attestation or clinic city preference..."
                className="input-field text-xs resize-y"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-subtle bg-main px-4 py-3 text-xs text-muted hover:border-teal transition">
              <FileUp className="h-4 w-4 text-teal" />
              <span>
                {files.length > 0
                  ? `${files.length} document(s) selected`
                  : 'Upload Certificates, ID Copy, or Existing Clearances (optional)'}
              </span>
              <input
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setFiles(Array.from(e.target.files || []))}
                className="hidden"
              />
            </label>

            <button type="submit" disabled={submitting} className="btn-primary w-full text-xs">
              {submitting ? 'Submitting Document Request...' : 'Submit Get Travel Documents Request'}
            </button>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* FEATURE 4: HELP ME GET A PASSPORT                                 */}
      {/* ================================================================= */}
      {activeService === 'help_get_passport' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="card p-6 lg:col-span-5 space-y-4">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-teal" />
              <h2 className="text-sm font-bold text-primary">Passport Application Prerequisite Checklist</h2>
            </div>
            <p className="text-xs leading-relaxed text-muted">
              Tick the items you already have ready. Don&apos;t worry if you are missing an item &mdash; our
              global passport desk guides you through application preparation, biometrics booking,
              and document readiness in your country.
            </p>

            <div className="space-y-2">
              {PASSPORT_PREREQUISITES.map((item) => {
                const checked = passportHelpForm.checked_prereqs.includes(item);
                return (
                  <label
                    key={item}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition ${
                      checked ? 'border-teal bg-teal-soft/50' : 'border-subtle bg-main'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePassportPrereq(item)}
                      className="mt-0.5 accent-teal"
                    />
                    <span className="text-primary">{item}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitTravelRequest({
                service_type: 'help_get_passport',
                destination_country: passportHelpForm.county_or_city || 'United States (Passport Agency)',
                passport_number: passportHelpForm.passport_number || null,
                passport_type: passportHelpForm.passport_type,
                travel_purpose: passportHelpForm.application_type,
                intended_travel_date: passportHelpForm.intended_travel_date || null,
                notes: passportHelpForm.notes,
                details: {
                  application_type: passportHelpForm.application_type,
                  county_or_city: passportHelpForm.county_or_city,
                  prerequisites_ready: passportHelpForm.checked_prereqs
                }
              });
            }}
            className="card p-6 lg:col-span-7 space-y-4"
          >
            <div>
              <h2 className="text-sm font-bold text-primary">Request Guided Passport Acquisition Support</h2>
              <p className="mt-1 text-xs text-muted">
                Whether you are applying for your first passport, renewing an expiring booklet, or
                replacing a lost passport, submit your details below for step-by-step coordination.
              </p>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Application Type *</label>
                <select
                  value={passportHelpForm.application_type}
                  onChange={(e) => setPassportHelpForm({ ...passportHelpForm, application_type: e.target.value })}
                  className="input-field text-xs"
                >
                  <option value="First-Time New Application">First-Time New Application</option>
                  <option value="Passport Renewal">Passport Renewal (Expiring / Full)</option>
                  <option value="Lost / Damaged Replacement">Lost / Damaged Passport Replacement</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Passport Booklet Type *</label>
                <select
                  value={passportHelpForm.passport_type}
                  onChange={(e) => setPassportHelpForm({ ...passportHelpForm, passport_type: e.target.value })}
                  className="input-field text-xs"
                >
                  {PASSPORT_BOOKLET_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Preferred Passport Office / City &amp; Country *</label>
                <input
                  type="text"
                  required
                  value={passportHelpForm.county_or_city}
                  onChange={(e) => setPassportHelpForm({ ...passportHelpForm, county_or_city: e.target.value })}
                  placeholder="e.g. Austin TX, New York, London, Toronto"
                  className="input-field text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-primary">Old Passport Number (if renewal)</label>
                <input
                  type="text"
                  value={passportHelpForm.passport_number}
                  onChange={(e) => setPassportHelpForm({ ...passportHelpForm, passport_number: e.target.value.toUpperCase() })}
                  placeholder="Optional for first-time applicants"
                  className="input-field uppercase text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">Target Travel Date (optional)</label>
              <input
                type="date"
                value={passportHelpForm.intended_travel_date}
                onChange={(e) => setPassportHelpForm({ ...passportHelpForm, intended_travel_date: e.target.value })}
                className="input-field text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-primary">How Can We Help You?</label>
              <textarea
                rows={3}
                value={passportHelpForm.notes}
                onChange={(e) => setPassportHelpForm({ ...passportHelpForm, notes: e.target.value })}
                placeholder="Share any questions on appointment booking, required forms, or urgent international placement deadlines..."
                className="input-field text-xs resize-y"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-subtle bg-main px-4 py-3 text-xs text-muted hover:border-teal transition">
              <FileUp className="h-4 w-4 text-teal" />
              <span>
                {files.length > 0
                  ? `${files.length} file(s) attached`
                  : 'Attach Government Photo ID / Proof of Citizenship Copy (optional)'}
              </span>
              <input
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setFiles(Array.from(e.target.files || []))}
                className="hidden"
              />
            </label>

            <button type="submit" disabled={submitting} className="btn-primary w-full text-xs">
              {submitting ? 'Submitting Passport Help Request...' : 'Submit Help Me Get a Passport Request'}
            </button>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* LIVE TRACKING: USER'S SUBMITTED TRAVEL & PASSPORT REQUESTS        */}
      {/* ================================================================= */}
      <div className="card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-primary">My Travel &amp; Passport Support Requests</h2>
            <p className="text-xs text-muted">Live case status synchronized with the HireMeToday Travel Desk.</p>
          </div>
          {!authenticated && (
            <Link to="/auth?mode=login" className="btn-outline px-3 py-1.5 text-xs">
              Sign In to View Your Requests
            </Link>
          )}
        </div>

        {!authenticated ? (
          <p className="text-xs text-muted">
            Sign in to submit official verification, visa, travel document, or passport assistance requests and track live updates.
          </p>
        ) : myServices.length === 0 ? (
          <EmptyState
            icon={Globe2}
            title="No travel or passport requests submitted yet"
            description="Use any of the 4 services above to submit your first request and track real-time processing updates here."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {myServices.map((svc) => (
              <div key={svc.id} className="rounded-xl border border-subtle bg-main p-4 space-y-2">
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
                <div className="text-[11px] text-muted">
                  Submitted {new Date(svc.created_at).toLocaleDateString()}
                  {svc.passport_number ? ` • Passport: ${svc.passport_number}` : ''}
                  {svc.intended_travel_date ? ` • Target Date: ${svc.intended_travel_date}` : ''}
                </div>
                {svc.admin_notes && (
                  <div className="rounded-lg bg-surface p-2.5 text-xs text-muted">
                    <strong className="text-primary">Travel Desk Update:</strong> {svc.admin_notes}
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
