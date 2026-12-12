import { Link } from 'react-router-dom';
import { Download, Globe2, Mail, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { usePwaInstall } from '../../lib/usePwaInstall';
import { openCookieDeclarationBanner } from '../common/CookieConsentBanner';

export function Footer() {
  const { authenticated, user } = useAuthStore();
  const { canInstall, promptInstall } = usePwaInstall();
  const role = user?.role || null;

  return (
    <footer className="border-t border-subtle bg-surface">
      <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5">
              <img src="/assets/icon.svg" alt="HireMeToday" className="h-8 w-8 rounded-lg" />
              <span className="text-base font-bold text-primary">HireMeToday</span>
            </div>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-muted">
              US-based global job application, skill-matched placement, verified expert hiring, and
              international passport &amp; visa compliance coordination connecting talent to opportunities
              across North America, Europe, Middle East, Asia-Pacific, Africa, and Latin America.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-teal" />
                recruitment@hiremetoday.com
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-teal" />
                KYC Verified Talent Pipeline
              </span>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-primary">Platform</h4>
            <ul className="mt-3 space-y-2 text-xs text-muted">
              <li><Link to="/" className="hover:text-teal transition">Home &amp; Overview</Link></li>
              {(!authenticated || role === 'applicant') && (
                <li><Link to="/dashboard" className="hover:text-teal transition">Jobs Dashboard</Link></li>
              )}
              {authenticated && role === 'admin' && (
                <li><Link to="/admin" className="hover:text-teal transition">Admin Console</Link></li>
              )}
              <li><Link to="/hiring" className="hover:text-teal transition">Find an Expert</Link></li>
              <li><Link to="/travel-services?service=verify_passport" className="hover:text-teal transition">Verify Passport</Link></li>
              <li><Link to="/travel-services?service=acquire_visa" className="hover:text-teal transition">Acquire Visa</Link></li>
              <li><Link to="/travel-services?service=travel_documents" className="hover:text-teal transition">Get Travel Documents</Link></li>
              <li><Link to="/travel-services?service=help_get_passport" className="hover:text-teal transition">Help Me Get a Passport</Link></li>
              <li><Link to="/faq" className="hover:text-teal transition">FAQ</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-primary">Access &amp; App</h4>
            <ul className="mt-3 space-y-2 text-xs text-muted">
              {authenticated ? (
                <>
                  <li><Link to="/profile" className="hover:text-teal transition">My Account Profile</Link></li>
                  {role === 'employer' && (
                    <li><Link to="/profile?tab=hiring" className="hover:text-teal transition">My Hiring Requests</Link></li>
                  )}
                  {role === 'applicant' && (
                    <li><Link to="/profile?tab=applications" className="hover:text-teal transition">My Applications</Link></li>
                  )}
                </>
              ) : (
                <>
                  <li><Link to="/auth?mode=register" className="hover:text-teal transition">Create Candidate Profile</Link></li>
                  <li><Link to="/auth?mode=login" className="hover:text-teal transition">Member Sign In</Link></li>
                </>
              )}
              <li className="inline-flex items-center gap-1.5">
                <Globe2 className="h-3.5 w-3.5 text-teal" />
                Live Verified Job Listings
              </li>
            </ul>
            {canInstall && (
              <button
                type="button"
                onClick={promptInstall}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-teal px-3 py-2 text-xs font-semibold text-white dark:text-[#121212] hover:opacity-90 transition"
              >
                <Download className="h-3.5 w-3.5" />
                Install Mobile App
              </button>
            )}
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-3 border-t border-subtle pt-5 text-[11px] text-muted sm:flex-row">
          <p>&copy; {new Date().getFullYear()} HireMeToday. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/privacy-policy" className="hover:text-teal transition">Privacy Policy</Link>
            <Link to="/cookie-policy" className="hover:text-teal transition">Cookie Policy</Link>
            <Link to="/terms" className="hover:text-teal transition">Terms</Link>
            <button
              type="button"
              onClick={openCookieDeclarationBanner}
              className="hover:text-teal transition"
            >
              Cookie Declaration
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
