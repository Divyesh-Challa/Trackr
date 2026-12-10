// Python `re` semantics on top of JS RegExp, so the ported patterns match the same text.
//
// Python's \b, \w, \d and \s are Unicode-aware for str patterns ("été" is one word, U+00A0 is
// whitespace); JS's \b and \w are ASCII-only even with the u flag. `pyre` rewrites those escapes,
// turns (?P<x>...) into (?<x>...), makes `$` mean "end, or before a final newline", and always
// compiles with the u flag.

const WORD = "\\p{L}\\p{N}_";
// Python's str.isspace() set (what `\s`, str.strip() and str.split() use).
export const PY_SPACE = "\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const BOUNDARY = `(?:(?<=[${WORD}])(?![${WORD}])|(?<![${WORD}])(?=[${WORD}]))`;
const NOT_BOUNDARY = `(?:(?<=[${WORD}])(?=[${WORD}])|(?<![${WORD}])(?![${WORD}]))`;

export function translate(source: string, flags: string): string {
  let out = "";
  let inClass = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === "\\") {
      const n = source[++i];
      if (inClass) {
        if (n === "w") out += WORD;
        else if (n === "d") out += "\\p{Nd}";
        else if (n === "s") out += PY_SPACE;
        else if (n === "W" || n === "D" || n === "S") throw new Error(`\\${n} inside a class is not supported`);
        else out += "\\" + n;
      } else if (n === "b") out += BOUNDARY;
      else if (n === "B") out += NOT_BOUNDARY;
      else if (n === "w") out += `[${WORD}]`;
      else if (n === "W") out += `[^${WORD}]`;
      else if (n === "d") out += "\\p{Nd}";
      else if (n === "D") out += "\\P{Nd}";
      else if (n === "s") out += `[${PY_SPACE}]`;
      else if (n === "S") out += `[^${PY_SPACE}]`;
      else out += "\\" + n;
    } else if (!inClass && c === "[") {
      inClass = true;
      out += c;
      if (source[i + 1] === "^") out += source[++i];
    } else if (inClass && c === "]") {
      inClass = false;
      out += c;
    } else if (!inClass && c === "(" && source.startsWith("(?P<", i)) {
      out += "(?<";
      i += 3;
    } else if (!inClass && c === "$" && !flags.includes("m")) {
      out += "(?=\\n?(?![\\s\\S]))";
    } else out += c;
  }
  return out;
}

export function pyre(source: string, flags = ""): RegExp {
  const f = flags.includes("u") ? flags : flags + "u";
  return new RegExp(translate(source, flags), f);
}

const STRIP_ALL = new RegExp(`^[${PY_SPACE}]+|[${PY_SPACE}]+$`, "gu");
const STRIP_LEFT = new RegExp(`^[${PY_SPACE}]+`, "u");
const STRIP_RIGHT = new RegExp(`[${PY_SPACE}]+$`, "u");
const SPLIT_WS = new RegExp(`[${PY_SPACE}]+`, "u");

/** Python str.strip() with no argument. */
export const pyStrip = (s: string): string => s.replace(STRIP_ALL, "");
export const pyLstrip = (s: string): string => s.replace(STRIP_LEFT, "");
export const pyRstrip = (s: string): string => s.replace(STRIP_RIGHT, "");
/** Python str.split() with no argument. */
export const pySplit = (s: string): string[] => pyStrip(s).split(SPLIT_WS).filter((x) => x !== "");

/** Python str.strip(chars) for a set of characters. */
export function stripChars(s: string, chars: string, side: "both" | "left" | "right" = "both"): string {
  let a = 0;
  let b = s.length;
  if (side !== "right") while (a < b && chars.includes(s[a])) a++;
  if (side !== "left") while (b > a && chars.includes(s[b - 1])) b--;
  return s.slice(a, b);
}

/** Python round(): halves go to the even neighbour. */
export function pyRound(x: number): number {
  const f = Math.floor(x);
  const diff = x - f;
  if (diff < 0.5) return f;
  if (diff > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

/** Python str.title() for the lower-case place names we apply it to. */
export function pyTitle(s: string): string {
  let out = "";
  let prevCased = false;
  for (const ch of s) {
    const cased = ch.toLowerCase() !== ch.toUpperCase();
    out += cased ? (prevCased ? ch.toLowerCase() : ch.toUpperCase()) : ch;
    prevCased = cased;
  }
  return out;
}

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Python len() counts code points. */
export const pyLen = (s: string): number => {
  let n = 0;
  for (const _ of s) n++;
  return n;
};
