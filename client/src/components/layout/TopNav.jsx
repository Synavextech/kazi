import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  ChevronDown,
  Download,
  FileCheck2,
  Globe2,
  LogIn,
  LogOut,
  Menu,
  Moon,
  SlidersHorizontal,
  Sun,
  User,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useThemeStore } from '../../store/useThemeStore';
import { useDashboardStore } from '../../store/useDashboardStore';
import { useNotificationStore } from '../../store/useNotificationStore';
import { usePwaInstall } from '../../lib/usePwaInstall';
import { StatusBadge } from '../common/StatusBadge';

export function TopNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, authenticated, logout } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();
  const wsConnected = useDashboardStore((s) => s.wsConnected);
  const {
    notifications,
    unreadCount,
    markRead,
    markAllRead,
    fetchNotifications
  } = useNotificationStore();
  const { canInstall, promptInstall } = usePwaInstall();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const notifMenuRef = useRef(null);
  const profileMenuRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (notifMenuRef.current && !notifMenuRef.current.contains(event.target)) {
        setNotifOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setMobileNavOpen(false);
        setNotifOpen(false);
        setProfileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  useEffect(() => {
    setMobileNavOpen(false);
    setNotifOpen(false);
    setProfileMenuOpen(false);
  }, [location.pathname, location.search]);

  const role = user?.role || null;

  // Platform-level navigation lives strictly in the TopNav bar
  const platformNavLinks = [
    { to: '/', label: 'Home' },
    ...(authenticated && role === 'applicant' ? [{ to: '/dashboard', label: 'Jobs Dashboard' }] : []),
    { to: '/hiring', label: 'Find an Expert' },
    { to: '/travel-services', label: 'Passport & Visa' },
    { to: '/faq', label: 'FAQ' },
    ...(authenticated && role === 'admin' ? [{ to: '/admin', label: 'Admin Console', isAdmin: true }] : [])
  ];

  // Top-right dropdown handles strictly profile-based navigation for logged-in users
  const profileNavItems = [];
  if (authenticated && user) {
    if (role === 'applicant') {
      profileNavItems.push(
        { to: '/profile', label: 'Profile & KYC Verification', desc: 'Credentials, CV & identity verification', icon: User },
        { to: '/profile?tab=preferences', label: 'Job Preferences & Alerts', desc: 'Preferred country, categories & roles', icon: SlidersHorizontal },
        { to: '/profile?tab=applications', label: 'My Applications', desc: 'Submitted roles & interview slots', icon: FileCheck2 },
        { to: '/profile?tab=travel', label: 'My Travel & Visa Cases', desc: 'Track your passport & visa requests', icon: Globe2 }
      );
    } else if (role === 'employer') {
      profileNavItems.push(
        { to: '/profile', label: 'Company Profile & KYC', desc: 'Organization details & verification', icon: User },
        { to: '/profile?tab=hiring', label: 'My Hiring Requests', desc: 'Track your submitted expert requests', icon: Users },
        { to: '/profile?tab=travel', label: 'My Travel & Visa Cases', desc: 'Track your mobility support requests', icon: Globe2 }
      );
    } else if (role === 'admin') {
      profileNavItems.push(
        { to: '/profile', label: 'My Profile & KYC', desc: 'Personal details & account settings', icon: User },
        { to: '/profile?tab=travel', label: 'My Travel & Visa Cases', desc: 'Personal travel compliance hub', icon: Globe2 }
      );
    }
  }

  const initials = (user?.full_name || user?.email || 'HT')
    .split(/\s+/)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  function isProfileItemActive(to) {
    if (to === '/profile') {
      return location.pathname === '/profile' && (!location.search || location.search === '?tab=summary');
    }
    return `${location.pathname}${location.search}` === to;
  }

  async function handleSignOut() {
    setProfileMenuOpen(false);
    await logout();
    navigate('/');
  }

  return (
    <header className="sticky top-0 z-40 border-b border-subtle bg-main/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
        {/* Top-Left: Mobile Nav Toggle + Brand + Platform Navigation Bar */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-subtle bg-surface text-primary md:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileNavOpen}
          >
            {mobileNavOpen ? <X className="h-4 w-4 text-teal" /> : <Menu className="h-4 w-4 text-teal" />}
          </button>

          <Link to="/" className="flex items-center gap-2.5">
            <img src="/assets/icon.svg" alt="HireMeToday" className="h-8 w-8 rounded-lg" />
            <div className="leading-tight">
              <div className="flex items-center gap-1.5 text-sm font-bold tracking-tight text-primary">
                <span>HireMeToday</span>
                <span
                  title={wsConnected ? 'Live updates active' : 'Reconnecting live updates'}
                  className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-teal' : 'bg-muted/40'}`}
                />
              </div>
              <div className="hidden text-[10px] font-medium text-muted sm:block">
                US-Based Global Talent &amp; Placement
              </div>
            </div>
          </Link>

          <nav className="ml-3 hidden md:flex items-center gap-1">
            {platformNavLinks.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    item.isAdmin
                      ? active
                        ? 'bg-coral-soft text-coral font-semibold'
                        : 'text-muted hover:bg-surface hover:text-primary'
                      : active
                        ? 'bg-teal-soft text-teal font-semibold'
                        : 'text-muted hover:bg-surface hover:text-primary'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Top-Right Controls: Install, Theme Toggle, Notifications & Profile-Only Account Dropdown */}
        <div className="flex items-center gap-2">
          {canInstall && (
            <button
              type="button"
              onClick={promptInstall}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-teal/40 bg-teal-soft px-3 py-1.5 text-xs font-semibold text-teal hover:opacity-90 transition"
            >
              <Download className="h-3.5 w-3.5" />
              Install App
            </button>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-subtle bg-surface text-muted hover:border-teal hover:text-primary transition"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-teal" /> : <Moon className="h-4 w-4 text-teal" />}
          </button>

          {/* Authenticated-Only Top-Right Controls */}
          {authenticated && user ? (
            <>
              <div className="relative" ref={notifMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    const next = !notifOpen;
                    setNotifOpen(next);
                    setProfileMenuOpen(false);
                    if (next) fetchNotifications();
                  }}
                  className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-subtle bg-surface text-muted hover:border-teal hover:text-primary transition"
                  title="Notifications"
                  aria-label="Open notifications"
                  aria-expanded={notifOpen}
                  aria-haspopup="menu"
                >
                  <Bell className="h-4 w-4 text-teal" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[10px] font-bold text-white">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div
                    role="menu"
                    className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 rounded-xl border border-subtle bg-main p-2 shadow-xl"
                  >
                    <div className="flex items-center justify-between border-b border-subtle px-3 py-2">
                      <div className="text-xs font-bold text-primary">
                        Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
                      </div>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal hover:underline"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Mark all read
                        </button>
                      )}
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-subtle/60">
                      {notifications.length === 0 ? (
                        <div className="px-3 py-8 text-center text-xs text-muted">
                          No notifications yet. Job alerts, application reminders, and status updates appear here.
                        </div>
                      ) : (
                        notifications.map((item) => (
                          <button
                            key={item.id || `${item.type}-${item.created_at}`}
                            type="button"
                            onClick={() => {
                              if (item.id && !item.is_read) markRead(item.id);
                              setNotifOpen(false);
                              if (item.action_url) navigate(item.action_url);
                            }}
                            className={`w-full px-3 py-2.5 text-left transition hover:bg-surface ${
                              item.is_read ? 'opacity-75' : 'bg-teal-soft/30'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold text-primary leading-snug">
                                {item.title}
                              </span>
                              {!item.is_read && (
                                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-coral" />
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-muted line-clamp-2">
                              {item.message}
                            </p>
                            <div className="mt-1 text-[10px] text-muted">
                              {item.created_at ? new Date(item.created_at).toLocaleString() : 'Just now'}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Strictly Profile-Based Top-Right Dropdown */}
              <div className="relative" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen((prev) => !prev);
                    setNotifOpen(false);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-subtle bg-surface px-2.5 py-1.5 hover:border-teal transition"
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-md bg-teal text-xs font-bold text-white dark:text-[#121212]">
                    {initials}
                  </span>
                  <span className="hidden max-w-[130px] truncate text-xs font-semibold text-primary sm:block">
                    {user.full_name}
                  </span>
                  <ChevronDown className={`h-3.5 w-3.5 text-muted transition-transform ${profileMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {profileMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-subtle bg-main p-2 shadow-xl"
                  >
                    <div className="border-b border-subtle px-3 py-2.5">
                      <div className="truncate text-xs font-semibold text-primary">{user.full_name}</div>
                      <div className="truncate text-[11px] text-muted">{user.email}</div>
                      <div className="mt-2 flex items-center gap-1.5">
                        <StatusBadge status={user.role} />
                        <StatusBadge status={user.kyc_status || 'unverified'} prefix="KYC" />
                      </div>
                    </div>

                    <div className="py-1.5 space-y-0.5">
                      <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                        My Account
                      </div>
                      {profileNavItems.map((item) => {
                        const Icon = item.icon;
                        const active = isProfileItemActive(item.to);
                        return (
                          <Link
                            key={item.to}
                            to={item.to}
                            className={`flex items-start gap-2.5 rounded-lg px-3 py-2 transition ${
                              active ? 'bg-teal-soft text-teal' : 'text-primary hover:bg-surface'
                            }`}
                          >
                            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold leading-tight">{item.label}</div>
                              <div className="text-[10px] text-muted">{item.desc}</div>
                            </div>
                          </Link>
                        );
                      })}
                    </div>

                    <div className="border-t border-subtle pt-1">
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-coral hover:bg-coral-soft transition"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/auth?mode=login" className="btn-outline px-3 py-1.5 text-xs">
                <LogIn className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Login</span>
              </Link>
              <Link to="/auth?mode=register" className="btn-primary px-3 py-1.5 text-xs">
                <UserPlus className="h-3.5 w-3.5" />
                <span>Create Account</span>
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Platform TopNav Drawer (Only on < md viewports) */}
      {mobileNavOpen && (
        <nav className="border-t border-subtle bg-surface px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {platformNavLinks.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    item.isAdmin
                      ? active
                        ? 'bg-coral-soft text-coral'
                        : 'text-coral hover:bg-main'
                      : active
                        ? 'bg-teal-soft text-teal'
                        : 'text-primary hover:bg-main'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
