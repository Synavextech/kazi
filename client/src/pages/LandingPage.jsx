import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  BookOpenCheck,
  Briefcase,
  Building2,
  Compass,
  ExternalLink,
  FileCheck2,
  Globe2,
  Handshake,
  HelpCircle,
  Lightbulb,
  Quote,
  ShieldCheck,
  Stamp,
  Star,
  Target,
  Users
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/useAuthStore';
import { EmptyState } from '../components/common/EmptyState';

export function LandingPage() {
  const { authenticated, user } = useAuthStore();
  const role = user?.role || null;

  const tipCta = !authenticated
    ? { to: '/auth?mode=register', label: 'Create Profile' }
    : role === 'admin'
      ? { to: '/admin', label: 'Open Admin Console' }
      : role === 'employer'
        ? { to: '/hiring', label: 'Find an Expert' }
        : { to: '/profile?tab=preferences', label: 'Set Preferences' };

  const heroPrimaryCta = !authenticated
    ? { to: '/auth?mode=register', label: 'Register as Candidate' }
    : role === 'admin'
      ? { to: '/admin', label: 'Open Admin Console' }
      : role === 'employer'
        ? { to: '/profile?tab=hiring', label: 'My Hiring Requests' }
        : { to: '/dashboard', label: 'Open Jobs Dashboard' };
  const [content, setContent] = useState({
    configured: true,
    partners: [],
    testimonials: [],
    metrics: { activeJobs: 0, categories: 0, settledHirings: 0, destinations: 0 }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .get('/api/content/landing')
      .then((data) => {
        if (active) setContent(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="bg-main text-primary">
      {/* Hanging Tip Banner */}
      <div className="relative z-20 mx-auto max-w-[1440px] px-4 sm:px-6">
        <div className="mx-auto max-w-4xl rounded-b-2xl border-x border-b border-teal/30 bg-surface px-4 py-3 shadow-md sm:px-6">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-coral-soft text-coral">
                <Lightbulb className="h-3.5 w-3.5" />
              </span>
              <p className="text-xs font-medium leading-relaxed text-primary sm:text-sm">
                Tip: create your profile set your preferred job, preferred city or region &quot;where&quot; you would love to work with
              </p>
            </div>
            <Link
              to={tipCta.to}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-teal px-3 py-1.5 text-xs font-semibold text-white dark:text-[#121212] hover:opacity-90 transition"
            >
              {tipCta.label}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* Hero Section */}
      <section className="mx-auto max-w-[1440px] px-4 pb-16 pt-12 sm:px-6 lg:pt-16">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal/30 bg-teal-soft px-3 py-1 text-xs font-semibold text-teal">
              <Globe2 className="h-3.5 w-3.5" />
              US-Based Global Workforce Placement &amp; Mobility Platform
            </div>

            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-primary sm:text-5xl lg:leading-[1.12]">
              Connecting Verified Talent with Real-Time Global Opportunities.
            </h1>

            <p className="mt-5 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
              Headquartered in the United States, HireMeToday connects verified professionals with
              domestic and international career opportunities worldwide — uniting KYC-verified profiles,
              qualification-matched applications, structured interviews, employer expert sourcing, and
              global Passport &amp; Visa deployment readiness.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to={heroPrimaryCta.to}
                className="btn-primary px-6 py-3 text-sm"
              >
                {heroPrimaryCta.label}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/hiring" className="btn-secondary px-6 py-3 text-sm">
                <Users className="h-4 w-4" />
                Find an Expert
              </Link>
              {!authenticated && (
                <Link to="/auth?mode=login" className="btn-outline px-5 py-3 text-sm">
                  Member Sign In
                </Link>
              )}
            </div>
          </div>

          {/* Live Platform Readiness Panel (strictly live counts from Supabase) */}
          <div className="lg:col-span-5">
            <div className="card p-6 shadow-sm">
              <div className="flex items-center justify-between border-b border-subtle pb-4">
                <div>
                  <h2 className="text-sm font-bold text-primary">Live Platform Snapshot</h2>
                  <p className="text-xs text-muted">Live platform figures updated automatically</p>
                </div>
                <span className="rounded-full bg-teal-soft px-2.5 py-1 text-[11px] font-semibold text-teal">
                  Live Data
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3.5">
                <div className="rounded-xl border border-subtle bg-main p-4">
                  <div className="flex items-center justify-between text-teal">
                    <Briefcase className="h-4 w-4" />
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">Open</span>
                  </div>
                  <div className="mt-3 text-2xl font-extrabold text-primary">
                    {loading ? '—' : content.metrics.activeJobs}
                  </div>
                  <div className="text-xs text-muted">Active Vacancies</div>
                </div>

                <div className="rounded-xl border border-subtle bg-main p-4">
                  <div className="flex items-center justify-between text-coral">
                    <BadgeCheck className="h-4 w-4" />
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">Verified</span>
                  </div>
                  <div className="mt-3 text-2xl font-extrabold text-primary">
                    {loading ? '—' : content.metrics.settledHirings}
                  </div>
                  <div className="text-xs text-muted">Confirmed Placements</div>
                </div>

                <div className="rounded-xl border border-subtle bg-main p-4">
                  <div className="flex items-center justify-between text-teal">
                    <Compass className="h-4 w-4" />
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">Sectors</span>
                  </div>
                  <div className="mt-3 text-2xl font-extrabold text-primary">
                    {loading ? '—' : content.metrics.categories}
                  </div>
                  <div className="text-xs text-muted">Industry Categories</div>
                </div>

                <div className="rounded-xl border border-subtle bg-main p-4">
                  <div className="flex items-center justify-between text-coral">
                    <Globe2 className="h-4 w-4" />
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">Travel</span>
                  </div>
                  <div className="mt-3 text-2xl font-extrabold text-primary">
                    {loading ? '—' : content.metrics.destinations}
                  </div>
                  <div className="text-xs text-muted">Visa &amp; Corridor Guides</div>
                </div>
              </div>

              <div className="mt-5 rounded-xl border border-subtle bg-main p-3.5 text-xs text-muted">
                All vacancies are verified and updated continuously by our recruitment team — always
                fresh, active opportunities.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* About Us Section */}
      <section id="about" className="border-y border-subtle bg-surface py-16">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6">
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-teal">About Us</span>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-primary sm:text-3xl">
              End-to-End Workforce Coordination Built for Trust and Speed
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              HireMeToday bridges skilled technical, operational, security, hospitality, logistics, and
              industrial professionals with verified domestic and international employers through transparent
              document vetting and structured hiring workflows.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            <div className="card-main p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-soft text-teal">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-sm font-bold text-primary">KYC &amp; Qualification Verification</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Candidates upload education credentials, trade certifications, and identity documents once
                for centralized administrator verification and instant reuse across applications.
              </p>
            </div>

            <div className="card-main p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-coral-soft text-coral">
                <Target className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-sm font-bold text-primary">Qualification-Matched Dashboard</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Our personalized job dashboard pairs newly published vacancies with tailored role matching based
                on your preferred region, city, category, skills, and verified academic level.
              </p>
            </div>

            <div className="card-main p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-soft text-teal">
                <Globe2 className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-sm font-bold text-primary">Passport, Visa &amp; Employer Hub</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                From country-specific medical/attestation rules in our Passport &amp; Visa Support Hub to
                tailored corporate sourcing via Find an Expert, every step is tracked transparently.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Passport, Visa & Travel Mobility Services Section */}
      <section id="travel-mobility" className="mx-auto max-w-[1440px] px-4 py-16 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-coral">Passport &amp; Global Mobility</span>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-primary">
              Passport Verification, Visa &amp; Travel Document Services
            </h2>
          </div>
          <Link to="/faq" className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal hover:underline">
            <HelpCircle className="h-3.5 w-3.5" />
            Read Frequently Asked Questions
          </Link>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              to: '/travel-services?service=verify_passport',
              title: 'Verify Passport',
              desc: 'Instant compliance & validity check against destination rules plus official verification.',
              icon: ShieldCheck,
              accent: 'bg-teal-soft text-teal'
            },
            {
              to: '/travel-services?service=acquire_visa',
              title: 'Acquire Visa',
              desc: 'Work, business & travel visa coordination with medical and embassy checklists.',
              icon: Stamp,
              accent: 'bg-coral-soft text-coral'
            },
            {
              to: '/travel-services?service=travel_documents',
              title: 'Get Travel Documents',
              desc: 'Police clearance, panel medical exams, vaccinations, and apostille / embassy attestation.',
              icon: FileCheck2,
              accent: 'bg-teal-soft text-teal'
            },
            {
              to: '/travel-services?service=help_get_passport',
              title: 'Help Me Get a Passport',
              desc: 'Guided support for first-time applications, renewals, and replacements.',
              icon: BookOpenCheck,
              accent: 'bg-coral-soft text-coral'
            }
          ].map((svc) => {
            const Icon = svc.icon;
            return (
              <Link
                key={svc.to}
                to={svc.to}
                className="card group flex flex-col justify-between p-5 hover:border-teal transition"
              >
                <div>
                  <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${svc.accent}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-sm font-bold text-primary group-hover:text-teal transition">
                    {svc.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">{svc.desc}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-teal">
                  Open Service <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Our Vision & Mission with Image Background */}
      <section
        id="vision-mission"
        className="relative overflow-hidden py-20"
        style={{
          backgroundImage: "url('/assets/vision-mission-bg.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-[#11181C]/[0.92] via-[#00798C]/80 to-[#11181C]/90" />

        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-6">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
              Our Vision &amp; Mission
            </span>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
              Empowering Global Mobility Through Verified Recruitment
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-white/20 bg-[#11181C]/70 p-7 backdrop-blur-md">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#26C6DA]">
                <Compass className="h-4 w-4" />
                Our Vision
              </div>
              <p className="mt-3 text-sm leading-relaxed text-white/90 sm:text-base">
                To be the world&apos;s most trusted US-based digital bridge for skilled workforce mobility
                &mdash; where every qualified candidate can discover transparent, borderless career
                opportunities and every employer worldwide can engage vetted talent with total confidence.
              </p>
            </div>

            <div className="rounded-2xl border border-white/20 bg-[#11181C]/70 p-7 backdrop-blur-md">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FF8A75]">
                <Target className="h-4 w-4" />
                Our Mission
              </div>
              <p className="mt-3 text-sm leading-relaxed text-white/90 sm:text-base">
                To deliver a real-time, compliance-first recruitment ecosystem uniting dynamic vacancy
                management, structured interview scheduling with clear document readiness, KYC verification,
                and dedicated passport and visa coordination under one roof.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Our Partners (Dynamic from Supabase — Zero Mock Data) */}
      <section id="partners" className="mx-auto max-w-[1440px] px-4 py-16 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-teal">Our Partners</span>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-primary">
              Hiring &amp; Institutional Partners
            </h2>
          </div>
          <Link to="/hiring" className="text-xs font-semibold text-teal hover:underline inline-flex items-center gap-1">
            Partner with us to hire experts
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-8">
          {content.partners.length === 0 ? (
            <EmptyState
              icon={Handshake}
              title="No partners published yet"
              description="Verified employer and institutional partners will display here as they join HireMeToday."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {content.partners.map((partner) => (
                <div key={partner.id} className="card flex items-center gap-3.5 p-4">
                  {partner.logo_url ? (
                    <img
                      src={partner.logo_url}
                      alt={partner.name}
                      className="h-11 w-11 rounded-lg border border-subtle bg-main object-contain p-1"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-teal-soft text-teal">
                      <Building2 className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-primary">{partner.name}</div>
                    {partner.sector && <div className="truncate text-xs text-muted">{partner.sector}</div>}
                    {partner.website_url && (
                      <a
                        href={partner.website_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-teal hover:underline"
                      >
                        Visit site <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Testimonials (Dynamic from Supabase — Zero Mock Data) */}
      <section id="testimonials" className="border-t border-subtle bg-surface py-16">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-coral">Testimonials</span>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-primary">
              Verified Candidate &amp; Employer Stories
            </h2>
          </div>

          <div className="mt-8">
            {content.testimonials.length === 0 ? (
              <EmptyState
                icon={Quote}
                title="No testimonials published yet"
                description="Verified stories from placed professionals and hiring partners will appear here soon."
              />
            ) : (
              <div className="grid gap-5 md:grid-cols-3">
                {content.testimonials.map((item) => (
                  <article key={item.id} className="card-main flex flex-col justify-between p-6">
                    <div>
                      <div className="flex items-center gap-0.5 text-coral">
                        {Array.from({ length: item.rating || 5 }).map((_, idx) => (
                          <Star key={idx} className="h-3.5 w-3.5 fill-current" />
                        ))}
                      </div>
                      <p className="mt-3 text-sm leading-relaxed text-primary">&ldquo;{item.quote}&rdquo;</p>
                    </div>
                    <div className="mt-5 border-t border-subtle pt-4">
                      <div className="text-xs font-bold text-primary">{item.author_name}</div>
                      <div className="text-[11px] text-muted">
                        {item.author_role}
                        {item.author_location ? ` • ${item.author_location}` : ''}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
