// Page helpers the content script and its Workday support share.
export const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
export const visible = (el: Element) => (el as HTMLElement).offsetParent !== null || el.getClientRects().length > 0;
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
