"use client";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

export default function InvitationPage() {
  const { token } = useParams(); const router = useRouter(); const [password, setPassword] = useState(""); const [error, setError] = useState("");
  const submit = async (event) => { event.preventDefault(); const response = await fetch(`/api/admin/invitations/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); const result = await response.json(); if (!response.ok) return setError(result.error); sessionStorage.setItem("dds_admin_setup_token", result.setupToken); router.push("/admin/setup/password"); };
  return <main className="login-page"><form onSubmit={submit} className="login-card"><h1>Accept admin invitation</h1><p>Continue to create your secure admin account.</p><button type="submit">Continue</button>{error && <p role="alert">{error}</p>}</form></main>;
}
