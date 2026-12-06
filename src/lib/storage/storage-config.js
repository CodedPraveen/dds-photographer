import "server-only";

export function getStorageProvider() {
  const provider = process.env.STORAGE_PROVIDER || "local-postgres";

  if (process.env.NODE_ENV === "production" && !process.env.STORAGE_PROVIDER) {
    throw new Error(
      "STORAGE_PROVIDER must be explicitly configured in production.",
    );
  }

  if (!["local-postgres", "supabase", "r2"].includes(provider)) {
    throw new Error(`Unsupported storage provider: ${provider}`);
  }
  if (provider === "local-postgres" && process.env.NODE_ENV === "production") {
    throw new Error("LOCAL_POSTGRES storage is development-only.");
  }

  return provider;
}
