/** The key a POST is stored under: the URL, then the JSON body. */
export function postKey(url: string, body: unknown): string {
  return `POST ${url} ${JSON.stringify(body)}`;
}

/** The key a request is stored under in a fixture: the URL plus its params sorted by name. */
export function fixtureKey(url: string, params?: Record<string, string | number>): string {
  if (!params || !Object.keys(params).length) return url;
  const q = Object.entries(params).map(([k, v]) => `${k}=${v}`).sort().join("&");
  return `${url}?${q}`;
}
