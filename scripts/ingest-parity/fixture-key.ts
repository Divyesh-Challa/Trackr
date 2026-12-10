/** The key a request is stored under in a fixture: the URL plus its params sorted by name. */
export function fixtureKey(url: string, params?: Record<string, string | number>): string {
  if (!params || !Object.keys(params).length) return url;
  const q = Object.entries(params).map(([k, v]) => `${k}=${v}`).sort().join("&");
  return `${url}?${q}`;
}
