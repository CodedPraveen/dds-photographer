import "server-only";

import { Resend } from "resend";

export async function sendAdminInvitationEmail({ email, token }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!apiKey || !from || !siteUrl) {
    throw new Error("Resend invitation email configuration is incomplete.");
  }

  const invitationUrl = `${siteUrl.replace(/\/$/, "")}/admin/invitations/${encodeURIComponent(token)}`;
  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from,
    to: email,
    subject: "Your DDS Photographer admin invitation",
    text: [
      "You have been invited to manage DDS Photographer.",
      "",
      `Set your password and Google Authenticator here: ${invitationUrl}`,
      "",
      "This invitation expires in 24 hours and can only be used once.",
    ].join("\n"),
  });
  if (error) throw new Error("Resend could not deliver the invitation email.");
}
