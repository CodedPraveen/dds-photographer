"use client";
import { useState } from "react";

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
  return <form onSubmit={submit} className="admin-settings-form"><h1>Admin invitations</h1><p>Only Master Admins can invite or promote administrators.</p><label>Email<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><label>Role<select value={role} onChange={(event) => setRole(event.target.value)}><option value="ADMIN">Admin</option><option value="MASTER_ADMIN">Master Admin</option></select></label><button type="submit">Send invitation</button>{message && <p role="status">{message}</p>}</form>;
}
