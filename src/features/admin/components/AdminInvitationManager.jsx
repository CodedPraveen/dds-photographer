"use client";
import { useEffect, useState } from "react";

export function AdminInvitationManager() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("ADMIN");
  const [message, setMessage] = useState("");
  const submit = async (event) => {
    event.preventDefault(); setMessage("");
    const response = await fetch("/api/admin/invitations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, role }) });
    const result = await response.json(); setMessage(result.error || "Invitation sent.");
    if (response.ok) setEmail("");
  };
  const [invitations, setInvitations] = useState([]); const load = () => fetch("/api/admin/invitations/manage").then((r) => r.json()).then((v) => setInvitations(v.invitations || []));
  useEffect(() => { load(); }, []);
  const manage = async (method, id) => { await fetch("/api/admin/invitations/manage", { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }); load(); };
  return <><form onSubmit={submit} className="admin-settings-form"><h1>Admin invitations</h1><p>Only Master Admins can invite or promote administrators.</p><label>Email<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><label>Role<select value={role} onChange={(event) => setRole(event.target.value)}><option value="ADMIN">Admin</option><option value="MASTER_ADMIN">Master Admin</option></select></label><button type="submit">Send invitation</button>{message && <p role="status">{message}</p>}</form><section className="admin-settings-form"><h2>Pending invitations</h2>{invitations.map((invite) => <p key={invite.id}>{invite.inviteeEmail} ({invite.role}) <button type="button" onClick={() => manage("POST", invite.id)}>Resend</button> <button type="button" onClick={() => manage("DELETE", invite.id)}>Revoke</button></p>)}</section></>;
}
