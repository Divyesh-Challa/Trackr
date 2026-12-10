// Decide whether a free-text location is in Canada, and where.

import { escapeRe, pyre, pyStrip, pyTitle } from "./pyre.ts";

const PROVINCES: [string, string[]][] = [
  ["ON", ["ontario"]],
  ["BC", ["british columbia", "colombie-britannique"]],
  ["AB", ["alberta"]],
  ["QC", ["quebec", "québec"]],
  ["MB", ["manitoba"]],
  ["SK", ["saskatchewan"]],
  ["NS", ["nova scotia", "nouvelle-écosse"]],
  ["NB", ["new brunswick", "nouveau-brunswick"]],
  ["NL", ["newfoundland", "newfoundland and labrador"]],
  ["PE", ["prince edward island"]],
  ["YT", ["yukon"]],
  ["NT", ["northwest territories"]],
  ["NU", ["nunavut"]],
];
const PROVINCE_CODES = new Set(PROVINCES.map(([code]) => code));
const PROVINCE_BY_NAME: [string, string][] = PROVINCES.flatMap(([code, names]) => names.map((n): [string, string] => [n, code]));

// Cities that only exist (as tech hubs) in Canada, so a bare mention is enough.
const UNAMBIGUOUS_CITIES: [string, string][] = [
  ["toronto", "ON"], ["mississauga", "ON"], ["markham", "ON"], ["brampton", "ON"],
  ["kitchener", "ON"], ["kanata", "ON"], ["oakville", "ON"], ["richmond hill", "ON"],
  ["vaughan", "ON"], ["north york", "ON"], ["scarborough", "ON"], ["etobicoke", "ON"],
  ["guelph", "ON"], ["thornhill", "ON"],
  ["montreal", "QC"], ["montréal", "QC"], ["laval", "QC"], ["gatineau", "QC"],
  ["quebec city", "QC"], ["québec city", "QC"], ["sherbrooke", "QC"],
  ["calgary", "AB"], ["edmonton", "AB"],
  ["burnaby", "BC"], ["surrey", "BC"], ["kelowna", "BC"], ["coquitlam", "BC"],
  ["winnipeg", "MB"], ["saskatoon", "SK"], ["regina", "SK"], ["fredericton", "NB"],
  ["moncton", "NB"], ["st. john's", "NL"], ["charlottetown", "PE"],
];
// Real Canadian hubs that share a name with US/UK places; need a province or "Canada".
const AMBIGUOUS_CITIES: [string, string][] = [
  ["vancouver", "BC"], ["victoria", "BC"], ["richmond", "BC"], ["waterloo", "ON"],
  ["ottawa", "ON"], ["london", "ON"], ["hamilton", "ON"], ["cambridge", "ON"],
  ["windsor", "ON"], ["kingston", "ON"], ["burlington", "ON"], ["halifax", "NS"],
];
const AMBIGUOUS_NAMES = new Set(AMBIGUOUS_CITIES.map(([n]) => n));
const CITY_PATTERNS: [string, string, RegExp][] = [...UNAMBIGUOUS_CITIES, ...AMBIGUOUS_CITIES].map(
  ([name, prov]) => [name, prov, pyre(String.raw`\b${escapeRe(name)}\b`)],
);

const US_STATES = new Set([
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN",
  "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV",
  "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN",
  "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "DC",
]);
const FOREIGN_MARKERS = pyre(
  String.raw`\b(usa|u\.s\.|united states|uk|united kingdom|india|germany|france|ireland|` +
    String.raw`netherlands|poland|mexico|brazil|australia|singapore|japan|china|israel|spain)\b`,
);
const REMOTE = pyre(String.raw`\b(remote|anywhere|distributed|work from home|télétravail)\b`);
const HYBRID = pyre(String.raw`\bhybrid\b`);
const SPLIT = pyre(String.raw`\s*(?:;|\||/|\bor\b|\n)\s*`);
const STATE_CODE = pyre(String.raw`,\s*([A-Z]{2})\b`, "g");
const CAN = pyre(String.raw`\bCAN\b`);

export interface Location {
  city: string | null;
  province: string | null;
  remote: boolean;
  hybrid: boolean;
}

function parseOne(raw: string, countryHint: string | null): Location | null {
  const text = pyStrip(raw);
  if (!text) return null;
  const low = text.toLowerCase();
  const remote = REMOTE.test(low);
  const hybrid = HYBRID.test(low);
  const saysCanada = low.includes("canada") || CAN.test(text);

  if (FOREIGN_MARKERS.test(low) && !saysCanada) return null;

  // "City, XX" codes: a US state code means not Canada (Vancouver, WA), a province code means Canada.
  const codes = [...text.matchAll(STATE_CODE)].map((m) => m[1]);
  let province: string | null = codes.find((c) => PROVINCE_CODES.has(c)) ?? null;
  if (!province && codes.some((c) => US_STATES.has(c)) && !saysCanada) return null;
  if (!province) province = PROVINCE_BY_NAME.find(([name]) => low.includes(name))?.[1] ?? null;

  let city: string | null = null;
  for (const [name, prov, pattern] of CITY_PATTERNS) {
    if (pattern.test(low)) {
      if (AMBIGUOUS_NAMES.has(name) && !(province || saysCanada || countryHint === "CA")) continue;
      city = name !== "st. john's" ? pyTitle(name) : "St. John's";
      province = province ?? prov;
      break;
    }
  }

  if (city || province) return { city, province, remote, hybrid };
  if (saysCanada || (remote && countryHint === "CA")) {
    return { city: null, province: null, remote: remote || pyStrip(low) === "canada", hybrid };
  }
  return null;
}

const sameLocation = (a: Location, b: Location) =>
  a.city === b.city && a.province === b.province && a.remote === b.remote && a.hybrid === b.hybrid;

/** Canadian locations found in the given strings (empty if none are in Canada). */
export function parseLocations(rawLocations: (string | null)[], countryHint: string | null = null): Location[] {
  const found: Location[] = [];
  for (const raw of rawLocations) {
    if (!raw) continue;
    const whole = parseOne(raw, countryHint);
    const parts = raw.split(SPLIT).filter((p) => pyStrip(p));
    const candidates = parts.length <= 1 ? [whole] : parts.map((p) => parseOne(p, countryHint));
    for (const loc of candidates) {
      if (loc && !found.some((f) => sameLocation(f, loc))) found.push(loc);
    }
  }
  return found;
}

export function workModel(locs: Location[], hint: string | null = null): string | null {
  if (hint === "remote" || hint === "hybrid" || hint === "onsite") return hint;
  if (!locs.length) return null;
  if (locs.every((l) => l.remote)) return "remote";
  if (locs.some((l) => l.hybrid)) return "hybrid";
  if (locs.some((l) => l.city) && !locs.some((l) => l.remote)) return "onsite";
  return null;
}

