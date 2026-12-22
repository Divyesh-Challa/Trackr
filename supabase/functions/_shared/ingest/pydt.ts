// A small stand-in for the parts of Python's datetime the ingest uses, so ISO strings come out
// byte-for-byte the same as `datetime.isoformat()`.

export interface PyDateTime {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  s: number;
  us: number;
  /** UTC offset in minutes, or null for a naive datetime. */
  off: number | null;
}

/** A calendar date as a day count since 1970-01-01, so dates compare and subtract like Python's. */
export type PyDate = number;

export const DAY_MS = 86_400_000;
export const dateOf = (y: number, mo: number, d: number): PyDate => Math.round(Date.UTC(y, mo - 1, d) / DAY_MS);
export const todayUtc = (): PyDate => Math.floor(Date.now() / DAY_MS);
export const dateFromIso = (s: string): PyDate => {
  const [y, mo, d] = s.split("-").map(Number);
  return dateOf(y, mo, d);
};
export const dateToIso = (d: PyDate): string => new Date(d * DAY_MS).toISOString().slice(0, 10);
export const dateOfDateTime = (dt: PyDateTime): PyDate => dateOf(dt.y, dt.mo, dt.d);

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export function isoformat(dt: PyDateTime): string {
  let out = `${pad(dt.y, 4)}-${pad(dt.mo)}-${pad(dt.d)}T${pad(dt.h)}:${pad(dt.mi)}:${pad(dt.s)}`;
  if (dt.us) out += `.${pad(dt.us, 6)}`;
  if (dt.off !== null) {
    const sign = dt.off < 0 ? "-" : "+";
    const a = Math.abs(dt.off);
    out += `${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
  }
  return out;
}

/** datetime.fromtimestamp(seconds, tz=utc). */
export function fromTimestamp(seconds: number): PyDateTime {
  const totalUs = Math.round(seconds * 1e6);
  const ms = Math.floor(totalUs / 1000);
  const dt = new Date(ms);
  return {
    y: dt.getUTCFullYear(), mo: dt.getUTCMonth() + 1, d: dt.getUTCDate(),
    h: dt.getUTCHours(), mi: dt.getUTCMinutes(), s: dt.getUTCSeconds(),
    us: totalUs - ms * 1000 + dt.getUTCMilliseconds() * 1000, off: 0,
  };
}

const ISO =
  /^(\d{4})-?(\d{2})-?(\d{2})(?:[T ](\d{2})(?::?(\d{2})(?::?(\d{2})(?:[.,](\d+))?)?)?(Z|[+-]\d{2}(?::?\d{2}(?::?\d{2}(?:[.,]\d+)?)?)?)?)?$/;

/** datetime.fromisoformat for the formats job boards send; null where Python would raise ValueError. */
export function fromIsoformat(value: string): PyDateTime | null {
  const m = ISO.exec(value);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const h = m[4] ? Number(m[4]) : 0;
  const mi = m[5] ? Number(m[5]) : 0;
  const s = m[6] ? Number(m[6]) : 0;
  const us = m[7] ? Number(m[7].slice(0, 6).padEnd(6, "0")) : 0;
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || s > 59) return null;
  if (d > new Date(Date.UTC(y, mo, 0)).getUTCDate() || y < 1) return null;
  let off: number | null = null;
  if (m[8]) {
    if (m[8] === "Z") off = 0;
    else {
      const t = /^([+-])(\d{2}):?(\d{2})?/.exec(m[8])!;
      const oh = Number(t[2]);
      const om = t[3] ? Number(t[3]) : 0;
      if (oh > 23 || om > 59) return null;
      off = (t[1] === "-" ? -1 : 1) * (oh * 60 + om);
    }
  }
  return { y, mo, d, h, mi, s, us, off };
}

/** `.replace(tzinfo=timezone.utc)`: relabel as UTC without converting. */
export const withUtc = (dt: PyDateTime): PyDateTime => ({ ...dt, off: 0 });
