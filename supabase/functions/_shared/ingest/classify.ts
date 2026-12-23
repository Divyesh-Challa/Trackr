// Rule-based tagging: is it a student role, which co-op terms, which disciplines.

import { dateOf, type PyDate } from "./pydt.ts";
import { pyre } from "./pyre.ts";

const STUDENT_ROLE = pyre(
  String.raw`\b(intern|interns|internship|internships|co-?op|coop|stagiaire|stage|work[- ]term|` +
    String.raw`student|summer analyst|summer associate|apprenti)\b`,
  "i",
);
// "Stage" in English titles usually means a company stage, so require a French context.
const ENGLISH_STAGE = pyre(String.raw`\b(early|late|growth|seed)[- ]stage\b`, "i");
const STRONG_STUDENT = pyre(
  String.raw`\b(intern|interns|internship|internships|co-?op|coop|stagiaire|work[- ]term)\b`,
  "i",
);
const NOT_STUDENT = pyre(
  String.raw`\b(senior|sr\.?|staff|principal|director|head of|vp|vice president|architect|` +
    String.raw`recruiter|recruiting|talent acquisition|university relations)\b`,
  "i",
);
// Only disqualifying without an explicit intern/co-op word ("Student Success Manager"),
// since "Product Manager Intern" is a real internship.
const NOT_STUDENT_WEAK = pyre(String.raw`\b(manager|lead|coordinator|advisor|counsellor)\b`, "i");
// Entry-level full-time roles. Kept narrow: a missed posting is better than a feed full of
// mid-level jobs.
const NEW_GRAD = pyre(
  String.raw`\b(new[- ]grad(?:uate)?s?|recent grad(?:uate)?s?|university grad(?:uate)?s?|` +
    String.raw`graduate program(?:me)?|early[- ]career|entry[- ]level|junior|jr)\b`,
  "i",
);
const COOP = pyre(String.raw`\b(co-?op|coop|work[- ]term|stagiaire)\b`, "i");

const SEASONS: Record<string, string> = {
  winter: "W", hiver: "W",
  summer: "S", spring: "S", "été": "S", ete: "S", printemps: "S",
  fall: "F", autumn: "F", automne: "F",
};
const SEASON_TERM = pyre(
  String.raw`\b(winter|hiver|summer|spring|été|ete|printemps|fall|autumn|automne)\s*[-'’,]?\s*(20\d\d)\b`,
  "gi",
);
const MONTHS: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4,
  apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8,
  september: 9, sept: 9, sep: 9, october: 10, oct: 10, november: 11,
  nov: 11, december: 12, dec: 12, janvier: 1, mai: 5, septembre: 9,
};
// "starting May 2027", "(January 2027 - April 2027)". Only start-ish months count.
const MONTH_TERM = pyre(
  String.raw`\b(?:start(?:ing|s)?\s+(?:in\s+)?|beginning\s+|from\s+|\()?` +
    String.raw`(january|janvier|jan|may|mai|september|septembre|sept|sep)\.?\s+(20\d\d)\b`,
  "gi",
);

export function isStudentRole(title: string): boolean {
  if (!STUDENT_ROLE.test(title) || NOT_STUDENT.test(title)) return false;
  const strong = STRONG_STUDENT.test(title);
  if (!strong && (NOT_STUDENT_WEAK.test(title) || ENGLISH_STAGE.test(title))) return false;
  return true;
}

export function isNewGradRole(title: string): boolean {
  return NEW_GRAD.test(title) && !NOT_STUDENT.test(title) && !NOT_STUDENT_WEAK.test(title);
}

/** Roles the feed carries: student roles and entry-level full-time ones. */
export function isTrackedRole(title: string): boolean {
  return isStudentRole(title) || isNewGradRole(title);
}

export function jobType(title: string, description = ""): string {
  if (!isStudentRole(title)) return "new_grad";
  return COOP.test(title) || COOP.test(description.slice(0, 1500)) ? "coop" : "internship";
}

function monthToTerm(month: number, year: number): string {
  if (month <= 3) return `W${year}`;
  if (month <= 8) return `S${year}`;
  return `F${year}`;
}

export function termSortKey(term: string): [number, number] {
  return [Number(term.slice(1)), { W: 0, S: 1, F: 2 }[term[0] as "W" | "S" | "F"]];
}

const cmpTerm = (a: string, b: string): number => {
  const [ay, as] = termSortKey(a);
  const [by, bs] = termSortKey(b);
  return ay - by || as - bs;
};
export { cmpTerm as compareTerms };

/** Co-op terms mentioned in the texts, as sorted codes like ["W2027", "S2027"]. */
export function extractTerms(...texts: (string | null | undefined)[]): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    for (const m of text.matchAll(SEASON_TERM)) found.add(`${SEASONS[m[1].toLowerCase()]}${m[2]}`);
    for (const m of text.matchAll(MONTH_TERM)) {
      found.add(monthToTerm(MONTHS[m[1].toLowerCase().replace(/\.+$/, "")], Number(m[2])));
    }
  }
  return [...found].sort(cmpTerm);
}

export function termStart(term: string): PyDate {
  return dateOf(Number(term.slice(1)), { W: 1, S: 5, F: 9 }[term[0] as "W" | "S" | "F"], 1);
}

/** Terms that haven't started yet (a term already underway is closed to applicants). */
export function upcomingTerms(terms: string[], today: PyDate): string[] {
  return terms.filter((t) => termStart(t) > today);
}

const DISCIPLINES: [string, RegExp][] = [
  ["hardware", pyre(
    String.raw`\b(hardware|electrical|electronics?|asic|fpga|rtl|vlsi|silicon|analog|circuit|pcb|` +
      String.raw`firmware|embedded|robotics|mechatronics|verification|validation engineer|` +
      String.raw`semiconductor|photonics|rf\b|power systems)`,
    "i",
  )],
  ["data_ml", pyre(
    String.raw`\b(data|machine learning|ml\b|ai\b|a\.i\.|artificial intelligence|analytics|` +
      String.raw`scientist|research|nlp|computer vision|deep learning|llm|statistic)`,
    "i",
  )],
  // No bare "engineering intern" or "development": they tagged civil, water, electrical and
  // business development roles as software. "Software Engineering Intern" still matches "software".
  ["software", pyre(
    String.raw`\b(software|developer|programmer|backend|back-end|front[- ]?end|` +
      String.raw`full[- ]?stack|mobile|ios|android|web|devops|sre|site reliability|platform|cloud|` +
      String.raw`qa\b|quality assurance|test automation|sdet|compiler|linux|sw\b|game|computer science|` +
      String.raw`cs\b|app(lication)? dev)`,
    "i",
  )],
  ["security_it", pyre(
    String.raw`\b(security|cyber|it\b|information technology|infrastructure|network|` +
      String.raw`systems administrator|helpdesk|help desk|technical support)`,
    "i",
  )],
  ["product_design", pyre(String.raw`\b(product manag|product owner|ux|ui\b|user experience|designer|design intern)`, "i")],
  ["quant", pyre(String.raw`\b(quant|quantitative|trading|trader|actuar)`, "i")],
  ["mechanical", pyre(String.raw`\b(mechanical|civil|chemical|manufacturing|process engineer|aerospace|structural)`, "i")],
  ["business", pyre(
    String.raw`\b(business|marketing|sales|finance|financial|accounting|accountant|operations|` +
      String.raw`human resources|hr\b|people|legal|communications|audit|tax\b|strategy|consult)`,
    "i",
  )],
];

const CATEGORY_HINTS: Record<string, string> = {
  software: "software",
  hardware: "hardware",
  "ai/ml/data": "data_ml",
  "data science, ai & machine learning": "data_ml",
  product: "product_design",
  quant: "quant",
};

export function disciplines(title: string, categoryHint: string | null = null): string[] {
  const tags = DISCIPLINES.filter(([, p]) => p.test(title)).map(([name]) => name);
  const hinted = CATEGORY_HINTS[(categoryHint ?? "").toLowerCase()];
  if (hinted && !tags.includes(hinted)) tags.unshift(hinted);
  return tags.length ? tags : ["other"];
}

// Eligibility limits stated in a posting. Narrow patterns: a false "citizens only" flag hides a
// real opportunity, so a miss is the cheaper mistake.
const CITIZENSHIP = pyre(
  String.raw`\b(must be (?:a )?(?:canadian |u\.?s\.? )?citizens?|` +
    String.raw`(?:canadian |u\.?s\.? )?citizens? (?:or|and/or) (?:a )?permanent residents? (?:only|of canada)|` +
    String.raw`(?:open|available|restricted|limited) (?:only )?to (?:canadian )?citizens?|` +
    String.raw`(?:canadian |u\.?s\.? )?citizenship (?:is )?(?:required|mandatory)|` +
    String.raw`citoyen(?:ne)?s? canadien(?:ne)?s?)\b`,
  "i",
);
const CLEARANCE = pyre(
  String.raw`\b((?:top )?secret (?:level )?(?:security )?clearance|security clearance|` +
    String.raw`(?:enhanced )?reliability (?:status|clearance)|controlled goods program|cote de (?:fiabilité|sécurité))\b`,
  "i",
);
const GPA = pyre(
  String.raw`(?:minimum|min\.?|at least|above)\s+(?:an?\s+|the\s+)?(?:cumulative\s+|overall\s+)?` +
    String.raw`(?:gpa|grade point average)\s+(?:of\s+)?(\d(?:\.\d{1,2})?)` +
    String.raw`|(\d\.\d{1,2})\s*(?:/\s*4(?:\.0)?\s*)?(?:cumulative\s+|overall\s+)?gpa\s+(?:or\s+(?:higher|above|better)|minimum)`,
  "i",
);

export interface Requirements {
  citizenship_required: boolean;
  clearance_required: boolean;
  min_gpa: number | null;
}

/** Citizenship, clearance and minimum-GPA limits the posting states. */
export function requirements(description: string): Requirements {
  const text = description.slice(0, 20000);
  let gpa: number | null = null;
  const m = GPA.exec(text);
  if (m) {
    const value = parseFloat(m[1] ?? m[2]);
    gpa = value >= 2.0 && value <= 4.33 ? value : null; // other scales (percent, /12) aren't comparable
  }
  return { citizenship_required: CITIZENSHIP.test(text), clearance_required: CLEARANCE.test(text), min_gpa: gpa };
}
