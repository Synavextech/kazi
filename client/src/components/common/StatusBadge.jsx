const STATUS_STYLES = {
  active: 'bg-teal-soft text-teal border-teal/30',
  verified: 'bg-teal-soft text-teal border-teal/30',
  hired: 'bg-teal-soft text-teal border-teal/30',
  completed: 'bg-teal-soft text-teal border-teal/30',
  accepted: 'bg-teal-soft text-teal border-teal/30',
  fulfilled: 'bg-teal-soft text-teal border-teal/30',
  paid: 'bg-teal-soft text-teal border-teal/30',

  pending: 'bg-coral-soft text-coral border-coral/30',
  applied: 'bg-teal-soft text-teal border-teal/30',
  under_review: 'bg-coral-soft text-coral border-coral/30',
  shortlisted: 'bg-teal-soft text-teal border-teal/30',
  interview_scheduled: 'bg-coral-soft text-coral border-coral/30',
  scheduled: 'bg-coral-soft text-coral border-coral/30',
  open: 'bg-coral-soft text-coral border-coral/30',
  in_progress: 'bg-teal-soft text-teal border-teal/30',
  submitted: 'bg-teal-soft text-teal border-teal/30',

  rejected: 'bg-coral-soft text-coral border-coral/40',
  cancelled: 'bg-surface text-muted border-subtle',
  closed: 'bg-surface text-muted border-subtle',
  archived: 'bg-surface text-muted border-subtle',
  draft: 'bg-surface text-muted border-subtle',
  unverified: 'bg-surface text-muted border-subtle',
  unpaid: 'bg-surface text-muted border-subtle'
};

export function StatusBadge({ status, label, prefix }) {
  const key = String(status || 'unknown').toLowerCase();
  const style = STATUS_STYLES[key] || 'bg-surface text-muted border-subtle';
  const formatted = label || key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const text = prefix ? `${prefix}: ${formatted}` : formatted;

  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${style}`}>
      {text}
    </span>
  );
}
