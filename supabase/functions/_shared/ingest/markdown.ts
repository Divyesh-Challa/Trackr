// A port of the parts of Python's `markdownify` (1.2.0) the ingest uses, so descriptions come out
// the same text as the Python pipeline's. Options match normalize.html_to_markdown:
// heading_style="ATX", bullets="-", strip=["img", "script", "style", "iframe"].

import { type El, type Node, parseHtml } from "./htmltree.ts";
import { pyRstrip, pyStrip, stripChars } from "./pyre.ts";

const STRIP_TAGS = new Set(["img", "script", "style", "iframe"]);
const BLOCK_INSIDE = new Set([
  "p", "blockquote", "article", "div", "section", "ol", "ul", "li", "dl", "dt", "dd", "table", "thead",
  "tbody", "tfoot", "tr", "td", "th",
]);
const WS = " \t\r\n";

const isEl = (n: Node | null | undefined): n is El => !!n && n.kind === "el";
const heading = (name: string) => /^h\d+/.test(name);
const headingLevel = (name: string) => Number(/^h(\d+)/.exec(name)![1]);

function removeWhitespaceInside(n: Node | null | undefined): boolean {
  return isEl(n) && (heading(n.name) || BLOCK_INSIDE.has(n.name));
}
function removeWhitespaceOutside(n: Node | null | undefined): boolean {
  return removeWhitespaceInside(n) || (isEl(n) && n.name === "pre");
}

const prevSibling = (n: Node): Node | null => (n.parent && n.idx > 0 ? n.parent.children[n.idx - 1] : null);
const nextSibling = (n: Node): Node | null =>
  n.parent && n.idx + 1 < n.parent.children.length ? n.parent.children[n.idx + 1] : null;

function isBlockContent(n: Node | null): boolean {
  if (!n) return false;
  if (n.kind === "el") return true;
  if (n.kind === "comment" || n.kind === "doctype") return false;
  return pyStrip(n.text) !== "";
}
function nextBlockContentSibling(n: Node): Node | null {
  let cur: Node | null = n;
  while (cur) {
    cur = nextSibling(cur);
    if (isBlockContent(cur)) return cur;
  }
  return null;
}

function* descendants(el: El): Generator<El> {
  for (const c of el.children) {
    if (c.kind === "el") {
      yield c;
      yield* descendants(c);
    }
  }
}
const findAll = (el: El, names: string[]): El[] => [...descendants(el)].filter((d) => names.includes(d.name));
function previousSiblingTag(el: El, name?: string): El | null {
  for (let k = el.idx - 1; k >= 0; k--) {
    const s = el.parent!.children[k];
    if (isEl(s) && (!name || s.name === name)) return s;
  }
  return null;
}
const hasAncestor = (el: El, name: string): boolean => {
  for (let p = el.parent; p; p = p.parent) if (p.name === name) return true;
  return false;
};

/** Python's per-line `re.sub(r"^(.*)", f, text, flags=re.M)`. */
const mapLines = (text: string, f: (line: string) => string): string => text.split("\n").map(f).join("\n");

function chomp(text: string): [string, string, string] {
  const prefix = text && text[0] === " " ? " " : "";
  const suffix = text && text[text.length - 1] === " " ? " " : "";
  return [prefix, suffix, pyStrip(text)];
}

const allWhitespace = (s: string) => s.replace(/[\t \r\n]+/g, " ");

function inline(markup: string) {
  return (text: string, parents: Set<string>): string => {
    if (parents.has("_noformat")) return text;
    const [prefix, suffix, t] = chomp(text);
    if (!t) return "";
    return `${prefix}${markup}${t}${markup}${suffix}`;
  };
}

function colspan(el: El): number {
  const v = el.attrs.get("colspan");
  return v !== undefined && /^\d+$/.test(v) ? Math.max(1, Math.min(1000, Number(v))) : 1;
}

function convertTag(el: El, text: string, parents: Set<string>): string {
  const name = el.name;
  if (STRIP_TAGS.has(name)) return text;
  switch (name) {
    case "[document]":
      return stripChars(text, "\n");
    case "a": {
      if (parents.has("_noformat")) return text;
      const [prefix, suffix, t] = chomp(text);
      if (!t) return "";
      const href = el.attrs.get("href");
      const title = el.attrs.get("title");
      if (t.replaceAll("\\_", "_") === href && !title) return `<${href}>`;
      const titlePart = title ? ` "${title.replaceAll('"', '\\"')}"` : "";
      return href ? `${prefix}[${t}](${href}${titlePart})${suffix}` : t;
    }
    case "b":
    case "strong":
      return inline("**")(text, parents);
    case "em":
    case "i":
      return inline("*")(text, parents);
    case "del":
    case "s":
      return inline("~~")(text, parents);
    case "sub":
    case "sup":
      return inline("")(text, parents);
    case "blockquote": {
      const t = stripChars(text || "", WS);
      if (parents.has("_inline")) return ` ${t} `;
      if (!t) return "\n";
      return "\n" + mapLines(t, (l) => (l ? "> " + l : ">")) + "\n\n";
    }
    case "br":
      return parents.has("_inline") ? " " : "  \n";
    case "code":
    case "kbd":
    case "samp": {
      if (parents.has("_noformat")) return text;
      const [prefix, suffix, t0] = chomp(text);
      if (!t0) return "";
      let max = 0;
      for (const run of t0.match(/`+/g) ?? []) max = Math.max(max, run.length);
      const delim = "`".repeat(max + 1);
      const t = max > 0 ? ` ${t0} ` : t0;
      return `${prefix}${delim}${t}${delim}${suffix}`;
    }
    case "div":
    case "article":
    case "section":
    case "dl": {
      if (parents.has("_inline")) return ` ${pyStrip(text)} `;
      const t = pyStrip(text);
      return t ? `\n\n${t}\n\n` : "";
    }
    case "dd": {
      let t = pyStrip(text || "");
      if (parents.has("_inline")) return ` ${t} `;
      if (!t) return "\n";
      t = mapLines(t, (l) => (l ? "    " + l : ""));
      t = ":" + t.slice(1);
      return t + "\n";
    }
    case "dt": {
      const t = allWhitespace(pyStrip(text || ""));
      if (parents.has("_inline")) return ` ${t} `;
      if (!t) return "\n";
      return `\n\n${t}\n`;
    }
    case "hr":
      return "\n\n---\n\n";
    case "ul":
    case "ol": {
      let beforeParagraph = false;
      const next = nextBlockContentSibling(el);
      if (next && !(isEl(next) && (next.name === "ul" || next.name === "ol"))) beforeParagraph = true;
      if (parents.has("li")) return "\n" + pyRstrip(text);
      return "\n\n" + text + (beforeParagraph ? "\n" : "");
    }
    case "li": {
      let t = pyStrip(text || "");
      if (!t) return "\n";
      const parent = el.parent;
      let bullet: string;
      if (parent && parent.name === "ol") {
        const start = parent.attrs.get("start");
        const n0 = start && /^\d+$/.test(start) ? Number(start) : 1;
        let siblings = 0;
        for (let k = 0; k < el.idx; k++) {
          const s = parent.children[k];
          if (isEl(s) && s.name === "li") siblings++;
        }
        bullet = `${n0 + siblings}.`;
      } else {
        bullet = "-";
      }
      bullet += " ";
      const indent = " ".repeat(bullet.length);
      t = mapLines(t, (l) => (l ? indent + l : ""));
      return `${bullet}${t.slice(bullet.length)}\n`;
    }
    case "p": {
      if (parents.has("_inline")) return ` ${stripChars(text, WS)} `;
      const t = stripChars(text, WS);
      return t ? `\n\n${t}\n\n` : "";
    }
    case "pre": {
      if (!text) return "";
      const t = text.replace(/^[ \n]*\n/, "").replace(/[ \n]*$/, "");
      return `\n\n\`\`\`\n${t}\n\`\`\`\n\n`;
    }
    case "q":
      return `"${text}"`;
    case "table":
      return "\n\n" + pyStrip(text) + "\n\n";
    case "caption":
      return pyStrip(text) + "\n\n";
    case "figcaption":
      return "\n\n" + pyStrip(text) + "\n\n";
    case "td":
    case "th":
      return " " + pyStrip(text).replaceAll("\n", " ") + " |".repeat(colspan(el));
    case "tr":
      return convertTr(el, text);
    case "video": {
      if (parents.has("_inline")) return text;
      let src = el.attrs.get("src") ?? "";
      if (!src) {
        const source = findAll(el, ["source"]).find((s) => s.attrs.has("src"));
        if (source) src = source.attrs.get("src") ?? "";
      }
      const poster = el.attrs.get("poster") ?? "";
      if (src && poster) return `[![${text}](${poster})](${src})`;
      if (src) return `[${text}](${src})`;
      if (poster) return `![${text}](${poster})`;
      return text;
    }
    default:
      if (heading(name)) {
        if (parents.has("_inline")) return text;
        const n = Math.max(1, Math.min(6, headingLevel(name)));
        const t = allWhitespace(pyStrip(text));
        return `\n\n${"#".repeat(n)} ${t}\n\n`;
      }
      return text;
  }
}

function convertTr(el: El, text: string): string {
  const cells = findAll(el, ["td", "th"]);
  const parent = el.parent!;
  const isFirstRow = previousSiblingTag(el) === null;
  const isHeadRow = cells.every((c) => c.name === "th") ||
    (parent.name === "thead" && findAll(parent, ["tr"]).length === 1);
  const isHeadRowMissing = (isFirstRow && parent.name !== "tbody") ||
    (isFirstRow && parent.name === "tbody" && findAll(parent.parent!, ["thead"]).length < 1);
  let overline = "";
  let underline = "";
  let full = 0;
  for (const c of cells) full += colspan(c);
  if (isHeadRow && isFirstRow) {
    underline += "| " + Array(full).fill("---").join(" | ") + " |\n";
  } else if (
    isHeadRowMissing ||
    (isFirstRow && (parent.name === "table" || (parent.name === "tbody" && !previousSiblingTag(parent))))
  ) {
    overline += "| " + Array(full).fill("").join(" | ") + " |\n";
    overline += "| " + Array(full).fill("---").join(" | ") + " |\n";
  }
  return `${overline}|${text}\n${underline}`;
}

const EXTRACT_NEWLINES = /^(\n*)((?:[\s\S]*[^\n])?)(\n*)$/;

function processTag(node: El, parents: Set<string>): string {
  const inside = removeWhitespaceInside(node);
  const canIgnore = (el: Node): boolean => {
    if (el.kind === "el") return false;
    if (el.kind === "comment" || el.kind === "doctype") return true;
    if (pyStrip(el.text) !== "") return false;
    if (inside && (!prevSibling(el) || !nextSibling(el))) return true;
    return removeWhitespaceOutside(prevSibling(el)) || removeWhitespaceOutside(nextSibling(el));
  };
  const children = node.children.filter((c) => !canIgnore(c));

  const childParents = new Set(parents);
  childParents.add(node.name);
  if (heading(node.name) || node.name === "td" || node.name === "th") childParents.add("_inline");
  if (["pre", "code", "kbd", "samp"].includes(node.name)) childParents.add("_noformat");

  let strings = children.map((c) => (c.kind === "el" ? processTag(c, childParents) : processText(c, childParents)))
    .filter((s) => s);

  if (!(node.name === "pre" || hasAncestor(node, "pre"))) {
    const updated: string[] = [""];
    for (const s of strings) {
      const m = EXTRACT_NEWLINES.exec(s)!;
      let leading = m[1];
      if (updated[updated.length - 1] && leading) {
        const prevTrailing = updated.pop()!;
        leading = "\n".repeat(Math.min(2, Math.max(prevTrailing.length, leading.length)));
      }
      updated.push(leading, m[2], m[3]);
    }
    strings = updated;
  }
  return convertTag(node, strings.join(""), parents);
}

function processText(el: Node & { kind: "text" | "comment" | "doctype" }, parents: Set<string>): string {
  let text = el.text;
  if (!parents.has("pre")) {
    text = text.replace(/[\t \r\n]*[\r\n][\t \r\n]*/g, "\n");
    text = text.replace(/[\t ]+/g, " ");
  }
  if (!parents.has("_noformat") && text) {
    text = text.replaceAll("*", "\\*").replaceAll("_", "\\_");
  }
  const prev = prevSibling(el);
  const next = nextSibling(el);
  if (removeWhitespaceOutside(prev) || (removeWhitespaceInside(el.parent) && !prev)) text = stripChars(text, WS, "left");
  if (removeWhitespaceOutside(next) || (removeWhitespaceInside(el.parent) && !next)) text = pyRstrip(text);
  return text;
}

/** markdownify(html, heading_style="ATX", bullets="-", strip=[...]) */
export function markdownify(html: string): string {
  return processTag(parseHtml(html), new Set());
}
