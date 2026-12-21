"use client";
import { ArrowRight, Camera,Check, CheckCircle2, Crown, Mail } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

const roleLabels = { ADMIN: "Administrator", MASTER_ADMIN: "Master Admin" };

export default function SetupCompletePage() {
  const [account] = useState(() => {
    if (typeof window === "undefined") return { email: "", role: "" };
    try { return JSON.parse(sessionStorage.getItem("dds_admin_setup_complete") || "{}"); } catch { return { email: "", role: "" }; }
  });
  return <main className="admin-complete-page"><div className="admin-complete-brand"><span><span className="admin-complete-brand-icon"><Camera size={28} /></span><strong>DDS Photographer</strong></span><small>STUDIO MANAGEMENT</small></div><section className="admin-complete-card"><div className="admin-complete-eyebrow"><span />ADMIN ACCOUNT SETUP<span /></div><div className="admin-complete-steps" aria-label="Account setup progress"><span className="is-done"><Check size={14} />Invitation</span><i /><span className="is-done"><Check size={14} />Password</span><i /><span className="is-done"><Check size={14} />Two-Factor Authentication</span><i /><span className="is-current">4&nbsp; Complete</span></div><div className="admin-complete-icon"><CheckCircle2 size={58} /></div><h1>Your Admin Account Is Ready!</h1><p>Your account has been successfully activated and is ready to use.</p><div className="admin-complete-details"><div><Mail size={20} /><span>Email</span><strong>{account.email || "Account email"}</strong></div><div><Crown size={20} /><span>Role</span><strong>{roleLabels[account.role] || "Administrator"}</strong></div></div><Link className="admin-complete-button" href="/admin">Go to Admin Dashboard <ArrowRight size={20} /></Link></section></main>;
}
