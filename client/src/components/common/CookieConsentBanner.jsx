import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cookie, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api';

const CONSENT_KEY = 'hiremetoday_cookie_consent';

function hasStoredConsent() {
  try {
    if (localStorage.getItem(CONSENT_KEY) === 'acknowledged') return true;
    return document.cookie.split(';').some((part) => part.trim().startsWith(`${CONSENT_KEY}=acknowledged`));
  } catch {
    return false;
  }
}

export function openCookieDeclarationBanner() {
  window.dispatchEvent(new CustomEvent('hiremetoday:open-cookie-banner'));
}

export function CookieConsentBanner() {
  const [visible, setVisible] = useState(() => !hasStoredConsent());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handleReopen = () => setVisible(true);
    window.addEventListener('hiremetoday:open-cookie-banner', handleReopen);
    return () => window.removeEventListener('hiremetoday:open-cookie-banner', handleReopen);
  }, []);

  async function handleAcknowledge() {
    setSaving(true);
    try {
      const maxAge = 60 * 60 * 24 * 365;
      document.cookie = `${CONSENT_KEY}=acknowledged; Max-Age=${maxAge}; Path=/; SameSite=Lax`;
      localStorage.setItem(CONSENT_KEY, 'acknowledged');

      const clientId = localStorage.getItem('hiremetoday_client_id') || '';
      await api.post('/api/content/cookie-consent', { clientId }).catch(() => {});
    } finally {
      setSaving(false);
      setVisible(false);
      window.dispatchEvent(new CustomEvent('hiremetoday:cookie-acknowledged'));
    }
  }

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie Declaration"
      className="fixed inset-x-0 bottom-0 z-[60] border-t border-subtle bg-surface/95 backdrop-blur-md shadow-2xl"
    >
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-soft text-teal">
            <Cookie className="h-4 w-4" />
          </div>
          <p className="text-xs leading-relaxed text-primary sm:text-[13px]">
            We use cookies to personalize content and ads, analyze traffic and improve our services. We
            also use essential cookies to inform employers of clicks to their jobs. You acknowledge that
            your use of <strong>HireMeToday</strong> is subject to our updated{' '}
            <Link to="/privacy-policy" className="font-semibold text-teal underline hover:opacity-80">
              Privacy Policy
            </Link>
            ,{' '}
            <Link to="/cookie-policy" className="font-semibold text-teal underline hover:opacity-80">
              Cookie Policy
            </Link>
            , and{' '}
            <Link to="/terms" className="font-semibold text-teal underline hover:opacity-80">
              Terms
            </Link>
            , which we encourage you to review.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:pl-12 lg:pl-0">
          <Link to="/cookie-policy" className="btn-outline px-3.5 py-2 text-xs">
            Review Policies
          </Link>
          <button
            type="button"
            disabled={saving}
            onClick={handleAcknowledge}
            className="btn-primary px-4 py-2 text-xs"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Acknowledge'}
          </button>
        </div>
      </div>
    </div>
  );
}
