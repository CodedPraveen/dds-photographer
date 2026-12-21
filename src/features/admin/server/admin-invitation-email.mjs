import "server-only";

import { Resend } from "resend";

function escapeHtml(value) {
  return String(value).replace(/[&<>\"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '\"': "&quot;", "'": "&#39;" })[character]);
}

export async function sendAdminInvitationEmail({ email, token }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!apiKey || !from || !siteUrl) {
    throw new Error("Resend invitation email configuration is incomplete.");
  }

  const invitationUrl = `${siteUrl.replace(/\/$/, "")}/admin/invitations/${encodeURIComponent(token)}`;
  const safeInvitationUrl = escapeHtml(invitationUrl);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>DDS Photographer admin invitation</title></head><body style="margin:0;padding:0;background:#fbf7f1;color:#17181d;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf7f1"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td align="center" style="padding:0 0 26px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" valign="middle" style="width:52px;height:52px;border-radius:15px;background:#f6be55;color:#17181d;font-size:28px;line-height:52px">▣</td><td style="padding-left:12px;text-align:left"><div style="font-size:22px;font-weight:700;line-height:1.1">DDS Photographer</div><div style="padding-top:5px;color:#4a4847;font-size:10px;letter-spacing:4px">STUDIO MANAGEMENT</div></td></tr></table></td></tr><tr><td style="padding:38px 34px 34px;border:1px solid #eadfd2;border-radius:18px;background:#fffdfa;box-shadow:0 12px 30px rgba(76,52,23,.08)"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><div style="display:inline-block;padding:15px 18px;border-radius:18px;background:#fff0d1;color:#9a6507;font-size:34px;line-height:1">♙+</div><div style="padding-top:22px;color:#865708;font-size:12px;font-weight:700;letter-spacing:2px">ADMIN INVITATION</div><h1 style="margin:18px 0 10px;font-size:42px;line-height:1.05;letter-spacing:-1.5px">You’re Invited!</h1><p style="margin:0;color:#36353a;font-size:18px;line-height:1.5">You have been invited to manage DDS Photographer.</p><p style="margin:26px 0 20px;color:#36353a;font-size:16px;line-height:1.5">Set your password and Google Authenticator to activate your administrator account.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="border-radius:10px;background:#b87c08"><a href="${safeInvitationUrl}" style="display:block;padding:17px 20px;border-radius:10px;color:#ffffff;font-size:17px;font-weight:700;line-height:1.2;text-decoration:none">Accept Admin Invitation&nbsp; →</a></td></tr></table><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px"><tr><td style="padding:13px 14px;border-radius:9px;background:#fff5e4;color:#4e473d;font-size:14px;line-height:1.4;text-align:center">◷ &nbsp; This invitation expires in 24 hours and can only be used once.</td></tr></table></td></tr></table></td></tr><tr><td align="center" style="padding:24px 0 0;color:#17181d"><div style="font-size:16px;font-weight:700">DDS Photographer</div><div style="padding-top:5px;color:#625e59;font-size:13px">Studio Management Platform</div></td></tr></table></td></tr></table></body></html>`;
  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from,
    to: email,
    subject: "Your DDS Photographer admin invitation",
    html,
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
