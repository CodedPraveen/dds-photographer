"use client";
import { Copy, Home, RefreshCw, Save, Trash2, TriangleAlert, UserRoundPlus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

const createReference = () =>
  `ACC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

export function AdminAccountManager() {
  const [accounts, setAccounts] = useState([]);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("ADMIN");
  const [inviteSaving, setInviteSaving] = useState(false);
  const [inviteMessage, setInviteMessage] = useState("");
  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/accounts", {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || !Array.isArray(result.accounts))
        throw new Error("Unable to load administrator accounts.");
      setAccounts(result.accounts);
      setDrafts({});
    } catch {
      setReference(createReference());
      setError("load");
    } finally {
      setLoading(false);
    }
  };
  // The initial request synchronizes the component with the protected accounts API.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);
  const update = async (adminId, changes) => {
    const response = await fetch("/api/admin/accounts", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ adminId, ...changes }),
    });
    const result = await response.json();
    if (!response.ok) {
      setReference(createReference());
      setError(result.error || "Unable to update administrator account.");
      return false;
    }
    return true;
  };
  const draftFor = (account) => drafts[account.id] || { role: account.role, isActive: account.isActive };
  const changeDraft = (account, changes) => setDrafts((current) => ({ ...current, [account.id]: { ...draftFor(account), ...changes } }));
  const hasChanges = Object.keys(drafts).length > 0;
  const saveChanges = async () => { if (!hasChanges) return; setSaving(true); setError(""); const results = await Promise.all(Object.entries(drafts).map(([adminId, changes]) => update(adminId, changes))); if (results.every(Boolean)) { setDrafts({}); await load(); } setSaving(false); };
  const sendInvitation = async (event) => { event.preventDefault(); setInviteSaving(true); setInviteMessage(""); try { const response = await fetch("/api/admin/invitations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: inviteEmail, role: inviteRole }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error || "Unable to send invitation."); setInviteMessage("Invitation sent successfully."); setInviteEmail(""); await load(); } catch (inviteError) { setInviteMessage(inviteError.message); } finally { setInviteSaving(false); } };
  const removeIncomplete = async (account) => { if (!window.confirm(`Remove the incomplete account for ${account.email}? You can then send a new invitation.`)) return; setError(""); const response = await fetch("/api/admin/accounts", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ adminId: account.id }) }); const result = await response.json(); if (!response.ok) { setError(result.error || "Unable to remove incomplete account."); return; } await load(); };
  const copyReference = async () => {
    await navigator.clipboard.writeText(reference);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  if (loading)
    return (
      <main className="admin-page">
        <div className="admin-accounts-loading">
          Loading administrator accounts…
        </div>
      </main>
    );
  if (error === "load")
    return (
      <main className="admin-accounts-error-page">
        <div className="admin-accounts-brand">
          <span>
            <span className="admin-accounts-brand-icon">▣</span>
            <strong>DDS Photographer</strong>
          </span>
          <small>STUDIO MANAGEMENT</small>
        </div>
        <section className="admin-accounts-error-card">
          <div className="admin-accounts-warning">
            <TriangleAlert size={58} />
          </div>
          <div className="admin-accounts-eyebrow">
            <span />
            SOMETHING WENT WRONG
            <span />
          </div>
          <h1>We couldn’t load the administrator accounts.</h1>
          <p>
            Please try again. If the problem continues, check your connection or
            return to the dashboard.
          </p>
          <div className="admin-accounts-actions">
            <button
              className="admin-accounts-primary"
              type="button"
              onClick={load}
            >
              <RefreshCw size={20} />
              Try Again
            </button>
            <a className="admin-accounts-secondary" href="/admin">
              <Home size={20} />
              Return to Dashboard
            </a>
          </div>
          <div className="admin-accounts-reference">
            <span>
              Reference ID: <strong>{reference}</strong>
            </span>
            <button
              type="button"
              onClick={copyReference}
              aria-label="Copy error reference ID"
            >
              <Copy size={18} />
              {copied ? "Copied" : ""}
            </button>
          </div>
        </section>
      </main>
    );
  return (
    <main className="admin-page">
      <div className="admin-page-header admin-accounts-heading">
        <div><h1>Admin accounts</h1><p>Manage roles and access. Account changes are audited.</p></div>
        <div className="admin-accounts-heading-actions"><button className="admin-accounts-invite" type="button" onClick={() => { setInviteOpen(true); setInviteMessage(""); }}><UserRoundPlus size={19} />Invite Admin</button><button className="admin-accounts-save" type="button" disabled={!hasChanges || saving} onClick={saveChanges}><Save size={19} />{saving ? "Saving…" : "Save Changes"}</button></div>
      </div>
      {error && <p className="admin-invitations-alert" role="alert">{error}</p>}
      <div className="admin-table-wrap">
        <table className="admin-data-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => (
              <tr key={account.id}>
                <td>{account.email}</td>
                <td>
                  <select
                    value={draftFor(account).role}
                    onChange={(e) => changeDraft(account, { role: e.target.value })}
                  >
                    <option value="ADMIN">Admin</option>
                    <option value="MASTER_ADMIN">Master Admin</option>
                  </select>
                </td>
                <td><span className={`admin-account-status ${draftFor(account).isActive ? "is-active" : "is-inactive"}`}>{draftFor(account).isActive ? "Active" : "Inactive"}</span></td>
                <td>
                  <button
                    type="button"
                    onClick={() => { if (draftFor(account).isActive && !window.confirm("Deactivate this administrator account?")) return; changeDraft(account, { isActive: !draftFor(account).isActive }); }}
                  >
                    {draftFor(account).isActive ? "Deactivate" : "Activate"}
                  </button>
                  {!account.isActive && <button type="button" className="admin-accounts-remove" onClick={() => removeIncomplete(account)}><Trash2 size={15} />Remove &amp; Reinvite</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {inviteOpen && <div className="admin-invite-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !inviteSaving) setInviteOpen(false); }}><form className="admin-invite-modal" onSubmit={sendInvitation} onMouseDown={(event) => event.stopPropagation()}><div className="admin-invite-modal-heading"><div><h2>Invite Admin</h2><p>Send a secure invitation to a new administrator.</p></div><button type="button" aria-label="Close invitation modal" onClick={() => setInviteOpen(false)}><X size={20} /></button></div><label>Email address<input type="email" required value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="admin@example.com" /></label><label>Administrator role<select value={inviteRole} onChange={(event) => setInviteRole(event.target.value)}><option value="ADMIN">Admin</option><option value="MASTER_ADMIN">Master Admin</option></select></label>{inviteMessage && <p className={inviteMessage.includes("successfully") ? "admin-security-success" : "admin-security-error"} role="status">{inviteMessage}</p>}<div className="admin-invite-modal-actions"><Link className="admin-invite-view-link" href="/admin/invitations">View Invitations</Link><button type="button" className="admin-accounts-secondary" disabled={inviteSaving} onClick={() => setInviteOpen(false)}>Cancel</button><button type="submit" className="admin-accounts-save" disabled={inviteSaving}>{inviteSaving ? "Sending…" : "Send Invitation"}</button></div></form></div>}
    </main>
  );
}
