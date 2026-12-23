// Port of the locations, classification and requirements cases in ingest/tests/test_parsing.py,
// plus French samples for the places Python's Unicode-aware \b and JS's ASCII \b differ.

import { assert, assertEquals, assertFalse } from "jsr:@std/assert@1";
import {
  disciplines, extractTerms, isNewGradRole, isStudentRole, jobType, requirements, upcomingTerms,
} from "./classify.ts";
import { parseLocations, workModel } from "./locations.ts";
import { dateOf } from "./pydt.ts";

const TODAY = dateOf(2026, 10, 27);

// --- locations ---

for (
  const [raw, city, province] of [
    ["Toronto, ON, Canada", "Toronto", "ON"],
    ["Kanata, Ottawa, ON, Canada", "Kanata", "ON"],
    ["Vancouver, British Columbia", "Vancouver", "BC"],
    ["Montréal, QC", "Montréal", "QC"],
    ["Waterloo, ON", "Waterloo", "ON"],
    ["Calgary", "Calgary", "AB"],
    ["Toronto, ON, CAN", "Toronto", "ON"],
  ]
) {
  Deno.test(`canadian location: ${raw}`, () => {
    const locs = parseLocations([raw]);
    assertEquals(locs.length, 1);
    assertEquals([locs[0].city, locs[0].province], [city, province]);
  });
}

for (
  const raw of [
    "Vancouver, WA", "London, UK", "Cambridge, MA", "Waterloo, IA", "Remote in USA",
    "San Francisco, CA", "Remote", "Hamilton", "Ottawa, IL",
  ]
) {
  Deno.test(`non-canadian location: ${raw}`, () => assertEquals(parseLocations([raw]), []));
}

Deno.test("remote Canada and hints", () => {
  const [loc] = parseLocations(["Remote in Canada"]);
  assert(loc.remote && loc.province === null);
  assert(parseLocations(["Remote"], "CA")[0].remote);
  assertEquals(workModel(parseLocations(["Remote in Canada"])), "remote");
});

Deno.test("multi-location keeps only Canada", () => {
  const locs = parseLocations(["Toronto, ON; San Francisco, CA; Vancouver, BC"]);
  assertEquals(locs.map((l) => l.city), ["Toronto", "Vancouver"]);
});

Deno.test("French locations and accents", () => {
  assertEquals(parseLocations(["Québec, QC"]).map((l) => [l.city, l.province]), [[null, "QC"]]);
  assertEquals(parseLocations(["Montréal (télétravail)"]).map((l) => [l.city, l.remote]), [["Montréal", true]]);
  assertEquals(parseLocations(["Québec City, Québec, Canada"]).map((l) => [l.city, l.province]), [["Québec City", "QC"]]);
  assertEquals(parseLocations(["Nouvelle-Écosse"]).map((l) => l.province), ["NS"]);
  // "télétravail" ends in a non-ASCII letter: \b must still treat it as a word.
  assertEquals(parseLocations(["télétravail"], "CA").map((l) => l.remote), [true]);
  assertEquals(parseLocations(["Paris, France"]), []);
});

// --- classification ---

for (
  const title of [
    "Software Engineer Intern (Summer 2027)", "Co-op Winter 2027 - Software Engineering",
    "Product Manager Intern", "Internal Audit Intern", "Stagiaire en développement logiciel",
    "Data Science Co-op Student", "Firmware Engineer Intern/Co-op",
  ]
) {
  Deno.test(`student role: ${title}`, () => assert(isStudentRole(title)));
}

for (
  const title of [
    "Senior Software Engineer", "Internal Tools Engineer", "University Recruiter",
    "Student Success Manager", "Early Stage Investor", "Staff Engineer, Intern Program",
    "International Sales Lead",
  ]
) {
  Deno.test(`not a student role: ${title}`, () => assertFalse(isStudentRole(title)));
}

for (
  const title of [
    "Software Engineer, New Grad (2027)", "Junior Software Developer", "Entry-Level Data Analyst",
    "University Graduate - Hardware Engineer", "Early Career Software Engineer",
  ]
) {
  Deno.test(`new grad role: ${title}`, () => {
    assert(isNewGradRole(title) && !isStudentRole(title));
    assertEquals(jobType(title), "new_grad");
  });
}

for (
  const title of [
    "Software Engineer", "Senior Engineer, New Grad Program", "Graduate Program Manager",
    "Early Career Recruiter", "Junior Team Lead",
  ]
) {
  Deno.test(`not a new grad role: ${title}`, () => assertFalse(isNewGradRole(title)));
}

Deno.test("French titles: word boundaries follow Unicode letters", () => {
  assert(isStudentRole("Stagiaire développeur logiciel"));
  assert(isStudentRole("Stage - Développement (Été 2027)"));
  assert(isStudentRole("Stagiaire, Génie logiciel"));
  assertFalse(isStudentRole("Stagiairé")); // an extra accented letter makes it a different word
  assert(isStudentRole("Directeur, stage éclair")); // French "stage" counts: only the English "early stage" forms are excluded
  assert(isNewGradRole("Junior-é")); // "-" ends the word, the accented letter after it is a new one
  assertEquals(jobType("Stagiaire en génie"), "coop");
});

Deno.test("terms from title and months", () => {
  assertEquals(extractTerms("SWE Intern (Summer 2027)"), ["S2027"]);
  assertEquals(extractTerms("Co-op - Winter/Summer 2027"), ["S2027"]); // only "Summer 2027" is explicit
  assertEquals(extractTerms("IT Intern (January 2027) (4 months)"), ["W2027"]);
  assertEquals(extractTerms("Starting September 2027"), ["F2027"]);
  assertEquals(extractTerms("Stage - Été 2027"), ["S2027"]);
  assertEquals(extractTerms("Spring 2027 Intern"), ["S2027"]);
});

Deno.test("French terms", () => {
  assertEquals(extractTerms("Stagiaire - Hiver 2027"), ["W2027"]);
  assertEquals(extractTerms("Stage d'été 2027"), ["S2027"]);
  assertEquals(extractTerms("Stage (Automne 2027)"), ["F2027"]);
  assertEquals(extractTerms("Stage printemps 2027"), ["S2027"]);
  assertEquals(extractTerms("début mai 2027"), ["S2027"]);
  assertEquals(extractTerms("à partir de septembre 2027"), ["F2027"]);
  assertEquals(extractTerms("Stage - Été-2027"), ["S2027"]);
  assertEquals(extractTerms("ÉTÉ 2027"), ["S2027"]); // upper-case accents fold the same way as Python's re.I
});

Deno.test("upcoming terms drop started ones", () => {
  assertEquals(upcomingTerms(["F2026", "W2027", "S2027"], TODAY), ["W2027", "S2027"]);
});

Deno.test("job type and disciplines", () => {
  assertEquals(jobType("Software Developer Co-op"), "coop");
  assertEquals(jobType("SWE Intern"), "internship");
  assertEquals(disciplines("Firmware Engineer Intern"), ["hardware"]);
  assert(disciplines("Machine Learning Intern").includes("data_ml"));
  assertEquals(disciplines("Something Intern", "Software"), ["software"]);
  assertEquals(disciplines("Intern"), ["other"]);
});

// Live feed titles that the bare words "engineering intern" or "development" used to tag as
// software, so the Software filter, role pages and reports showed civil and business roles.
for (
  const [title, expected] of [
    ["Water Engineering Intern", ["other"]],
    ["Transportation Engineering Intern", ["other"]],
    ["Engineering Intern - Environment", ["other"]],
    ["Civil Engineering Intern", ["mechanical"]],
    ["Electrical Engineering Intern", ["hardware"]],
    ["Hardware Development Intern", ["hardware"]],
    ["Business Development Intern", ["business"]],
    ["Data Engineering Intern", ["data_ml"]],
    ["Software Engineering Intern", ["software"]],
    ["Compiler Engineering Intern", ["software"]],
    ["Linux Engineering Intern", ["software"]],
    ["AI/Machine Learning Intern - Interim Engineering Intern - SW", ["data_ml", "software"]],
  ] as [string, string[]][]
) {
  Deno.test(`software needs a software word: ${title}`, () => assertEquals(disciplines(title), expected));
}

for (
  const [text, citizen, clearance, gpa] of [
    ["Applicants must be Canadian citizens.", true, false, null],
    ["Open to Canadian citizens or permanent residents only.", true, false, null],
    ["Canadian citizens or permanent residents only", true, false, null],
    ["You must obtain Enhanced Reliability Status.", false, true, null],
    ["Ability to obtain a Secret security clearance", false, true, null],
    ["Minimum cumulative GPA of 3.0 required.", false, false, 3.0],
    ["3.3/4.0 GPA or higher", false, false, 3.3],
    ["Minimum GPA of 75 percent", false, false, null],
    ["We value citizenship in our community. Our average GPA doesn't matter.", false, false, null],
    // French samples
    ["Les candidats doivent être citoyens canadiens.", true, false, null],
    ["Une cote de fiabilité est requise.", false, true, null],
    ["Une cote de sécurité est requise", false, true, null],
  ] as const
) {
  Deno.test(`requirements: ${text}`, () => {
    assertEquals(requirements(text), { citizenship_required: citizen, clearance_required: clearance, min_gpa: gpa });
  });
}
