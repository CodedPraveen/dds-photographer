export function acceptsMutationOrigin(origin, secFetchSite, sameOrigin) {
  return sameOrigin(origin) || (!origin && secFetchSite === "same-origin");
}
