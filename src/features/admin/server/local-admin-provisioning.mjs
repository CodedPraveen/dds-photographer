import { normalizeLoginEmail } from "./login-auth.mjs";

export const LOCAL_ADMIN_EMAIL = "bishnoipraveen8809@gmail.com";

export function findNormalizedLocalAdmin(accounts, email = LOCAL_ADMIN_EMAIL) {
  const normalizedEmail = normalizeLoginEmail(email);
  return (
    accounts.find(
      (account) => normalizeLoginEmail(account.email) === normalizedEmail,
    ) || null
  );
}

export function validateLocalAdminPassword(password, confirmation) {
  if (String(password).length < 12) {
    return "The local development password must be at least 12 characters.";
  }
  if (password !== confirmation) {
    return "The local development passwords do not match.";
  }
  return null;
}

export function hasApprovedLocalAdminCreation(input) {
  return String(input).trim() === "CREATE LOCAL ADMIN";
}
