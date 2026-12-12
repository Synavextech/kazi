import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePwaInstall } from '../../lib/usePwaInstall';

const CONSENT_KEY = 'hiremetoday_cookie_consent';

function isCookieAcknowledged() {
  try {
    if (localStorage.getItem(CONSENT_KEY) === 'acknowledged') return true;
    return document.cookie.split(';').some((part) => part.trim().startsWith(`${CONSENT_KEY}=acknowledged`));
  } catch {
    return false;
  }
}

export function PwaInstallBanner() {
  const { canInstall, isInstalled, isIos, promptInstall } = usePwaInstall();
  const [dismissed, setDismissed] = useState(false);
  const [cookieReady, setCookieReady] = useState(() => isCookieAcknowledged());

  useEffect(() => {
    const onAck = () => setCookieReady(true);
    const onReopen = () => setCookieReady(false);
    window.addEventListener('hiremetoday:cookie-acknowledged', onAck);
    window.addEventListener('hiremetoday:open-cookie-banner', onReopen);
    return () => {
      window.removeEventListener('hiremetoday:cookie-acknowledged', onAck);
      window.removeEventListener('hiremetoday:open-cookie-banner', onReopen);
    };
  }, []);

  if (isInstalled || dismissed || !cookieReady || (!canInstall && !isIos)) {
    return null;
  }

  return (
    <div className="fixed bottom-4 left-4 right-20 sm:right-auto z-40 sm:max-w-sm rounded-xl border border-subtle bg-main p-3.5 shadow-xl">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-soft text-teal">
          <Smartphone className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-primary">Install HireMeToday App</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
            {canInstall
              ? 'Get instant job alerts, interview reminders, and offline access from your home screen.'
              : 'Tap Share and select "Add to Home Screen" in Safari to install HireMeToday.'}
          </p>
          {canInstall && (
            <button
              type="button"
              onClick={promptInstall}
              className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-coral px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 transition"
            >
              <Download className="h-3.5 w-3.5" />
              Install Now
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="rounded-md p-1 text-muted hover:bg-surface hover:text-primary"
          aria-label="Dismiss install prompt"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
