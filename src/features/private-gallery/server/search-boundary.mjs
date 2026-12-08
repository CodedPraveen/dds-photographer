export function searchAvailability() {
  return { enabled: false, status: "unavailable" };
}

export function rejectProductionSearch() {
  return { status: 403, error: "Face search is unavailable." };
}
