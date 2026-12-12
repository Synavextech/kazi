import { Link } from 'react-router-dom';
import { Cookie, FileText, Lock, ShieldCheck } from 'lucide-react';
import { openCookieDeclarationBanner } from '../components/common/CookieConsentBanner';

const POLICY_TABS = [
  { key: 'privacy', to: '/privacy-policy', label: 'Privacy Policy', icon: Lock },
  { key: 'cookies', to: '/cookie-policy', label: 'Cookie Policy', icon: Cookie },
  { key: 'terms', to: '/terms', label: 'Terms of Service', icon: FileText }
];

export function LegalPage({ policy = 'privacy' }) {
  return (
    <div className="mx-auto max-w-[1040px] px-4 py-10 sm:px-6 space-y-6">
      <div className="card p-6 sm:p-8">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-3 py-1 text-xs font-semibold text-teal">
          <ShieldCheck className="h-3.5 w-3.5" />
          HireMeToday Legal &amp; Compliance
        </div>

        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-primary sm:text-3xl">
          {policy === 'privacy' && 'Privacy Policy'}
          {policy === 'cookies' && 'Cookie Policy'}
          {policy === 'terms' && 'Terms of Service'}
        </h1>
        <p className="mt-1 text-xs text-muted">
          Effective Date: December 2026 &bull; Applies to all HireMeToday web and mobile services.
        </p>

        <div className="mt-5 flex flex-wrap gap-2 border-t border-subtle pt-4">
          {POLICY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = policy === tab.key;
            return (
              <Link
                key={tab.key}
                to={tab.to}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-teal text-white dark:text-[#121212]'
                    : 'border border-subtle bg-main text-muted hover:text-primary'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </Link>
            );
          })}
        </div>
      </div>

      {policy === 'privacy' && (
        <article className="card p-6 sm:p-8 space-y-5 text-xs sm:text-sm leading-relaxed text-muted">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-primary">1. Information We Collect</h2>
            <p>
              HireMeToday collects personal and professional information you voluntarily submit when
              creating an account, setting up your candidate profile, applying for vacancies, submitting
              employer hiring requirements, or requesting passport and visa support. This includes your
              name, email address, phone number, country, academic credentials, work history, skills,
              KYC verification documents, and travel support documents.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-primary">2. How We Use Your Data</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>Match your verified qualifications and stated job categories with live job vacancies.</li>
              <li>Deliver in-app and email notifications for new category-matched jobs, pending applications, profile setup reminders, interview schedules, and KYC/travel status updates.</li>
              <li>Verify candidate identity (KYC) and coordinate passport, visa, and travel document preparation with authorized administrators.</li>
              <li>Inform hiring partners of verified candidate applications and aggregated job engagement clicks.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-primary">3. Document Security &amp; Access Controls</h2>
            <p>
              All uploaded identity, qualification, and travel documents are stored in private, encrypted
              document vaults protected by strict account-level access controls and accessed only through
              temporary secure links. Active member sessions are protected with encrypted session cookies.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-primary">4. Your Rights &amp; Contact</h2>
            <p>
              You may inspect, update, or remove your uploaded qualification documents and job preference
              settings at any time from your Profile page. For privacy inquiries, contact{' '}
              <strong className="text-primary">recruitment@hiremetoday.com</strong>.
            </p>
          </section>
        </article>
      )}

      {policy === 'cookies' && (
        <article className="card p-6 sm:p-8 space-y-5 text-xs sm:text-sm leading-relaxed text-muted">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-primary">1. How HireMeToday Uses Cookies</h2>
            <p>
              We use cookies to personalize content and ads, analyze traffic and improve our services.
              We also use essential cookies to inform employers of clicks to their jobs. Your continued
              use of HireMeToday is subject to this Cookie Policy, our Privacy Policy, and our Terms of
              Service.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-primary">2. Categories of Cookies We Set</h2>
            <div className="space-y-3">
              <div className="rounded-xl border border-subtle bg-main p-4">
                <div className="font-bold text-primary">Essential Security &amp; Employer Click Cookies</div>
                <p className="mt-1">
                  Includes our secure session cookie for authenticated access, cookie consent
                  acknowledgment, and essential interaction signals used to inform employers of clicks to
                  their job postings.
                </p>
              </div>
              <div className="rounded-xl border border-subtle bg-main p-4">
                <div className="font-bold text-primary">Personalization &amp; Preference Storage</div>
                <p className="mt-1">
                  Stores your Light/Dark theme selection, active live-support chat thread, and
                  real-time screen/filter continuity so you can resume pending job applications seamlessly.
                </p>
              </div>
              <div className="rounded-xl border border-subtle bg-main p-4">
                <div className="font-bold text-primary">Analytics &amp; Service Improvement</div>
                <p className="mt-1">
                  Helps us analyze platform traffic, improve job matching relevance, and personalize
                  career and mobility recommendations.
                </p>
              </div>
            </div>
          </section>

          <div className="pt-2">
            <button
              type="button"
              onClick={openCookieDeclarationBanner}
              className="btn-secondary text-xs"
            >
              <Cookie className="h-3.5 w-3.5" />
              Re-open Cookie Declaration Banner
            </button>
          </div>
        </article>
      )}

      {policy === 'terms' && (
        <article className="card p-6 sm:p-8 space-y-5 text-xs sm:text-sm leading-relaxed text-muted">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-primary">1. Acceptance of Terms</h2>
            <p>
              By accessing or using HireMeToday, you agree to be bound by these Terms of Service, our
              Privacy Policy, and our Cookie Policy. If you do not agree, please discontinue use of the
              platform.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-primary">2. Candidate &amp; Employer Responsibilities</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>Candidates must provide accurate identity, education, certification, and passport details during KYC and job applications.</li>
              <li>Submitting falsified documents or fraudulent passport/visa information may result in immediate account suspension.</li>
              <li>Employers submitting requests through Find an Expert agree to provide lawful, transparent role descriptions and working terms.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-primary">3. Passport, Visa &amp; Travel Coordination</h2>
            <p>
              HireMeToday provides passport compliance verification, visa acquisition assistance, travel
              document preparation, and passport application guidance. Final visa and passport issuance
              decisions remain solely with the respective government immigration authorities and embassies.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-primary">4. Automated Notifications &amp; Service Availability</h2>
            <p>
              You consent to receive essential transactional emails and in-app notifications regarding
              account setup, pending applications, category-matched job postings, interviews, and travel
              service updates.
            </p>
          </section>
        </article>
      )}
    </div>
  );
}
