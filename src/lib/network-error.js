export function getNetworkErrorMessage(error, fallback) {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return "You are not connected to the internet. Check your connection and try again.";
  }

  if (error instanceof TypeError && /fetch|network|failed/i.test(error.message)) {
    return "The request could not reach the server. Check your internet connection and try again.";
  }

  return error?.message || fallback;
}
