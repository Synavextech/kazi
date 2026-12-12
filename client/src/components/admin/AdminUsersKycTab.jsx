import { CheckCircle2, ExternalLink, FileText, ShieldAlert, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { StatusBadge } from '../common/StatusBadge';
import { EmptyState } from '../common/EmptyState';

export function AdminUsersKycTab({ users, onRefresh, onNotify, onInspectDoc }) {
  async function handleRoleChange(userId, role) {
    try {
      await api.patch(`/api/admin/users/${userId}/role`, { role });
      onNotify('success', `User role updated to ${role}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function handleKycDecision(userId, decision) {
    let reason = null;
    if (decision === 'rejected') {
      reason = window.prompt('Enter KYC rejection reason for the user:', 'Document image is unclear — please re-upload.');
      if (reason === null) return;
    }
    try {
      await api.patch(`/api/admin/users/${userId}/kyc`, {
        kyc_status: decision,
        kyc_rejection_reason: reason
      });
      onNotify('success', `User KYC marked as ${decision}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-primary">Users &amp; KYC Verification</h2>
        <p className="text-xs text-muted">
          Manage platform accounts, inspect uploaded KYC and qualification files, and approve or reject profile verifications.
        </p>
      </div>

      {users.length === 0 ? (
        <EmptyState icon={Users} title="No registered users found" description="Users will appear here as soon as they register." />
      ) : (
        <div className="space-y-3">
          {users.map((u) => (
            <div key={u.id} className="card p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-primary">{u.full_name}</h3>
                    <StatusBadge status={u.role} />
                    <StatusBadge status={u.kyc_status || 'unverified'} label={`KYC: ${u.kyc_status || 'unverified'}`} />
                  </div>
                  <div className="mt-1 text-xs text-muted">
                    {u.email} &bull; {u.phone_number || 'No phone'} &bull; {u.country || 'United States'}
                    {u.academic_level ? ` • ${u.academic_level}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={u.role}
                    onChange={(e) => handleRoleChange(u.id, e.target.value)}
                    className="input-field w-auto py-1.5 text-xs"
                  >
                    <option value="applicant">Applicant</option>
                    <option value="employer">Employer</option>
                    <option value="admin">Admin</option>
                  </select>

                  {u.kyc_status !== 'verified' && (
                    <button
                      type="button"
                      onClick={() => handleKycDecision(u.id, 'verified')}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve KYC
                    </button>
                  )}
                  {u.kyc_status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => handleKycDecision(u.id, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-lg border border-coral/40 px-3 py-1.5 text-xs font-medium text-coral hover:bg-coral-soft"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Reject KYC
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-subtle pt-2.5 text-[11px]">
                {(u.kyc_documents || []).map((doc, idx) => (
                  <button
                    key={`kyc-${idx}`}
                    type="button"
                    onClick={() => onInspectDoc('kyc-documents', doc.storage_path)}
                    className="inline-flex items-center gap-1 rounded-md border border-coral/30 bg-coral-soft px-2.5 py-1 font-medium text-coral hover:opacity-90"
                  >
                    <FileText className="h-3 w-3" />
                    KYC: {doc.doc_name}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </button>
                ))}
                {(u.qualification_documents || []).map((doc, idx) => (
                  <button
                    key={`qual-${idx}`}
                    type="button"
                    onClick={() => onInspectDoc(doc.bucket || 'qualification-documents', doc.storage_path)}
                    className="inline-flex items-center gap-1 rounded-md border border-subtle bg-main px-2.5 py-1 font-medium text-teal hover:border-teal"
                  >
                    <FileText className="h-3 w-3" />
                    Qual: {doc.doc_name}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </button>
                ))}
                {(u.kyc_documents || []).length === 0 && (u.qualification_documents || []).length === 0 && (
                  <span className="text-muted">No documents uploaded by this user yet.</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
